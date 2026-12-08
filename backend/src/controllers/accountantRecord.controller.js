// The Accountant's own record pages, listed by the day the accountant acted:
//  - GET /accountant/sent-admissions?tab=sent|returned  admissions sent to the university / sent back to the centre
//  - GET /accountant/payment-record?tab=verified|rejected fee payments the accountant verified / rejected
// Both take date=today (default) | all | YYYY-MM-DD (an Indian day), search, page, limit.
// The answer: { rows, total, page, pages, summary } — summary has the counts of both tabs for the same day.
const asyncHandler = require('express-async-handler');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const User = require('../models/User');
const Center = require('../models/Center');
const University = require('../models/University');
const PaymentAccount = require('../models/PaymentAccount');

const ACTORS = ['Accountant', 'Admin'];   // who does the accountant's work (Admin can act from the accountant pages too)
const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function bad(message) { const e = new Error(message); e.status = 400; return e; }

// today (Indian time) unless a day is given; null = all days
function dayRange(value) {
  const v = String(value || 'today').trim();
  if (v === 'all') return null;
  const day = v === 'today' ? new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10) : v;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('date must be today, all or YYYY-MM-DD');
  const from = new Date(`${day}T00:00:00+05:30`);
  if (Number.isNaN(from.getTime())) throw bad('Not a valid date');
  return { from, to: new Date(from.getTime() + DAY_MS), day };
}

const paging = q => {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(q.limit, 10) || 20));
  return { page, limit };
};
const escapeRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const searchRx = q => { const s = String(q.search || '').trim(); return s ? new RegExp(escapeRx(s), 'i') : null; };

const actorIds = () => User.find({ role: { $in: ACTORS } }).distinct('_id');

async function byId(Model, ids, fields) {
  const list = await Model.find({ _id: { $in: [...new Set(ids.filter(Boolean).map(String))] } }).select(fields).lean();
  return new Map(list.map(x => [String(x._id), x]));
}
const person = u => (u ? { _id: u._id, name: u.name, role: u.role } : null);

// ── Admissions ───────────────────────────────────────────────
const ADMISSION_TABS = {
  sent: ['Sent_To_University'],
  returned: ['Rejected', 'Changes_Requested', 'Accountant_Rejected'],   // rejected / sent back for changes
};

function admissionSteps(statuses, range, rx, actors) {
  const at = range ? { $gte: range.from, $lt: range.to } : null;
  // only what the accountant did: the entry's role, or (older entries without one) who made it
  const byAccountant = { $or: [{ role: { $in: ACTORS } }, { role: { $in: ['', null] }, changedBy: { $in: actors } }] };
  return [
    { $match: {
      statusHistory: { $elemMatch: { status: { $in: statuses }, ...(at ? { at } : {}), ...byAccountant } },
      ...(rx ? { $or: [{ name: rx }, { enrollmentNumber: rx }, { phone: rx }] } : {}),
    } },
    { $project: { name: 1, phone: 1, enrollmentNumber: 1, courseName: 1, courseYear: 1, session: 1, applicationStatus: 1, center: 1, university: 1, fatherName: 1, statusHistory: 1 } },
    { $unwind: '$statusHistory' },
    { $match: {
      'statusHistory.status': { $in: statuses },
      ...(at ? { 'statusHistory.at': at } : {}),
      $or: [
        { 'statusHistory.role': { $in: ACTORS } },
        { 'statusHistory.role': { $in: ['', null] }, 'statusHistory.changedBy': { $in: actors } },
      ],
    } },
  ];
}

exports.admissions = asyncHandler(async (req, res) => {
  const tab = req.query.tab === 'returned' ? 'returned' : 'sent';
  const range = dayRange(req.query.date);
  const rx = searchRx(req.query);
  const { page, limit } = paging(req.query);
  const actors = await actorIds();

  const count = async t => (await Student.aggregate([...admissionSteps(ADMISSION_TABS[t], range, rx, actors), { $count: 'n' }]))[0]?.n || 0;
  const [found, sent, returned] = await Promise.all([
    Student.aggregate([
      ...admissionSteps(ADMISSION_TABS[tab], range, rx, actors),
      { $sort: { 'statusHistory.at': -1, _id: 1 } },
      { $skip: (page - 1) * limit }, { $limit: limit },
    ]),
    count('sent'), count('returned'),
  ]);

  const [centres, unis, users] = await Promise.all([
    byId(Center, found.map(r => r.center), 'name city'),
    byId(University, found.map(r => r.university), 'name shortName'),
    byId(User, found.map(r => r.statusHistory.changedBy), 'name role'),
  ]);
  const rows = found.map(({ statusHistory: h, ...s }) => ({
    ...s,
    center: centres.get(String(s.center)) || null,
    university: unis.get(String(s.university)) || null,
    action: { status: h.status, note: h.note || '', at: h.at, by: person(users.get(String(h.changedBy))) },
  }));
  const total = tab === 'sent' ? sent : returned;
  res.json({ rows, total, page, pages: Math.ceil(total / limit) || 1, summary: { sent, returned, day: range?.day || 'all' } });
});

// ── Fee payments ─────────────────────────────────────────────
function paymentSteps(status, range, actors, studentIds, rx) {
  const at = range ? { $gte: range.from, $lt: range.to } : null;
  return [
    { $match: { transactions: { $elemMatch: { verificationStatus: status, verifiedBy: { $in: actors }, ...(at ? { verifiedAt: at } : {}) } } } },
    { $project: { student: 1, netFee: 1, paidAmount: 1, dueAmount: 1, transactions: 1 } },
    { $unwind: '$transactions' },
    { $match: {
      'transactions.verificationStatus': status,
      'transactions.verifiedBy': { $in: actors },   // the accountant's decision (a counselor's rejection is not listed)
      'transactions.type': { $ne: 'Document' },
      'transactions.documentRef': null,
      ...(at ? { 'transactions.verifiedAt': at } : {}),
      // search: the student's name / enrollment number, or the UTR
      ...(rx ? { $or: [{ student: { $in: studentIds } }, { 'transactions.utrRef': rx }] } : {}),
    } },
  ];
}

exports.payments = asyncHandler(async (req, res) => {
  const tab = req.query.tab === 'rejected' ? 'rejected' : 'verified';
  const range = dayRange(req.query.date);
  const rx = searchRx(req.query);
  const { page, limit } = paging(req.query);
  const actors = await actorIds();
  const studentIds = rx ? await Student.find({ $or: [{ name: rx }, { enrollmentNumber: rx }] }).distinct('_id') : null;

  const totals = async status => (await Payment.aggregate([
    ...paymentSteps(status, range, actors, studentIds, rx),
    { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: { $convert: { input: '$transactions.amount', to: 'double', onError: 0, onNull: 0 } } } } },
  ]))[0] || { n: 0, amount: 0 };
  const [found, verified, rejected] = await Promise.all([
    Payment.aggregate([
      ...paymentSteps(tab, range, actors, studentIds, rx),
      { $sort: { 'transactions.verifiedAt': -1, _id: 1 } },
      { $skip: (page - 1) * limit }, { $limit: limit },
    ]),
    totals('verified'), totals('rejected'),
  ]);

  const students = await byId(Student, found.map(r => r.student), 'name phone enrollmentNumber courseName courseYear applicationStatus center university');
  const [centres, unis, users, accounts] = await Promise.all([
    byId(Center, [...students.values()].map(s => s.center), 'name city'),
    byId(University, [...students.values()].map(s => s.university), 'name shortName'),
    byId(User, found.map(r => r.transactions.verifiedBy).concat(found.map(r => r.transactions.recordedBy)), 'name role'),
    byId(PaymentAccount, found.map(r => r.transactions.paidToAccount), 'label mode'),
  ]);
  const rows = found.map(r => {
    const s = students.get(String(r.student));
    const t = r.transactions;
    return {
      student: s ? { ...s, center: centres.get(String(s.center)) || null, university: unis.get(String(s.university)) || null } : { _id: r.student, name: '(student removed)' },
      payment: { _id: r._id, netFee: r.netFee, paidAmount: r.paidAmount, dueAmount: r.dueAmount },
      tx: {
        ...t,
        verifiedBy: person(users.get(String(t.verifiedBy))),
        recordedBy: person(users.get(String(t.recordedBy))),
        paidToAccountLabel: accounts.get(String(t.paidToAccount || ''))?.label || t.paidToAccountLabel || '',
      },
    };
  });
  const total = tab === 'verified' ? verified.n : rejected.n;
  res.json({
    rows, total, page, pages: Math.ceil(total / limit) || 1,
    summary: { verified: verified.n, verifiedAmount: verified.amount, rejected: rejected.n, rejectedAmount: rejected.amount, day: range?.day || 'all' },
  });
});
