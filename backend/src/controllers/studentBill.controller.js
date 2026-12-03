const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const StudentBill = require('../models/StudentBill');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const StudentDocument = require('../models/StudentDocument');
const PaymentQuery = require('../models/PaymentQuery');
const { audit } = require('../utils/helpers');
const { COUNTED, PENDING } = require('../utils/accountsUtil');
const { myCentres, assertStudentInScope, viewersByCentre } = require('./marksheetRequest.controller');

// A student's billing, opened by the counselor from the Admission Timeline: what the student owes (course fee
// and document charges), the bills made so far and the open payment query. A bill is a numbered snapshot of
// what is still due; it can be sent to the centre's Viewer Counselor with a payment query.
// Only payments that count as paid are in the bill — verified ones, or ones that needed no verification
// (the same rule as the Payment record and the timeline). Payments still waiting for verification are left out,
// unless the counselor ticks one to count it as paid on that bill (it stays unverified everywhere else).

const isId = v => mongoose.isValidObjectId(v);
const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const sum = list => r2(list.reduce((s, x) => s + (Number(x.amount) || 0), 0));
const id = v => String(v?._id || v || '');

async function loadStudent(studentId) {
  if (!isId(studentId)) throw fail(404, 'Student not found');
  const student = await Student.findById(studentId)
    .select('name enrollmentNumber courseName courseYear phone fatherName center counselor university universityName applicationStatus')
    .populate('center', 'name organisationName city state')
    .populate('university', 'name')
    .populate('counselor', 'name')
    .lean();
  if (!student) throw fail(404, 'Student not found');
  return student;
}

// who may see a student's billing / bills: Admin and Accountant all; a counselor their own students and their
// centres'; a Viewer Counselor their centres'
async function assertCanSee(user, student) {
  if (!student) throw fail(404, 'Student not found');
  if (['Admin', 'Accountant'].includes(user.role)) return;
  if (user.role === 'ViewerCounselor') {
    if (!(await myCentres(user)).includes(id(student.center))) throw fail(403, 'This student is not in your centres');
    return;
  }
  await assertStudentInScope(user, student);
}

const line = (tx, verified = true) => ({
  _id: tx._id, amount: r2(tx.amount), mode: tx.mode || '', utrRef: tx.utrRef || '',
  paidAt: tx.paidAt || tx.createdAt || null, verifiedAt: tx.verifiedAt || null, verified,
});
const byPaidAt = (a, b) => new Date(a.paidAt || 0) - new Date(b.paidAt || 0);

const DOC_FILTER = { origin: { $nin: ['Inventory', 'Counselor'] }, chargeFee: { $gt: 0 } };
const DOC_FIELDS = 'student name requestType status chargeFee payments createdAt';

// what the student owes now. include: ids of payments still waiting for verification that the counselor chose
// to count as paid (on a bill); every other one waiting for verification is left out
async function statementOf(student, include = []) {
  const [payment, docs] = await Promise.all([
    Payment.findOne({ student: student._id }).lean(),
    StudentDocument.find({ student: student._id, ...DOC_FILTER }).select(DOC_FIELDS).sort('createdAt').lean(),
  ]);
  return computeStatement(payment, docs, include);
}

// the same for many students at once (Centre Billing): Map studentId -> statement
async function statementsOf(studentIds, include = []) {
  const [payments, docs] = await Promise.all([
    Payment.find({ student: { $in: studentIds } }).lean(),
    StudentDocument.find({ student: { $in: studentIds }, ...DOC_FILTER }).select(DOC_FIELDS).sort('createdAt').lean(),
  ]);
  const payBy = new Map(payments.map(p => [String(p.student), p]));
  const docsBy = new Map();
  docs.forEach(d => { const k = String(d.student); if (!docsBy.has(k)) docsBy.set(k, []); docsBy.get(k).push(d); });
  return new Map(studentIds.map(sid => [String(sid), computeStatement(payBy.get(String(sid)), docsBy.get(String(sid)) || [], include)]));
}

function computeStatement(payment, docs, include = []) {
  const inc = new Set(include.map(String));
  const chosen = x => inc.has(String(x._id));
  const fees = (payment?.transactions || []).filter(t => (t.type || 'Fee') === 'Fee')
    .sort((a, b) => new Date(a.paidAt || a.createdAt || 0) - new Date(b.paidAt || b.createdAt || 0));
  const counted = fees.filter(t => COUNTED.includes(t.verificationStatus || 'not_required'));
  const waiting = fees.filter(t => PENDING.includes(t.verificationStatus));
  const taken = waiting.filter(chosen);
  const left = waiting.filter(t => !chosen(t));
  const totalFee = r2(payment?.totalFee);
  const discount = r2(payment?.discount);
  const netFee = r2(Math.max(0, totalFee - discount));
  const paid = r2(sum(counted) + sum(taken));
  const course = {
    feeSet: netFee > 0, totalFee, discount, netFee, paid, due: r2(Math.max(0, netFee - paid)),
    payments: [...counted.map(t => line(t)), ...taken.map(t => line(t, false))].sort(byPaidAt),
    unverifiedIncluded: sum(taken),
    pending: sum(left), pendingPayments: left.map(t => line(t, false)),
  };

  const documents = docs.map(d => {
    const chargeFee = r2(d.chargeFee);
    const verified = (d.payments || []).filter(p => p.verified);
    const waitingDoc = (d.payments || []).filter(p => !p.verified);
    const takenDoc = waitingDoc.filter(chosen);
    const leftDoc = waitingDoc.filter(p => !chosen(p));
    const docPaid = r2(sum(verified) + sum(takenDoc));
    return {
      _id: d._id, name: d.name || '', requestType: d.requestType || 'Soft Copy', status: d.status || '',
      chargeFee, paid: docPaid, due: r2(Math.max(0, chargeFee - docPaid)),
      payments: [...verified.map(p => line(p)), ...takenDoc.map(p => line(p, false))].sort(byPaidAt),   // what counts as paid
      unverifiedIncluded: sum(takenDoc),
      pending: sum(leftDoc), pendingPayments: leftDoc.map(p => line(p, false)).sort(byPaidAt),
    };
  });
  const docTotal = r2(documents.reduce((s, d) => s + d.chargeFee, 0));
  const docPaid = r2(documents.reduce((s, d) => s + d.paid, 0));
  const docDue = r2(documents.reduce((s, d) => s + d.due, 0));
  return {
    course, documents, docTotal, docPaid, docDue,
    docPending: r2(documents.reduce((s, d) => s + d.pending, 0)),
    unverifiedIncluded: r2(course.unverifiedIncluded + documents.reduce((s, d) => s + d.unverifiedIncluded, 0)),
    grandTotal: r2(netFee + docTotal), grandPaid: r2(paid + docPaid), grandDue: r2(course.due + docDue),
  };
}

const studentView = s => ({
  _id: s._id, name: s.name, enrollmentNumber: s.enrollmentNumber || '', courseName: s.courseName || '', courseYear: s.courseYear || '',
  phone: s.phone || '', fatherName: s.fatherName || '', applicationStatus: s.applicationStatus || '',
  universityName: s.university?.name || s.universityName || '', counselorName: s.counselor?.name || '',
  center: s.center ? { _id: s.center._id, name: s.center.name, city: s.center.city || '' } : null,
});

// GET /student-billing/:studentId
exports.statement = asyncHandler(async (req, res) => {
  const student = await loadStudent(req.params.studentId);
  await assertCanSee(req.user, student);
  const [statement, bills, openQueries] = await Promise.all([
    statementOf(student),
    StudentBill.find({ student: student._id }).select('billNo grandDue course.due docDue unverifiedIncluded createdAt createdBy query note')
      .populate('createdBy', 'name').sort('-createdAt').limit(30).lean(),
    // the open payment query (one per student; a newer bill is attached to it). Older data may have more than one.
    PaymentQuery.find({ student: student._id, status: 'Open' }).select('message createdAt raisedBy bill requeryCount requeriedAt etaAt etaNote')
      .populate('raisedBy', 'name').populate('bill', 'billNo grandDue createdAt').sort('-createdAt').lean(),
  ]);
  const viewers = student.center ? ((await viewersByCentre([id(student.center)])).get(id(student.center)) || []) : [];
  res.json({ student: studentView(student), ...statement, bills, openQueries, viewers });
});

async function createNumbered(data) {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await StudentBill.findOne({ year }).sort('-seq').select('seq').lean();
    const seq = (last?.seq || 0) + 1;
    try {
      return await StudentBill.create({ ...data, year, seq, billNo: `BL-${year}-${String(seq).padStart(4, '0')}` });
    } catch (e) {
      if (e?.code !== 11000) throw e;   // two bills at the same moment: take the next number
    }
  }
  throw fail(409, 'Could not number the bill — try again');
}

// POST /student-billing/:studentId/bills { note?, includePending?: [payment ids] } — a bill of what is still due now.
// includePending: payments still waiting for verification that count as paid on this bill
exports.createBill = asyncHandler(async (req, res) => {
  const student = await loadStudent(req.params.studentId);
  await assertCanSee(req.user, student);
  const include = [...new Set((Array.isArray(req.body?.includePending) ? req.body.includePending : []).map(String))];
  if (include.length) {
    const now = await statementOf(student);
    const waiting = new Set([...now.course.pendingPayments, ...now.documents.flatMap(d => d.pendingPayments)].map(p => String(p._id)));
    if (include.some(x => !waiting.has(x))) throw fail(400, 'A payment you ticked is no longer waiting for verification — reload the billing');
  }
  const st = await statementOf(student, include);
  if (!(st.grandDue > 0)) throw fail(400, `Nothing is due for ${student.name} — no bill to make`);
  const s = studentView(student);
  const bill = await createNumbered({
    student: student._id, center: student.center?._id, createdBy: req.user._id,
    note: String(req.body?.note || '').trim().slice(0, 500),
    studentInfo: {
      name: s.name, enrollmentNumber: s.enrollmentNumber, courseName: s.courseName, courseYear: s.courseYear, phone: s.phone,
      fatherName: s.fatherName, universityName: s.universityName, counselorName: s.counselorName,
    },
    centerInfo: { name: student.center?.name || '', organisationName: student.center?.organisationName || '', city: student.center?.city || '', state: student.center?.state || '' },
    course: { totalFee: st.course.totalFee, discount: st.course.discount, netFee: st.course.netFee, paid: st.course.paid, due: st.course.due, payments: st.course.payments },
    documents: st.documents.map(d => ({ name: d.name, requestType: d.requestType, chargeFee: d.chargeFee, paid: d.paid, due: d.due, unverifiedIncluded: d.unverifiedIncluded })),
    unverifiedIncluded: st.unverifiedIncluded,
    docTotal: st.docTotal, docPaid: st.docPaid, docDue: st.docDue,
    grandTotal: st.grandTotal, grandPaid: st.grandPaid, grandDue: st.grandDue,
  });
  await audit('student_bill_created', 'Student', student._id, req.user, { billId: bill._id, billNo: bill.billNo, due: bill.grandDue, unverifiedIncluded: bill.unverifiedIncluded }, `Bill ${bill.billNo}: ${student.name}`);
  res.status(201).json(await StudentBill.findById(bill._id).populate('createdBy', 'name role').lean());
});

// GET /student-bills/:id
exports.getBill = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw fail(404, 'Bill not found');
  const bill = await StudentBill.findById(req.params.id).populate('createdBy', 'name role').lean();
  if (!bill) throw fail(404, 'Bill not found');
  await assertCanSee(req.user, await Student.findById(bill.student).select('center counselor').lean());
  res.json(bill);
});

exports.statementOf = statementOf;
exports.statementsOf = statementsOf;
