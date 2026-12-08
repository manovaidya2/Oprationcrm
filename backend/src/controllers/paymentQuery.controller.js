const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PaymentQuery = require('../models/PaymentQuery');
const Student = require('../models/Student');
const Center = require('../models/Center');
const Payment = require('../models/Payment');
const StudentBill = require('../models/StudentBill');
const CentreBill = require('../models/CentreBill');
const { audit, notify } = require('../utils/helpers');
const { feeSummary, myCentres, assertStudentInScope, viewersByCentre } = require('./marksheetRequest.controller');
const { statementsOf } = require('./studentBill.controller');

// Payment queries: a counselor asks the Viewer Counselor(s) of a centre to talk to the centre and get the fee that
// has not come in. Both sides add updates; it closes with a confirmation (and a note).
// Two kinds:
//  - 'student': one student (Admission Timeline billing, Request Marksheets), optionally with the student's bill
//  - 'centre':  many students of a centre, with a centre bill (Centre Billing)
// One open query per student, and one open centre query per centre: a newer bill is attached to that same query
// (it shows as an update) instead of raising another one. Once it is closed, a new one can be raised.

const isId = v => mongoose.isValidObjectId(v);
const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const text = (v, max = 1000) => String(v || '').trim().slice(0, max);
const rupees = v => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
// "Ravi Kumar (EN-1 · BA 2024) · Sunrise Study Centre"
const whoText = (student, centre) => `${student.name}${[student.enrollmentNumber, [student.courseName, student.courseYear].filter(Boolean).join(' ')].filter(Boolean).length
  ? ` (${[student.enrollmentNumber, [student.courseName, student.courseYear].filter(Boolean).join(' ')].filter(Boolean).join(' · ')})` : ''} · ${centre?.name || ''}`;
const billText = bill => `Bill ${bill.billNo}: ${rupees(bill.grandDue)} due${bill.docDue > 0 ? ` (course fee ${rupees(bill.course?.due)} + document charges ${rupees(bill.docDue)})` : ''}`;
// "Sunrise Study Centre (Patna)"
const centreText = centre => `${centre?.name || 'the centre'}${centre?.city ? ` (${centre.city})` : ''}`;
const centreBillText = bill => `Bill ${bill.billNo}: ${bill.studentCount} student${bill.studentCount === 1 ? '' : 's'} · ${rupees(bill.grandDue)} due${bill.docDue > 0 ? ` (course fee ${rupees(bill.feeDue)} + document charges ${rupees(bill.docDue)})` : ''}`;

// a bill of this student, given by id
async function billFor(billId, student) {
  if (!isId(billId)) throw fail(400, 'Bill not found');
  const bill = await StudentBill.findById(billId);
  if (!bill || String(bill.student) !== String(student._id)) throw fail(400, 'That bill is not for this student');
  return bill;
}

// a centre bill of this centre, given by id
async function centreBillFor(billId, centerId) {
  if (!isId(billId)) throw fail(400, 'Bill not found');
  const bill = await CentreBill.findById(billId);
  if (!bill || String(bill.center) !== String(centerId)) throw fail(400, 'That bill is not for this centre');
  return bill;
}

// which queries a login sees: Admin all; an Accountant the centre queries (Centre Billing) of every centre; a Viewer
// Counselor its centres'; a counselor its own and its centres'
async function scopeFilter(user) {   // (also used for the sidebar badge)
  if (user.role === 'Admin') return {};
  if (user.role === 'Accountant') return { kind: 'centre' };
  const centres = await myCentres(user);
  if (user.role === 'ViewerCounselor') return { center: { $in: centres } };
  return { $or: [{ raisedBy: user._id }, { center: { $in: centres } }] };
}

async function loadInScope(req) {
  if (!isId(req.params.id)) throw fail(404, 'Query not found');
  const query = await PaymentQuery.findOne({ _id: req.params.id, ...(await scopeFilter(req.user)) });
  if (!query) throw fail(404, 'Query not found');
  return query;
}

const populated = q => q
  .populate('student', 'name enrollmentNumber courseName courseYear phone')
  .populate('center', 'name city')
  .populate('raisedBy', 'name role')
  .populate('bill', 'billNo grandDue course.due docDue createdAt')
  .populate('centreBill', 'billNo grandDue feeDue docDue studentCount createdAt')
  .populate('updates.by', 'name role')
  .populate('updates.bill', 'billNo grandDue createdAt')
  .populate('updates.centreBill', 'billNo grandDue createdAt')
  .populate('closedBy', 'name role')
  .populate('requeriedBy', 'name role')
  .populate('etaBy', 'name role');

// what is due now: a student query — the student's course fee; a centre query — what the students on its bill owe now
async function withFees(queries) {
  const studentIds = queries.filter(q => q.kind !== 'centre' && q.student).map(q => q.student?._id || q.student);
  const payments = await Payment.find({ student: { $in: studentIds } })
    .select('student totalFee discount transactions.amount transactions.type transactions.documentRef transactions.verificationStatus').lean();
  const payBy = new Map(payments.map(p => [String(p.student), p]));

  const billIds = queries.filter(q => q.kind === 'centre' && q.centreBill).map(q => q.centreBill._id || q.centreBill);
  const bills = billIds.length ? await CentreBill.find({ _id: { $in: billIds } }).select('students.student').lean() : [];
  const billStudents = new Map(bills.map(b => [String(b._id), (b.students || []).map(s => String(s.student))]));
  const allIds = [...new Set(bills.flatMap(b => (b.students || []).map(s => String(s.student))))];
  const sts = allIds.length ? await statementsOf(allIds) : new Map();

  // every bill sent on each query (the first one and each newer one), oldest first
  const qIds = queries.map(q => q._id);
  const [sBills, cBills] = qIds.length ? await Promise.all([
    StudentBill.find({ query: { $in: qIds } }).select('billNo grandDue course.due docDue createdAt createdBy query').populate('createdBy', 'name').lean(),
    CentreBill.find({ query: { $in: qIds } }).select('billNo grandDue feeDue docDue studentCount createdAt createdBy query').populate('createdBy', 'name').lean(),
  ]) : [[], []];
  const billsBy = new Map();
  [...sBills.map(b => ({ ...b, kind: 'student' })), ...cBills.map(b => ({ ...b, kind: 'centre' }))]
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .forEach(b => { const k = String(b.query); if (!billsBy.has(k)) billsBy.set(k, []); billsBy.get(k).push(b); });

  const viewers = await viewersByCentre([...new Set(queries.map(q => String(q.center?._id || q.center)))]);
  return queries.map(q => {
    const out = { ...q, bills: billsBy.get(String(q._id)) || [], viewers: viewers.get(String(q.center?._id || q.center)) || [] };
    if (q.kind === 'centre') {
      const list = (billStudents.get(String(q.centreBill?._id || q.centreBill)) || []).map(id => sts.get(id)).filter(Boolean);
      out.centreNow = {
        students: list.length,
        stillDue: list.filter(st => st.grandDue > 0).length,
        due: r2(list.reduce((t, st) => t + st.grandDue, 0)),
        pending: r2(list.reduce((t, st) => t + st.course.pending + st.docPending, 0)),
      };
    } else {
      out.fee = feeSummary(payBy.get(String(q.student?._id || q.student)));
    }
    return out;
  });
}

const reply = async id => (await withFees([await populated(PaymentQuery.findById(id)).lean()]))[0];

// who else hears about a change: the counselor who raised it, and the centre's Viewer Counselors (not the author)
async function tellOthers(query, user, message) {
  const viewers = (await viewersByCentre([String(query.center)])).get(String(query.center)) || [];
  const ids = [String(query.raisedBy), ...viewers.map(v => String(v._id))].filter(id => id !== String(user._id));
  if (ids.length) await notify([...new Set(ids)], { message, type: 'payment_query', studentId: query.student || undefined });
}

// what the query is about, for messages: the student's name, or the centre's
async function subjectOf(query) {
  if (query.kind === 'centre') return centreText(await Center.findById(query.center).select('name city').lean());
  return (await Student.findById(query.student).select('name').lean())?.name || '';
}

exports.scopeFilter = scopeFilter;

// GET /payment-queries?status=Open|Requery|Closed — Open: open and not asked again; Requery: open and asked again
// (re-queried — the Viewer Counselor's most important tab); Closed
const TAB_FILTER = {
  Open:    { status: 'Open', requeriedAt: null },
  Requery: { status: 'Open', requeriedAt: { $ne: null } },
  Closed:  { status: 'Closed' },
};
exports.list = asyncHandler(async (req, res) => {
  const tab = TAB_FILTER[req.query.status] ? req.query.status : 'Open';
  const scope = await scopeFilter(req.user);
  const queries = await populated(PaymentQuery.find({ ...scope, ...TAB_FILTER[tab] }))
    .sort(tab === 'Open' ? 'createdAt' : tab === 'Requery' ? '-requeriedAt' : '-closedAt').limit(500).lean();
  const [open, requery] = await Promise.all([
    PaymentQuery.countDocuments({ ...scope, ...TAB_FILTER.Open }),
    PaymentQuery.countDocuments({ ...scope, ...TAB_FILTER.Requery }),
  ]);
  res.json({ queries: await withFees(queries), counts: { Open: open, Requery: requery } });
});

// POST /payment-queries/:id/eta { date: 'YYYY-MM-DD' | '' (remove), note? } — the Viewer Counselor's estimate of when
// the centre will settle it. Shown to the counselor wherever the query shows; changing it is written in the query.
exports.setEta = asyncHandler(async (req, res) => {
  const query = await loadInScope(req);
  if (query.status !== 'Open') throw fail(400, 'This query is closed');
  const raw = String(req.body.date || '').trim();
  const note = text(req.body.note, 300);
  const fmt = d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  let line;
  if (!raw) {
    if (!query.etaAt) throw fail(400, 'There is no expected date to remove');
    line = `Expected date removed (was ${fmt(query.etaAt)})${note ? `: ${note}` : ''}`;
    query.etaAt = undefined;
    query.etaNote = undefined;
  } else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw fail(400, 'Choose the expected date');
    const at = new Date(`${raw}T18:00:00+05:30`);   // that day, India
    const today = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) + 'T00:00:00+05:30');
    if (Number.isNaN(at.getTime()) || at < today) throw fail(400, 'The expected date cannot be in the past');
    const changed = query.etaAt && fmt(query.etaAt) !== fmt(at);
    if (query.etaAt && !changed && (note || '') === (query.etaNote || '')) throw fail(400, 'Nothing changed');
    line = `${changed ? `Expected date changed to ${fmt(at)} (was ${fmt(query.etaAt)})` : `Expected to be settled by ${fmt(at)}`}${note ? `: ${note}` : ''}`;
    query.etaAt = at;
    query.etaNote = note || undefined;
  }
  query.etaBy = req.user._id;
  query.etaSetAt = new Date();
  query.updates.push({ by: req.user._id, at: new Date(), text: line, eta: true });
  await query.save();
  const subject = await subjectOf(query);
  await tellOthers(query, req.user, `${subject}: ${line} — ${req.user.name || req.user.role}`);
  await audit('payment_query_eta', query.kind === 'centre' ? 'Center' : 'Student', query.kind === 'centre' ? query.center : query.student, req.user,
    { queryId: query._id, etaAt: query.etaAt || null, note }, `Payment query expected date: ${subject} — ${line}`);
  res.json(await reply(query._id));
});

// POST /payment-queries/:id/requery { text? } — the counselor asks again about the same query (the fee has still not
// come in): it moves to the Viewer Counselor's Re-query tab until it is closed, and they are told. A closed query is
// opened again — unless another query is open for the same student / centre (re-query that one).
exports.requery = asyncHandler(async (req, res) => {
  const query = await loadInScope(req);
  const note = text(req.body.text, 500);
  const fmt = d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  let reopened = '';
  if (query.status === 'Closed') {
    const same = query.kind === 'centre' ? { center: query.center, kind: 'centre' } : { student: query.student };
    const other = await PaymentQuery.findOne({ ...same, status: 'Open', _id: { $ne: query._id } }).select('_id').lean();
    if (other) throw fail(409, 'Another query is open for this — re-query that one');
    reopened = ` — opened again (it was closed ${fmt(query.closedAt || new Date())}${query.closeNote ? `: “${query.closeNote}”` : ''})`;
    query.status = 'Open';
    query.closedAt = undefined;
    query.closedBy = undefined;
    query.closeNote = undefined;
  }
  query.requeryCount = (query.requeryCount || 0) + 1;
  query.requeriedAt = new Date();
  query.requeriedBy = req.user._id;
  query.requeryNote = note || undefined;
  query.updates.push({ by: req.user._id, at: new Date(), text: `Re-query${query.requeryCount > 1 ? ` (${query.requeryCount})` : ''}${reopened}${note ? `: ${note}` : ''}`, requery: true });
  await query.save();
  const subject = await subjectOf(query);
  await tellOthers(query, req.user, `Re-query${query.requeryCount > 1 ? ` (${query.requeryCount})` : ''} from ${req.user.name || req.user.role}: ${subject}${note ? ` — ${note}` : ' — the fee has still not come in'}`);
  await audit('payment_query_requery', query.kind === 'centre' ? 'Center' : 'Student', query.kind === 'centre' ? query.center : query.student, req.user,
    { queryId: query._id, count: query.requeryCount, reopened: !!reopened, note }, `Payment query re-queried: ${subject}`);
  res.json(await reply(query._id));
});

// a centre query, with a centre bill from Centre Billing
async function createCentreQuery(req, res) {
  if (!isId(req.body.centreBillId)) throw fail(400, 'Bill not found');
  const bill = await CentreBill.findById(req.body.centreBillId);
  if (!bill) throw fail(400, 'Bill not found');
  if (!['Admin', 'Accountant'].includes(req.user.role) && !(await myCentres(req.user)).includes(String(bill.center))) throw fail(403, 'This centre is not one of yours');
  const centre = await Center.findById(bill.center).select('name city').lean();
  if (!centre) throw fail(400, 'The centre is not found');
  const open = await PaymentQuery.findOne({ center: centre._id, kind: 'centre', status: 'Open' }).select('_id').lean();
  if (open) throw fail(409, `There is already an open payment query for ${centre.name} — attach the new bill to it`);
  if (!(bill.grandDue > 0)) throw fail(400, 'Nothing is due on this bill');
  const viewers = (await viewersByCentre([String(centre._id)])).get(String(centre._id)) || [];
  if (!viewers.length) throw fail(400, `No Viewer Counselor is assigned to ${centre.name} — ask Admin to assign one`);

  const message = text(req.body.message) || `${centreText(centre)} — ${centreBillText(bill)}. Please talk to the centre and get it paid.`;
  const query = await PaymentQuery.create({
    kind: 'centre', center: centre._id, raisedBy: req.user._id, message, centreBill: bill._id,
    feeAtRaise: { netFee: bill.grandTotal, paidAmount: bill.grandPaid, dueAmount: bill.grandDue },
  });
  bill.query = query._id;
  await bill.save();
  await notify(viewers.map(v => v._id), {
    message: `Payment query from ${req.user.name || 'a counselor'}: ${centreText(centre)} — ${centreBillText(bill)}.${message.includes(bill.billNo) ? '' : ` ${message}`}`,
    type: 'payment_query',
  });
  await audit('payment_query_raised', 'Center', centre._id, req.user, { queryId: query._id, due: bill.grandDue, billNo: bill.billNo, students: bill.studentCount }, `Centre payment query raised: ${centre.name}`);
  res.status(201).json(await reply(query._id));
}

// POST /payment-queries { studentId, message, billId? } — a query about one student, with a bill from the Admission
// Timeline attached or without one. { centreBillId, message } — a query about a centre, with a centre bill.
exports.create = asyncHandler(async (req, res) => {
  if (req.body.centreBillId) return createCentreQuery(req, res);
  if (req.user.role === 'Accountant') throw fail(403, 'Raise the query from Centre Billing, with a centre bill');
  if (!isId(req.body.studentId)) throw fail(400, 'Choose the student');
  const student = await Student.findById(req.body.studentId).select('name enrollmentNumber courseName courseYear center counselor').populate('center', 'name');
  await assertStudentInScope(req.user, student);
  if (!student.center) throw fail(400, 'The student has no centre');
  const open = await PaymentQuery.findOne({ student: student._id, status: 'Open' }).select('_id').lean();
  if (open) throw fail(409, `There is already an open payment query for ${student.name} — attach the new bill to it`);
  const fee = feeSummary(await Payment.findOne({ student: student._id }).lean());
  const bill = req.body.billId ? await billFor(req.body.billId, student) : null;
  if (bill ? !(bill.grandDue > 0) : !(fee.dueAmount > 0)) throw fail(400, bill ? 'Nothing is due on this bill' : 'The course fee is fully paid — nothing to ask for');
  const viewers = (await viewersByCentre([String(student.center._id)])).get(String(student.center._id)) || [];
  if (!viewers.length) throw fail(400, `No Viewer Counselor is assigned to ${student.center.name} — ask Admin to assign one`);

  const message = text(req.body.message) || (bill
    ? `${whoText(student, student.center)} — ${billText(bill)}. Please talk to the centre and get it paid.`
    : 'Course fee has not come in — please talk to the centre and get it paid.');
  const query = await PaymentQuery.create({
    kind: 'student', student: student._id, center: student.center._id, raisedBy: req.user._id, message, bill: bill?._id,
    feeAtRaise: { netFee: fee.netFee, paidAmount: fee.paidAmount, dueAmount: fee.dueAmount },
  });
  if (bill) { bill.query = query._id; await bill.save(); }
  await notify(viewers.map(v => v._id), {
    message: bill
      ? `Payment query from ${req.user.name || 'a counselor'}: ${whoText(student, student.center)} — ${billText(bill)}.${message.includes(bill.billNo) ? '' : ` ${message}`}`
      : `Payment query from ${req.user.name || 'a counselor'}: ${student.name} (${student.center.name}) — ₹${fee.dueAmount.toLocaleString('en-IN')} course fee due. ${message}`,
    type: 'payment_query', studentId: student._id,
  });
  await audit('payment_query_raised', 'Student', student._id, req.user, { queryId: query._id, due: bill ? bill.grandDue : fee.dueAmount, billNo: bill?.billNo }, `Payment query raised: ${student.name}`);
  res.status(201).json(await reply(query._id));
});

// POST /payment-queries/:id/updates { text } — either side writes what happened (talked to the centre, promised date…)
exports.addUpdate = asyncHandler(async (req, res) => {
  const query = await loadInScope(req);
  if (query.status !== 'Open') throw fail(400, 'This query is closed');
  const t = text(req.body.text);
  if (!t) throw fail(400, 'Write the update');
  query.updates.push({ by: req.user._id, at: new Date(), text: t });
  await query.save();
  await tellOthers(query, req.user, `Payment query update (${await subjectOf(query)}) from ${req.user.name || req.user.role}: ${t}`);
  res.json(await reply(query._id));
});

// POST /payment-queries/:id/bill { billId, text? } — the counselor attaches a newer bill to the open query (the same
// query is used again: it shows as an update, and the Viewer Counselor is told). A student query takes a student
// bill, a centre query a centre bill.
exports.attachBill = asyncHandler(async (req, res) => {
  const query = await loadInScope(req);
  if (query.status !== 'Open') throw fail(400, 'This query is closed');
  const note = text(req.body.text, 500);
  const withNote = s => `${s}${note ? `. ${note}` : ''}`;
  if (query.kind === 'centre') {
    const bill = await centreBillFor(req.body.billId, query.center);
    if (String(query.centreBill || '') === String(bill._id)) throw fail(400, `Bill ${bill.billNo} is already on this query`);
    const centre = await Center.findById(query.center).select('name city').lean();
    query.centreBill = bill._id;
    query.updates.push({ by: req.user._id, at: new Date(), text: withNote(`${centreBillText(bill)} — new bill attached`), centreBill: bill._id });
    await query.save();
    bill.query = query._id;
    await bill.save();
    await tellOthers(query, req.user, withNote(`New bill on the payment query: ${centreText(centre)} — ${centreBillText(bill)}`));
    await audit('payment_query_bill', 'Center', query.center, req.user, { queryId: query._id, billNo: bill.billNo }, `Centre bill ${bill.billNo} attached: ${centre?.name || ''}`);
    return res.json(await reply(query._id));
  }
  const student = await Student.findById(query.student).select('name enrollmentNumber courseName courseYear center').populate('center', 'name');
  const bill = await billFor(req.body.billId, student);
  if (String(query.bill || '') === String(bill._id)) throw fail(400, `Bill ${bill.billNo} is already on this query`);
  query.bill = bill._id;
  query.updates.push({ by: req.user._id, at: new Date(), text: withNote(`${billText(bill)} — new bill attached`), bill: bill._id });
  await query.save();
  bill.query = query._id;
  await bill.save();
  await tellOthers(query, req.user, withNote(`New bill on the payment query: ${whoText(student, student.center)} — ${billText(bill)}`));
  await audit('payment_query_bill', 'Student', query.student, req.user, { queryId: query._id, billNo: bill.billNo }, `Bill ${bill.billNo} attached: ${student.name}`);
  res.json(await reply(query._id));
});

// POST /payment-queries/:id/close { confirm: true, note } — closed once it is confirmed (e.g. the centre has paid)
exports.close = asyncHandler(async (req, res) => {
  const query = await loadInScope(req);
  if (query.status !== 'Open') throw fail(400, 'This query is already closed');
  if (req.body.confirm !== true && req.body.confirm !== 'true') throw fail(400, 'Confirm to close the query');
  query.status = 'Closed';
  query.closedBy = req.user._id;
  query.closedAt = new Date();
  query.closeNote = text(req.body.note);
  await query.save();
  const subject = await subjectOf(query);
  await tellOthers(query, req.user, `Payment query closed (${subject}) by ${req.user.name || req.user.role}${query.closeNote ? `: ${query.closeNote}` : ''}`);
  await audit('payment_query_closed', query.kind === 'centre' ? 'Center' : 'Student', query.kind === 'centre' ? query.center : query.student, req.user,
    { queryId: query._id, note: query.closeNote }, `Payment query closed: ${subject}`);
  res.json(await reply(query._id));
});
