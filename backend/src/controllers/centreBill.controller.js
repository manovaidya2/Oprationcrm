const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const CentreBill = require('../models/CentreBill');
const Center = require('../models/Center');
const Student = require('../models/Student');
const PaymentQuery = require('../models/PaymentQuery');
const { audit } = require('../utils/helpers');
const { statementsOf } = require('./studentBill.controller');
const { myCentres, viewersByCentre } = require('./marksheetRequest.controller');

// Centre Billing: a bill to a centre for many of its students at once (like the Invoice page), made by the counselor.
// What is due is worked out the same way as a student's bill from the Admission Timeline: only verified payments (or
// ones that needed no verification) count as paid. Payments still waiting for verification are shown in the CRM, not
// counted — unless the counselor ticks one to count it as paid on that bill. The printed bill is plain: each payment
// counted as paid (when, how much) and what is due — nothing about verification.
// The bill can be sent to the centre's Viewer Counselor with a payment query (one open query per centre; a newer
// bill is attached to the same query — see paymentQuery.controller).

const isId = v => mongoose.isValidObjectId(v);
const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const MAX_STUDENTS = 2000;

// a centre this login may bill / see bills of: Admin and Accountant any; a counselor / Viewer Counselor their centres
async function loadCentre(user, centerId) {
  if (!isId(centerId)) throw fail(404, 'Centre not found');
  const center = await Center.findById(centerId).select('name organisationName city state').lean();
  if (!center) throw fail(404, 'Centre not found');
  if (['Counselor', 'ViewerCounselor'].includes(user.role) && !(await myCentres(user)).includes(String(center._id))) {
    throw fail(403, 'This centre is not one of yours');
  }
  return center;
}

// the students chosen on Centre Billing, only those of this centre
async function chosenStudents(center, ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(isId);
  if (!list.length) throw fail(400, 'Choose the students for the bill');
  if (list.length > MAX_STUDENTS) throw fail(400, `At most ${MAX_STUDENTS} students in one bill`);
  const students = await Student.find({ _id: { $in: list }, center: center._id })
    .select('name enrollmentNumber courseName courseYear').sort('name').lean();
  if (!students.length) throw fail(400, 'None of these students is in this centre');
  return students;
}

// the payments of a student still waiting for verification (not counted in the statement)
const waitingOf = st => [
  ...st.course.pendingPayments.map(p => ({ ...p, forWhat: 'Course fee', docId: null })),
  ...st.documents.flatMap(d => d.pendingPayments.map(p => ({ ...p, forWhat: d.name || 'Document', docId: d._id }))),
];

const studentRow = (s, st) => ({
  student: s._id, name: s.name, enrollmentNumber: s.enrollmentNumber || '', courseName: s.courseName || '', courseYear: s.courseYear || '',
  feeSet: st.course.feeSet, netFee: st.course.netFee, feePaid: st.course.paid, feeDue: st.course.due,
  docTotal: st.docTotal, docPaid: st.docPaid, docDue: st.docDue,
  grandTotal: st.grandTotal, grandPaid: st.grandPaid, grandDue: st.grandDue,
  unverifiedIncluded: st.unverifiedIncluded, pending: r2(st.course.pending + st.docPending),
});

// GET /centre-billing/:centerId/bills — the centre's bills, its open payment query and its Viewer Counselors
exports.list = asyncHandler(async (req, res) => {
  const center = await loadCentre(req.user, req.params.centerId);
  const [bills, openQuery, viewers] = await Promise.all([
    CentreBill.find({ center: center._id })
      .select('billNo studentCount grandDue feeDue docDue unverifiedIncluded pending createdAt createdBy note period query')
      .populate('createdBy', 'name').sort('-createdAt').limit(50).lean(),
    PaymentQuery.findOne({ center: center._id, kind: 'centre', status: 'Open' }).select('message createdAt raisedBy centreBill requeryCount requeriedAt etaAt etaNote')
      .populate('raisedBy', 'name').populate('centreBill', 'billNo grandDue studentCount createdAt').lean(),
    viewersByCentre([String(center._id)]),
  ]);
  res.json({ center, bills, openQuery, viewers: viewers.get(String(center._id)) || [] });
});

// POST /centre-billing/:centerId/preview { studentIds } — what the chosen students owe now, and their payments
// waiting for verification (to tick as paid on the bill)
exports.preview = asyncHandler(async (req, res) => {
  const center = await loadCentre(req.user, req.params.centerId);
  const students = await chosenStudents(center, req.body?.studentIds);
  const sts = await statementsOf(students.map(s => s._id));
  res.json({
    students: students.map(s => {
      const st = sts.get(String(s._id));
      return { ...studentRow(s, st), docs: st.documents.map(d => ({ _id: d._id, chargeFee: d.chargeFee, paid: d.paid })) };
    }),
    waiting: students.flatMap(s => waitingOf(sts.get(String(s._id))).map(p => ({ ...p, student: s._id, studentName: s.name }))),
  });
});

async function createNumbered(data) {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await CentreBill.findOne({ year }).sort('-seq').select('seq').lean();
    const seq = (last?.seq || 0) + 1;
    try {
      return await CentreBill.create({ ...data, year, seq, billNo: `CB-${year}-${String(seq).padStart(4, '0')}` });
    } catch (e) {
      if (e?.code !== 11000) throw e;   // two bills at the same moment: take the next number
    }
  }
  throw fail(409, 'Could not number the bill — try again');
}

// POST /centre-billing/:centerId/bills { studentIds, includePending?: [payment ids], note?, period? }
// — a bill of what the chosen students still owe now. Students with nothing due are left out.
exports.createBill = asyncHandler(async (req, res) => {
  const center = await loadCentre(req.user, req.params.centerId);
  const students = await chosenStudents(center, req.body?.studentIds);
  const ids = students.map(s => s._id);
  const include = [...new Set((Array.isArray(req.body?.includePending) ? req.body.includePending : []).map(String))];
  const plain = await statementsOf(ids);
  const waiting = students.flatMap(s => waitingOf(plain.get(String(s._id))).map(p => ({ ...p, student: s._id, studentName: s.name })));
  const waitingIds = new Set(waiting.map(p => String(p._id)));
  if (include.some(x => !waitingIds.has(x))) throw fail(400, 'A payment you ticked is no longer waiting for verification — reload and try again');
  const final = include.length ? await statementsOf(ids, include) : plain;

  const rows = students.map(s => studentRow(s, final.get(String(s._id)))).filter(r => r.grandDue > 0);
  if (!rows.length) throw fail(400, 'Nothing is due for these students — no bill to make');
  const inBill = new Set(rows.map(r => String(r.student)));
  const total = k => r2(rows.reduce((t, r) => t + (Number(r[k]) || 0), 0));
  // every payment counted as paid, for the bill (student by student, oldest first)
  const paidLines = students.filter(s => inBill.has(String(s._id))).flatMap(s => {
    const st = final.get(String(s._id));
    const at = p => ({ student: s._id, studentName: s.name, amount: p.amount, mode: p.mode, utrRef: p.utrRef, paidAt: p.paidAt, verified: p.verified !== false });
    return [
      ...st.course.payments.map(p => ({ ...at(p), forWhat: 'Course fee' })),
      ...st.documents.flatMap(d => (d.payments || []).map(p => ({ ...at(p), forWhat: d.name || 'Document' }))),
    ].sort((a, b) => new Date(a.paidAt || 0) - new Date(b.paidAt || 0));
  });
  const bill = await createNumbered({
    center: center._id, createdBy: req.user._id,
    note: String(req.body?.note || '').trim().slice(0, 500),
    period: String(req.body?.period || '').trim().slice(0, 200),
    centerInfo: { name: center.name || '', organisationName: center.organisationName || '', city: center.city || '', state: center.state || '' },
    students: rows,
    payments: paidLines,
    waiting: waiting.filter(p => inBill.has(String(p.student))).map(p => ({
      student: p.student, studentName: p.studentName, forWhat: p.forWhat, amount: p.amount, mode: p.mode, utrRef: p.utrRef, paidAt: p.paidAt,
      counted: include.includes(String(p._id)),
    })),
    studentCount: rows.length,
    netFee: total('netFee'), feePaid: total('feePaid'), feeDue: total('feeDue'),
    docTotal: total('docTotal'), docPaid: total('docPaid'), docDue: total('docDue'),
    grandTotal: total('grandTotal'), grandPaid: total('grandPaid'), grandDue: total('grandDue'),
    unverifiedIncluded: total('unverifiedIncluded'), pending: total('pending'),
  });
  await audit('centre_bill_created', 'Center', center._id, req.user,
    { billId: bill._id, billNo: bill.billNo, students: bill.studentCount, due: bill.grandDue, unverifiedIncluded: bill.unverifiedIncluded },
    `Centre bill ${bill.billNo}: ${center.name} — ${bill.studentCount} students`);
  res.status(201).json(await CentreBill.findById(bill._id).populate('createdBy', 'name role').lean());
});

// GET /centre-bills/:id
exports.getBill = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw fail(404, 'Bill not found');
  const bill = await CentreBill.findById(req.params.id).populate('createdBy', 'name role').lean();
  if (!bill) throw fail(404, 'Bill not found');
  await loadCentre(req.user, bill.center);
  res.json(bill);
});
