// Bank Reconciliation: every bank / UPI account the money comes into, and inside each one the payments received there —
//   verified      fee payments verified (or recorded straight away), verified document payments, centre advance deposits
//   not verified  paid by the centre but still waiting for the counselor / accountant to verify
// Rejected and adjusted payments are left out; so are fees paid out of a centre's advance (that money came in as the
// advance deposit). Payments with no account chosen are listed under "No bank chosen" (accountId=none).
//   GET /bank-reconciliation/accounts?from=&to=             the banks with their totals
//   GET /bank-reconciliation/payments?accountId=&tab=verified|pending&from=&to=&search=&page=&limit=
// from / to (YYYY-MM-DD, optional, Indian days) filter by the payment date.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const StudentDocument = require('../models/StudentDocument');
const CentreAdvance = require('../models/CentreAdvance');
const PaymentAccount = require('../models/PaymentAccount');
const Student = require('../models/Student');
const Center = require('../models/Center');
const User = require('../models/User');

const NONE = 'none';
const FEE_VERIFIED = ['verified', 'not_required'];
const FEE_PENDING = ['pending_counselor', 'pending_accountant'];
const DAY_MS = 24 * 60 * 60 * 1000;

function bad(message) { const e = new Error(message); e.status = 400; return e; }
const ymd = (v, label) => {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw bad(`${label} must be a date`);
  const d = new Date(`${v}T00:00:00+05:30`);
  if (Number.isNaN(d.getTime())) throw bad(`${label} is not a valid date`);
  return d;
};
function dateRange(q) {
  const from = ymd(q.from, 'From'), to = ymd(q.to, 'To');
  if (from && to && to < from) throw bad('To must not be before From');
  if (!from && !to) return null;
  return { ...(from ? { $gte: from } : {}), ...(to ? { $lt: new Date(to.getTime() + DAY_MS) } : {}) };
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const amountOf = field => ({ $convert: { input: field, to: 'double', onError: 0, onNull: 0 } });
// which bank a payment came into: its account; an older payment that only names the bank (label, no id) goes to the
// account with that name; anything else is "No bank chosen"
const accountKey = (idField, labelField, accounts = []) => ({
  $ifNull: [idField, accounts.length && labelField
    ? { $switch: { branches: accounts.map(a => ({ case: { $eq: [labelField, a.label] }, then: a._id })), default: NONE } }
    : NONE],
});

// the three kinds of money, as pipelines that end with { account, status, amount, paidAt, ... }
function feeSteps(range, accounts, extra = {}) {
  return [
    { $match: { transactions: { $elemMatch: { verificationStatus: { $in: [...FEE_VERIFIED, ...FEE_PENDING] }, ...(range ? { paidAt: range } : {}) } }, ...extra.parent } },
    { $project: { student: 1, center: 1, tx: '$transactions' } },
    { $unwind: '$tx' },
    { $match: {
      'tx.type': { $ne: 'Document' },
      'tx.source': { $ne: 'Centre Advance' },
      $expr: { $in: [{ $ifNull: ['$tx.verificationStatus', 'not_required'] }, [...FEE_VERIFIED, ...FEE_PENDING]] },
      ...(range ? { 'tx.paidAt': range } : {}),
      ...extra.tx,
    } },
    { $set: { account: accountKey('$tx.paidToAccount', '$tx.paidToAccountLabel', accounts), status: { $cond: [{ $in: [{ $ifNull: ['$tx.verificationStatus', 'not_required'] }, FEE_VERIFIED] }, 'verified', 'pending'] } } },
  ];
}
function docSteps(range, accounts, extra = {}) {
  return [
    { $match: { 'payments.0': { $exists: true }, ...(range ? { payments: { $elemMatch: { paidAt: range } } } : {}), ...extra.parent } },
    { $project: { student: 1, center: 1, docName: '$name', docStatus: '$status', tx: '$payments' } },
    { $unwind: '$tx' },
    { $match: { ...(range ? { 'tx.paidAt': range } : {}), ...extra.tx } },
    { $set: { account: accountKey('$tx.paidToAccount', '$tx.paidToAccountLabel', accounts), status: { $cond: ['$tx.verified', 'verified', 'pending'] } } },
  ];
}
// A payment not verified yet: who has it now. Accountant = what the accountant's Fee Payments tab and document tabs
// show; Counselor = not forwarded yet; Centre = the centre was asked to pay (again); Old = the document already moved
// on (delivered, dispatched, deleted…) but its payment was never marked verified.
const DOC_WITH = {
  Requested: 'Counselor', Changes_Requested: 'Counselor', Correction_Requested: 'Counselor',
  Forwarded: 'Accountant', Fee_Pending: 'Accountant', Payment_Submitted: 'Accountant', Correction_Forwarded: 'Accountant',
  Center_Notified: 'Centre', Fee_Rejected: 'Centre',
};
const STATUS_TEXT = s => String(s || '').replace(/_/g, ' ').toLowerCase();
const REJECTED_ADMISSION = st => !!st && (['University_Rejected', 'Rejected', 'Accountant_Rejected'].includes(st.applicationStatus) || (st.applicationStatus === 'Cancelled' && st.rejectedVia === 'university'));
function waitingOf(r, student) {
  if (r.status === 'verified') return { with: '', note: '' };
  if (r.kind === 'Fee') {
    const w = r.tx.verificationStatus === 'pending_counselor' ? 'Counselor' : 'Accountant';
    return { with: w, note: REJECTED_ADMISSION(student) ? 'Admission rejected — adjust this payment on the Payment Desk' : '', rejected: REJECTED_ADMISSION(student) };
  }
  const w = DOC_WITH[r.docStatus] || 'Old';
  return { with: w, note: w === 'Old' ? `Document is ${STATUS_TEXT(r.docStatus)} — its payment was never marked verified` : w === 'Centre' ? 'The centre was asked to pay (again)' : '' };
}
const WITH_KEYS = { accountant: 'Accountant', counselor: 'Counselor', centre: 'Centre', old: 'Old' };

const advanceFilter = (range, extra = {}) => ({ kind: 'Deposit', status: 'Active', ...(range ? { date: range } : {}), ...extra });

// GET /bank-reconciliation/accounts
exports.accounts = asyncHandler(async (req, res) => {
  const range = dateRange(req.query);
  const group = [{ $group: { _id: { account: '$account', status: '$status' }, n: { $sum: 1 }, amount: { $sum: amountOf('$tx.amount') } } }];
  const accounts = await PaymentAccount.find({}).sort({ isActive: -1, label: 1 }).lean();
  const [fees, docs, advances] = await Promise.all([
    Payment.aggregate([...feeSteps(range, accounts), ...group]),
    StudentDocument.aggregate([...docSteps(range, accounts), ...group]),
    CentreAdvance.aggregate([
      { $match: advanceFilter(range) },
      { $group: { _id: { account: accountKey('$account', '$accountLabel', accounts), status: 'verified' }, n: { $sum: 1 }, amount: { $sum: amountOf('$amount') } } },
    ]),
  ]);
  const totals = new Map();
  for (const g of [...fees, ...docs, ...advances]) {
    const k = String(g._id.account);
    const t = totals.get(k) || { verified: { count: 0, amount: 0 }, pending: { count: 0, amount: 0 } };
    t[g._id.status].count += g.n;
    t[g._id.status].amount = Math.round((t[g._id.status].amount + g.amount) * 100) / 100;
    totals.set(k, t);
  }
  const empty = () => ({ verified: { count: 0, amount: 0 }, pending: { count: 0, amount: 0 } });
  const rows = accounts.map(a => ({
    _id: a._id, label: a.label, mode: a.mode, bankName: a.bankName || '', accountNumber: a.accountNumber || '', ifscCode: a.ifscCode || '',
    upiId: a.upiId || '', accountHolder: a.accountHolder || a.upiName || '', isActive: a.isActive !== false,
    ...(totals.get(String(a._id)) || empty()),
  }));
  const none = totals.get(NONE);
  if (none) rows.push({ _id: NONE, label: 'No bank chosen', mode: '', noAccount: true, isActive: true, ...none });
  // an account that was deleted but still has payments
  for (const [k, t] of totals) {
    if (k !== NONE && !accounts.some(a => String(a._id) === k)) rows.push({ _id: k, label: 'Removed account', mode: '', removed: true, isActive: false, ...t });
  }
  res.json({ accounts: rows });
});

// GET /bank-reconciliation/payments
exports.payments = asyncHandler(async (req, res) => {
  const accountId = String(req.query.accountId || '');
  if (accountId !== NONE && !mongoose.isValidObjectId(accountId)) throw bad('Choose a bank');
  // tab=all: verified and not verified together (the Excel statement); all=1: every row at once, no pages
  const tab = ['pending', 'all'].includes(req.query.tab) ? req.query.tab : 'verified';
  const everything = req.query.all === '1';
  const MAX_ROWS = 20000;
  const range = dateRange(req.query);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  const acc = accountId === NONE ? null : new mongoose.Types.ObjectId(accountId);
  const q = String(req.query.search || '').trim();
  const rx = q ? new RegExp(esc(q), 'i') : null;

  // search: student name / enrollment, centre name, or the UTR
  let studentIds = null, centreIds = null;
  if (rx) {
    [studentIds, centreIds] = await Promise.all([
      Student.find({ $or: [{ name: rx }, { enrollmentNumber: rx }, { phone: rx }] }).distinct('_id'),
      Center.find({ $or: [{ name: rx }, { organisationName: rx }] }).distinct('_id'),
    ]);
  }
  const searchTx = rx ? { $or: [{ student: { $in: studentIds } }, { center: { $in: centreIds } }, { 'tx.utrRef': rx }] } : {};
  const accounts = await PaymentAccount.find({}).select('label').lean();
  const label = acc ? accounts.find(a => String(a._id) === accountId)?.label : null;
  const onAccount = { account: acc || NONE };
  // look only at records that could hold this bank's payments (by id, or by name for older ones)
  const parentOf = prefix => (acc ? { $or: [{ [`${prefix}.paidToAccount`]: acc }, ...(label ? [{ [`${prefix}.paidToAccountLabel`]: label }] : [])] } : {});

  const pick = [{ $match: { ...(tab === 'all' ? {} : { status: tab }), ...onAccount, ...searchTx } }];
  const shape = kind => ({ $project: { _id: 0, kind: { $literal: kind }, parentId: '$_id', student: 1, center: 1, docName: 1, docStatus: 1, tx: 1, status: 1 } });
  const [fees, docs, advances] = await Promise.all([
    Payment.aggregate([...feeSteps(range, accounts, { parent: parentOf('transactions') }), ...pick, shape('Fee')]),
    StudentDocument.aggregate([...docSteps(range, accounts, { parent: parentOf('payments') }), ...pick, shape('Document')]),
    tab !== 'pending'
      ? CentreAdvance.find(advanceFilter(range, { $and: [
        acc ? { $or: [{ account: acc }, ...(label ? [{ account: null, accountLabel: label }] : [])] } : { account: null, accountLabel: { $nin: accounts.map(a => a.label) } },
        ...(rx ? [{ $or: [{ center: { $in: centreIds } }, { utrRef: rx }] }] : []),
      ] })).lean()
      : [],
  ]);

  let all = [
    ...fees, ...docs,
    ...advances.map(a => ({ kind: 'Centre advance', parentId: a._id, center: a.center, status: 'verified',
      tx: { _id: a._id, amount: a.amount, mode: a.mode, utrRef: a.utrRef, paidAt: a.date, note: a.note, paymentScreenshot: a.paymentScreenshot, recordedBy: a.recordedBy, verifiedAt: a.createdAt, createdAt: a.createdAt } })),
  ];
  // who has each waiting payment; ?with= keeps one group (the counts of every group come back in the summary)
  const groups = { Accountant: 0, Counselor: 0, Centre: 0, Old: 0 };
  const waitingStudents = new Map((await Student.find({ _id: { $in: [...new Set(all.filter(r => r.kind === 'Fee' && r.status !== 'verified').map(r => String(r.student)))] } })
    .select('applicationStatus rejectedVia').lean()).map(x => [String(x._id), x]));
  for (const r of all) {
    r.waiting = waitingOf(r, waitingStudents.get(String(r.student)));
    if (r.waiting.with) groups[r.waiting.with] += 1;
  }
  const wantWith = WITH_KEYS[String(req.query.with || '').toLowerCase()];
  if (wantWith) all = all.filter(r => r.waiting.with === wantWith);

  // newest first: verified — the one verified last on top (recorded straight away = when it was recorded);
  // not verified — the one added last on top
  // the statement (tab=all) goes by payment date, the newest paid on top
  const when = r => new Date((tab === 'verified' ? r.tx.verifiedAt : null) || r.tx.createdAt || r.tx.paidAt || 0).getTime();
  if (tab === 'all') all.sort((x, y) => new Date(y.tx.paidAt || 0) - new Date(x.tx.paidAt || 0) || new Date(y.tx.createdAt || 0) - new Date(x.tx.createdAt || 0) || String(y.tx._id).localeCompare(String(x.tx._id)));
  else all.sort((x, y) => when(y) - when(x) || new Date(y.tx.paidAt || 0) - new Date(x.tx.paidAt || 0) || String(y.tx._id).localeCompare(String(x.tx._id)));

  const total = all.length;
  const amount = Math.round(all.reduce((s, r) => s + (Number(r.tx.amount) || 0), 0) * 100) / 100;
  if (everything && total > MAX_ROWS) throw bad(`${total} payments are too many for one file — choose a shorter date range (at most ${MAX_ROWS})`);
  const slice = everything ? all : all.slice((page - 1) * limit, page * limit);

  const ids = list => [...new Set(list.filter(Boolean).map(String))];
  const [students, users] = await Promise.all([
    Student.find({ _id: { $in: ids(slice.map(r => r.student)) } }).select('name enrollmentNumber courseName courseYear center applicationStatus').lean(),
    User.find({ _id: { $in: ids(slice.flatMap(r => [r.tx.verifiedBy, r.tx.recordedBy, r.tx.counselorReviewedBy])) } }).select('name role').lean(),
  ]);
  const studentOf = new Map(students.map(s => [String(s._id), s]));
  const centres = new Map((await Center.find({ _id: { $in: ids([...slice.map(r => r.center), ...students.map(s => s.center)]) } }).select('name organisationName city').lean()).map(c => [String(c._id), c]));
  const userOf = id => { const u = id && users.find(x => String(x._id) === String(id)); return u ? { name: u.name, role: u.role } : null; };

  const rows = slice.map(r => {
    const s = r.student ? studentOf.get(String(r.student)) : null;
    const c = centres.get(String(r.center || s?.center || ''));
    const t = r.tx;
    return {
      key: `${r.kind}:${t._id}`, kind: r.kind, parentId: r.parentId, txId: t._id, docName: r.docName || '', status: r.status,
      student: s ? { _id: s._id, name: s.name, enrollmentNumber: s.enrollmentNumber || '', course: [s.courseName, s.courseYear].filter(Boolean).join(' '), applicationStatus: s.applicationStatus } : null,
      centre: c ? { _id: c._id, name: c.name || c.organisationName || '', city: c.city || '' } : null,
      amount: Number(t.amount) || 0, mode: t.mode || '', utrRef: t.utrRef || '', upiId: t.upiId || '', bankName: t.bankName || '',
      accountHolder: t.accountHolder || '', accountNumber: t.accountNumber || '', paidAt: t.paidAt || null, note: t.note || '',
      screenshot: t.paymentScreenshot || '', waitingWith: r.waiting?.with || '', waitingNote: r.waiting?.note || '', canVerify: r.status !== 'verified' && ['Accountant', 'Old'].includes(r.waiting?.with) && !r.waiting?.rejected,   // with the accountant, or an old record (its document already moved on)
      recordedBy: userOf(t.recordedBy), recordedAt: t.createdAt || null,
      verifiedBy: r.status === 'verified' ? userOf(t.verifiedBy) || (r.kind === 'Centre advance' ? userOf(t.recordedBy) : null) : null,
      verifiedAt: r.status === 'verified' ? (t.verifiedAt || null) : null,
    };
  });
  res.json({ rows, total, page, pages: Math.ceil(total / limit) || 1, summary: { amount, groups } });
});

// ── Verify a payment from the bank page ──────────────────────
// POST /bank-reconciliation/verify { kind: 'Fee' | 'Document', parentId, txId, note? }
// The same record every other page reads is changed, so the payment leaves the Fee Payments tab (and the counselor's
// queue) and counts as paid everywhere. Only what is waiting with the accountant can be verified here (a fee payment the
// counselor forwarded, a document at the accountant's step). A document whose payments are now all verified moves on to Dispatch, as when
// the accountant verifies it from the document's tab.
const { audit, notify, notifyCounselors } = require('../utils/helpers');
const { isUniRejected } = require('../utils/accountsUtil');
const { paymentVerified } = require('./document.controller');

exports.verify = asyncHandler(async (req, res) => {
  const { kind, parentId, txId } = req.body || {};
  const note = String(req.body?.note || '').trim();
  if (!mongoose.isValidObjectId(parentId) || !mongoose.isValidObjectId(txId)) throw bad('Choose a payment');

  if (kind === 'Fee') {
    const payment = await Payment.findById(parentId).populate('student', 'name center counselor applicationStatus rejectedVia');
    const tx = payment?.transactions.id(txId);
    if (!tx || (tx.type || 'Fee') !== 'Fee') { const e = new Error('Payment not found'); e.status = 404; throw e; }
    if (!FEE_PENDING.includes(tx.verificationStatus)) throw bad(tx.verificationStatus === 'rejected' ? 'This payment was rejected' : tx.verificationStatus === 'adjusted' ? 'This payment was adjusted in a settlement' : 'This payment is already verified');
    if (tx.verificationStatus === 'pending_counselor') throw bad('This payment is still with the counselor — it can be verified once the counselor forwards it');
    if (isUniRejected(payment.student)) throw bad('This admission was rejected: adjust its payment in a settlement (Payment Desk) instead of verifying it');
    const prev = tx.verificationStatus;
    tx.verificationStatus = 'verified';
    tx.verificationNote = note || 'Verified in Bank Reconciliation';
    tx.verifiedBy = req.user._id;
    tx.verifiedAt = new Date();
    payment.lastUpdatedBy = req.user._id;
    payment.lastUpdatedAt = new Date();
    await payment.save();          // paid / due recalculated
    const s = payment.student;
    await audit('bank_reconciliation_verified', 'Payment', payment._id, req.user, { txId: tx._id, amount: tx.amount, utrRef: tx.utrRef, prevStatus: prev },
      `Verified ₹${tx.amount} (${tx.utrRef || 'no UTR'}) for ${s?.name || 'student'} in Bank Reconciliation`);
    const message = `Fee payment of ₹${tx.amount} for ${s?.name || 'student'} verified ✓ by ${req.user.name || 'the accountant'}`;
    await notifyCounselors({ counselorId: s?.counselor, centerId: s?.center }, { message, type: 'payment_verified', studentId: s?._id });
    const centreUsers = await User.find({ centerId: s?.center, role: 'Center', isActive: true }).select('_id').lean();
    if (centreUsers.length) await notify(centreUsers.map(u => u._id), { message: `Your fee payment of ₹${tx.amount} for ${s?.name || 'the student'} has been verified ✓`, type: 'payment_verified', role: 'Center', studentId: s?._id });
    return res.json({ ok: true, kind, status: 'verified' });
  }

  if (kind === 'Document') {
    const doc = await StudentDocument.findById(parentId).populate('student', 'name center counselor').populate('center', 'name city state');
    const p = doc?.payments.id(txId);
    if (!p) { const e = new Error('Payment not found'); e.status = 404; throw e; }
    if (p.verified) throw bad('This payment is already verified');
    // with the accountant, or an old record (the document already moved on — delivered, dispatched… — and only its
    // payment was never marked verified); not one still with the counselor or the centre
    const docWith = DOC_WITH[doc.status] || 'Old';
    if (!['Accountant', 'Old'].includes(docWith)) throw bad(docWith === 'Counselor' ? 'This document is still with the counselor — it can be verified once it reaches the accountant' : 'The centre was asked to pay (again) — verify it once the payment is submitted');
    p.verified = true; p.verifiedBy = req.user._id; p.verifiedAt = new Date();
    // the document was waiting on its payment: once every payment is verified it goes on to Dispatch
    const advanced = doc.status === 'Payment_Submitted' && doc.payments.every(x => x.verified);
    if (advanced) await paymentVerified(doc, req.user, note || 'Payment verified in Bank Reconciliation');
    doc.lastUpdatedBy = req.user._id;
    doc.lastUpdatedAt = new Date();
    await doc.save();
    await audit('bank_reconciliation_verified', 'StudentDocument', doc._id, req.user, { paymentId: p._id, amount: p.amount, utrRef: p.utrRef, advanced },
      `Verified ₹${p.amount} for document "${doc.name}" (${doc.student?.name || 'student'}) in Bank Reconciliation${advanced ? ' — sent on to Dispatch' : ''}`);
    const centreUsers = await User.find({ centerId: doc.center?._id || doc.center, role: 'Center', isActive: true }).select('_id').lean();
    if (centreUsers.length) await notify(centreUsers.map(u => u._id), { message: `Your payment of ₹${p.amount} for document "${doc.name}" has been verified ✓`, type: 'payment_verified', role: 'Center', documentId: doc._id });
    return res.json({ ok: true, kind, status: 'verified', advanced });
  }

  throw bad('This kind of payment cannot be verified here');
});

// ── Balance (the Bank Book's way, so both pages agree) ───────
// GET /bank-reconciliation/balance?accountId=&from=&to=   (no dates = all dates up to today)
// For each bank: the balance on the first day (an opening entered on the Payment Desk, else what came before),
// + verified money received − withdrawals − expenses (the Expenses page) = the balance it should have.
exports.balance = asyncHandler(async (req, res) => {
  const { buildBankBook } = require('./accountsMoney.controller')._internals;
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const from = req.query.from || '2000-01-01';
  const to = req.query.to || today;
  for (const [v, label] of [[from, 'From'], [to, 'To']]) if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad(`${label} must be a date`);
  const accountId = String(req.query.accountId || '');
  if (accountId && !mongoose.isValidObjectId(accountId)) throw bad('Choose a bank');
  const book = await buildBankBook({ from, to, ...(accountId ? { accountId } : {}) });
  const rows = book.rows.filter(r => r.key !== 'cash').map(r => ({
    accountId: r.key, label: r.label, hasOpening: r.hasOpening, openingAsOn: r.openingAsOn,
    opening: r.opening, received: r.collection, withdrawn: r.withdrawn, expenses: r.expenses, balance: r.balance,
  }));
  res.json({ from: req.query.from || '', to: req.query.to || '', asOn: to, rows });
});
