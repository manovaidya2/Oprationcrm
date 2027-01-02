const asyncHandler = require('express-async-handler');
const Student    = require('../models/Student');
const Payment    = require('../models/Payment');
const StudentDoc = require('../models/StudentDocument');
const User       = require('../models/User');
const Counselor  = require('../models/Counselor');
const Center     = require('../models/Center');
const University = require('../models/University');
const { audit, notify, notifyRole, notifyCounselors } = require('../utils/helpers');
const { TIMELINE_DAYS, buildTimeline, feeSummary, firstSubmittedAt, autoCancelFrom, timelineFrom, submittedSince, onTimeline, toAccountantAt, universityCancelCutoff } = require('../utils/admissionTimeline');
const { findDuplicateUtrMatches } = require('../utils/utrDuplicate');
const { markerHasCentre, markerCentreIds, notYourCentre } = require('../utils/teamGroups');
const { universityCancelDue, cancelAtUniversity, tellCancelled } = require('../utils/universityCancel');
const { restoreFullyPaidAdmission } = require('../utils/restorePaidAdmission');

const SUBMISSION_DOC_NAME = 'Upload All Documents (Single PDF)';
const MAX_SUBMISSION_PDF_BYTES = 10 * 1024 * 1024;

function validateSubmissionFiles(files = []) {
  const submissionFiles = files.filter(file => /^submissionFile_[0-9]+$/.test(file.fieldname || ''));
  for (const file of submissionFiles) {
    const isPdf = file.mimetype === 'application/pdf' || file.originalname?.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      const e = new Error('Please upload a PDF file only for student documents'); e.status = 400; throw e;
    }
    if (file.size > MAX_SUBMISSION_PDF_BYTES) {
      const e = new Error('Student documents PDF must be 10 MB or less'); e.status = 400; throw e;
    }
  }
}

function normalizeSubmissionDocs(docs = []) {
  const first = docs.find(d => d?.fileUrl) || docs[0];
  if (!first) return [];
  return [{ ...first, name: SUBMISSION_DOC_NAME }];
}

function parseJsonBodyField(value, fallback = {}) {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

function cleanString(value) {
  return String(value || '').trim();
}

function toAmount(value) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function actionDate(value) {
  const d = value ? new Date(value) : new Date();
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function buildBackfillHistory(finalStatus, user, note) {
  const now = new Date();
  const order = ['Draft', 'Submitted', 'Counselor_Approved', 'Sent_To_University', 'Enrolled'];
  const targetIndex = Math.max(order.indexOf(finalStatus), order.indexOf('Submitted'));
  return order.slice(0, targetIndex + 1).map(status => ({
    status,
    note: status === finalStatus ? (note || 'Existing admission added by Admin') : 'Backfilled by Admin',
    changedBy: user._id,
    role: user.role,
    at: now,
  }));
}

// ── Push a status history entry ──────────────────────────────
async function pushHistory(studentId, status, user, note = '') {
  await Student.findByIdAndUpdate(studentId, {
    $push: { statusHistory: {
      status, note,
      changedBy: user?._id,
      role: user?.role || '',
      at: new Date(),
    }},
  });
}

// before: only payments recorded up to then (e.g. the ones made before the admission was submitted)
async function forwardPendingFeePaymentsToAccountant(studentId, user, why = 'Fee payment forwarded with admission approval', before = null) {
  const payment = await Payment.findOne({ student: studentId });
  if (!payment?.transactions?.length) return 0;
  let changed = 0;
  payment.transactions.forEach(tx => {
    if (tx.type === 'Fee' && tx.verificationStatus === 'pending_counselor' && (!before || new Date(tx.createdAt || tx.paidAt || 0) <= before)) {
      tx.verificationStatus = 'pending_accountant';
      changed += 1;
    }
  });
  if (!changed) return 0;
  await payment.save();
  await audit('fee_payment_forwarded_with_admission', 'Payment', payment._id, user, { count: changed }, why);
  return changed;
}

async function verifyPendingFeePaymentsWithAdmission(studentId, user, note = '') {
  const payment = await Payment.findOne({ student: studentId });
  if (!payment?.transactions?.length) return 0;
  let changed = 0;
  payment.transactions.forEach(tx => {
    if (tx.type === 'Fee' && tx.verificationStatus === 'pending_accountant') {
      tx.verificationStatus = 'verified';
      tx.verificationNote = note || 'Verified with admission approval';
      tx.verifiedBy = user?._id;
      tx.verifiedAt = new Date();
      changed += 1;
    }
  });
  if (!changed) return 0;
  await payment.save();
  await audit('fee_payment_verified_with_admission', 'Payment', payment._id, user, { count: changed, note }, 'Fee payment verified with admission approval');
  return changed;
}

// ── Access helper ────────────────────────────────────────────
function wantsCenterFlow(req) {
  return req.body.actingAsCenter === true || req.body.actingAsCenter === 'true';
}

async function canUseCenterFlow(req, centerId) {
  if (req.user.role === 'Center') return String(centerId) === String(req.user.centerId);
  if (req.user.role === 'AdmissionMarker' && wantsCenterFlow(req)) {   // only in the panels of their own centres
    if (await markerHasCentre(req.user._id, centerId)) return true;
    throw notYourCentre();
  }
  if (!['Counselor', 'ViewerCounselor'].includes(req.user.role) || !wantsCenterFlow(req)) return false;
  const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
  return (counselor?.centers || []).some(id => String(id) === String(centerId));
}

// Main counselor of a centre: Center.assignedCounselor, else any active counselor linked to it.
// A centre can have several counselors; new students are always filed under the main one.
async function mainCounselorOf(centerId, excludeId) {
  const center = await Center.findById(centerId).select('assignedCounselor heldByAdmin').lean();
  if (center?.assignedCounselor) return center.assignedCounselor;
  if (center?.heldByAdmin) return null;   // with Admin: no counselor until Admin assigns one
  const filter = { centers: centerId, isActive: true };
  if (excludeId) filter._id = { $ne: excludeId };
  const linked = await Counselor.findOne(filter).select('_id').lean();
  return linked?._id || null;
}

async function centreHeldByAdmin(centerId) {
  return Boolean(await Center.exists({ _id: centerId, heldByAdmin: true }));
}

// Admission Marker works only from inside a centre's panel, and only on admissions not yet with the counselor
const ADMISSION_MARKER_EDITABLE = ['Draft', 'Changes_Requested'];
function assertAdmissionMarker(req, centerOriginated, student) {
  if (req.user.role !== 'AdmissionMarker') return;
  if (!centerOriginated) { const e = new Error('Admission Marker can work only from a centre panel'); e.status = 403; throw e; }
  if (student && !ADMISSION_MARKER_EDITABLE.includes(student.applicationStatus)) {
    const e = new Error('Admission Marker can change only Draft or Changes Requested admissions'); e.status = 403; throw e;
  }
}

async function assertStudentAccess(req, student) {
  if (!student) { const e = new Error('Student not found'); e.status = 404; throw e; }
  const role = req.user.role;
  if (role === 'Center') {
    if (String(student.center?._id || student.center) !== String(req.user.centerId)) {
      const e = new Error('Forbidden'); e.status = 403; throw e;
    }
  }
  if (role === 'ViewerCounselor') {
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const centerAllowed = (counselor?.centers || []).some(id => String(id) === String(student.center?._id || student.center));
    const counselorAllowed = String(student.counselor?._id || student.counselor || '') === String(req.user.counselorId || '');
    if (!centerAllowed && !counselorAllowed) {
      const e = new Error('Forbidden'); e.status = 403; throw e;
    }
  }
  if (role === 'AdmissionMarker' && !(await markerHasCentre(req.user._id, student.center?._id || student.center))) {
    const e = new Error('This student\'s centre is not assigned to you'); e.status = 403; throw e;
  }
  if (['Accountant'].includes(role)) {
    const allowed = ['Submitted', 'Counselor_Approved', 'Accountant_Pending', 'Accountant_Approved', 'Sent_To_University', 'University_Rejected', 'Accountant_Rejected', 'Rejected', 'Enrolled', 'Cancelled'];
    if (!allowed.includes(student.applicationStatus)) {
      const e = new Error('Forbidden'); e.status = 403; throw e;
    }
  }
  if (role === 'University') {
    if (req.user.universityId && String(student.university) !== String(req.user.universityId)) {
      const e = new Error('Forbidden — student belongs to a different university'); e.status = 403; throw e;
    }
    if (!['Sent_To_University', 'Enrolled','Cancelled'].includes(student.applicationStatus)) {
      const e = new Error('Forbidden'); e.status = 403; throw e;
    }
  }
}

// GET /api/students
// Which students each role may see (shared by the student list and the admission timeline)
async function studentScopeConditions(req) {
  const { role, centerId, counselorId, universityId } = req.user;
  const andConditions = [];
  if (role === 'Center') {
    andConditions.push({ center: centerId });
  } else if (['Counselor', 'ViewerCounselor'].includes(role)) {
    const counselorDoc = await Counselor.findById(counselorId).lean();
    const linkedCenterIds = counselorDoc?.centers || [];
    if (linkedCenterIds.length > 0) {
      andConditions.push({ $or: [{ counselor: counselorId }, { center: { $in: linkedCenterIds } }] });
    } else {
      andConditions.push({ counselor: counselorId });
    }
  } else if (role === 'AdmissionMarker') {
    andConditions.push({ center: { $in: await markerCentreIds(req.user._id) } });   // their own centres only
  } else if (role === 'Accountant') {
    andConditions.push({ applicationStatus: { $in: ['Submitted','Counselor_Approved','Accountant_Pending','Accountant_Approved','Sent_To_University','University_Rejected','Accountant_Rejected','Rejected','Enrolled','Cancelled'] } });
  } else if (role === 'University') {
    if (universityId) {
      andConditions.push({ university: universityId });
    }
    andConditions.push({ applicationStatus: { $in: ['Sent_To_University','Enrolled','Cancelled'] } });
  }
  return andConditions;
}

// a student read as a plain object: the lists it always has (an old record may have none saved)
const listShape = s => { if (!s.statusHistory) s.statusHistory = []; if (!s.submissionDocs) s.submissionDocs = []; return s; };

exports.studentScopeConditions = studentScopeConditions;

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  const andConditions = await studentScopeConditions(req);

  if (req.query.status)       andConditions.push({ applicationStatus: req.query.status });
  // queue=counselor: the students a counselor has work on — everyone not yet enrolled, and enrolled students with a
  // fee payment waiting for the counselor. (The enrolled rest, most of the list, is asked for separately, slim.)
  if (req.query.queue === 'counselor') {
    const waiting = await Payment.find({ 'transactions.verificationStatus': 'pending_counselor' }).distinct('student');
    andConditions.push({ $or: [{ applicationStatus: { $ne: 'Enrolled' } }, { _id: { $in: waiting } }] });
  }
  // updatedSince: only what changed from then on (a page that already has the list asks for the changes)
  if (req.query.updatedSince) {
    const since = new Date(req.query.updatedSince);
    if (Number.isNaN(since.getTime())) { const e = new Error('Invalid updatedSince'); e.status = 400; throw e; }
    andConditions.push({ updatedAt: { $gte: since } });
  }
  if (req.query.centerId)     andConditions.push({ center: req.query.centerId });
  if (req.query.counselorId)  andConditions.push({ counselor: req.query.counselorId });
  if (req.query.universityId) andConditions.push({ university: req.query.universityId });

  // Admission submitted date = first 'Submitted' entry in statusHistory (same rule as the account ledger)
  const submittedFrom = req.query.submittedFrom ? new Date(req.query.submittedFrom) : null;
  const submittedTo   = req.query.submittedTo   ? new Date(req.query.submittedTo)   : null;
  if (submittedFrom || submittedTo) {
    if ([submittedFrom, submittedTo].some(d => d && Number.isNaN(d.getTime()))) {
      const e = new Error('Invalid submitted date'); e.status = 400; throw e;
    }
    const range = [{ $ne: ['$$at', null] }];
    if (submittedFrom) range.push({ $gte: ['$$at', submittedFrom] });
    if (submittedTo)   range.push({ $lte: ['$$at', submittedTo] });
    // Earliest 'Submitted' date, or null when the student was never submitted
    const firstSubmittedAtExpr = { $reduce: {
      input: { $ifNull: ['$statusHistory', []] },
      initialValue: null,
      in: { $cond: [
        { $and: [
          { $eq: ['$$this.status', 'Submitted'] },
          { $or: [{ $eq: ['$$value', null] }, { $lt: ['$$this.at', '$$value'] }] },
        ] },
        '$$this.at',
        '$$value',
      ] },
    } };
    andConditions.push({ $expr: { $let: { vars: { at: firstSubmittedAtExpr }, in: { $and: range } } } });
  }

  if (req.query.search) {
    const q = req.query.search;
    const matchingCenters = await Center.find({ name: { $regex: q, $options: 'i' } }).select('_id').lean();
    const centerIds = matchingCenters.map(c => c._id);
    const matchingUniversities = await University.find({
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { shortName: { $regex: q, $options: 'i' } },
      ],
    }).select('_id').lean();
    const universityIds = matchingUniversities.map(u => u._id);
    const searchOr = [
      { name:             { $regex: q, $options: 'i' } },
      { phone:            { $regex: q, $options: 'i' } },
      { email:            { $regex: q, $options: 'i' } },
      { enrollmentNumber: { $regex: q, $options: 'i' } },
      { fatherName:       { $regex: q, $options: 'i' } },
      { courseName:       { $regex: q, $options: 'i' } },
      { universityName:   { $regex: q, $options: 'i' } },
    ];
    if (centerIds.length > 0) searchOr.push({ center: { $in: centerIds } });
    if (universityIds.length > 0) searchOr.push({ university: { $in: universityIds } });
    andConditions.push({ $or: searchOr });
  }

  if (andConditions.length === 1) Object.assign(filter, andConditions[0]);
  else if (andConditions.length > 1) filter.$and = andConditions;

  // Opt-in pagination — existing callers without page/limit keep getting the full array (zero behavior change)
  if (req.query.page) {
    const page  = Math.max(1, parseInt(req.query.page, 10)  || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const skip  = (page - 1) * limit;
    const [total, students] = await Promise.all([
      Student.countDocuments(filter),
      Student.find(filter)
        .populate('center', 'name city')
        .populate('counselor', 'name avatarColor')
        .populate('university', 'name shortName avatarColor')
        .populate('createdBy', 'name role')
        .populate('lastUpdatedBy', 'name role')
        .populate('statusHistory.changedBy', 'name role')
        .sort('-createdAt')
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);
    return res.json({ students: students.map(listShape), total, page, pages: Math.ceil(total / limit) || 1 });
  }

  // slim=1: just what a list row shows (name, centre, course, status, enrollment number) — a tenth of the full record
  if (req.query.slim === '1') {
    const rows = await Student.find(filter)
      .select('name phone enrollmentNumber courseName courseYear applicationStatus center createdAt updatedAt')
      .populate('center', 'name city')
      .sort('-createdAt')
      .lean();
    return res.json(rows.map(listShape));
  }

  const students = await Student.find(filter)
    .populate('center', 'name city')
    .populate('counselor', 'name avatarColor')
    .populate('university', 'name shortName avatarColor')
    .populate('createdBy', 'name role')
    .populate('lastUpdatedBy', 'name role')
    .populate('statusHistory.changedBy', 'name role')
    .sort('-createdAt')
    .lean();
  res.json(students.map(listShape));
});

// ── Admission payment timeline ───────────────────────────────
// Rules live in utils/admissionTimeline.js (shared with the hourly auto-cancel job in jobs/autoCancelAdmissions.js).

// GET /api/admission-timeline?centerId=
// rows: admissions not fully paid, with their stage; cancelled: admissions auto-cancelled for late payment
exports.admissionTimeline = asyncHandler(async (req, res) => {
  // Accountant follows every centre here (their usual student scope only covers later stages)
  const scope = req.user.role === 'Accountant' ? [] : await studentScopeConditions(req);
  if (req.query.centerId) scope.push({ center: req.query.centerId });
  const rows = await buildTimeline(scope);

  const from = timelineFrom();
  const cancelledStudents = (await Student.find({ $and: [...scope, { applicationStatus: 'Cancelled', autoCancelled: true }, submittedSince(from)] })
    .select('name phone courseName courseYear center counselor cancelledAt statusBeforeCancel rejectionReason restoreCount amountSettled settlementRequested statusHistory universityCancelled universityCancelledAt universityCancelledBy universityCancelNote')
    .populate('center', 'name city')
    .populate('counselor', 'name')
    .populate('universityCancelledBy', 'name role')
    .sort({ universityCancelled: 1, cancelledAt: -1 })   // still to be cancelled at the university first
    .lean()).filter(s => onTimeline(s, from));
  const payments = await Payment.find({ student: { $in: cancelledStudents.map(s => s._id) } })
    .select('student netFee paidAmount transactions.amount transactions.type transactions.documentRef transactions.verificationStatus')
    .lean();
  const paymentOf = new Map(payments.map(p => [String(p.student), p]));
  const cancelled = cancelledStudents.map(s => ({
    _id: s._id,
    name: s.name,
    phone: s.phone || '',
    courseName: s.courseName || '',
    courseYear: s.courseYear || '',
    center: s.center || null,
    counselor: s.counselor || null,
    submittedAt: firstSubmittedAt(s),
    cancelledAt: s.cancelledAt,
    statusBeforeCancel: s.statusBeforeCancel || '',
    reason: s.rejectionReason || '',
    restoreCount: s.restoreCount || 0,
    universityCancelled: !!s.universityCancelled,
    universityCancelledAt: s.universityCancelledAt || null,
    universityCancelledBy: s.universityCancelledBy || null,
    universityCancelNote: s.universityCancelNote || '',
    // it waits TIMELINE_DAYS.universityWait days (restore still possible), then the Accountant cancels it at the university
    toAccountantAt: toAccountantAt(s.cancelledAt),
    withAccountant: !s.universityCancelled && !!s.cancelledAt && s.cancelledAt < universityCancelCutoff(),
    amountSettled: !!s.amountSettled,
    settlementRequested: !!s.settlementRequested,
    ...feeSummary(paymentOf.get(String(s._id))),
  }));

  res.json({ rows, cancelled, days: TIMELINE_DAYS, autoCancelFrom: autoCancelFrom(), timelineFrom: from });
});

// GET /api/admission-timeline/history?centerId=
// Who cancelled / restored admissions and when: every Cancelled (auto by System, or by Admin), Restored,
// cancelled-at-university and undo entry from the students' history, newest first.
const CANCEL_HISTORY_EVENTS = ['Cancelled', 'Restored', 'Auto_Cancel_Reverted', 'University_Cancel_Confirmed', 'University_Cancel_Undone'];
const CANCEL_HISTORY_LIMIT = 500;
exports.admissionHistory = asyncHandler(async (req, res) => {
  const scope = req.user.role === 'Accountant' ? [] : await studentScopeConditions(req);
  if (req.query.centerId) scope.push({ center: req.query.centerId });
  const from = timelineFrom();
  const students = (await Student.find({ $and: [...scope, { 'statusHistory.status': { $in: CANCEL_HISTORY_EVENTS } }, submittedSince(from)] })
    .select('name courseName courseYear center applicationStatus statusHistory')
    .populate('center', 'name')
    .populate('statusHistory.changedBy', 'name role')
    .lean()).filter(s => onTimeline(s, from));

  const events = [];
  for (const s of students) {
    for (const h of s.statusHistory || []) {
      if (!CANCEL_HISTORY_EVENTS.includes(h.status)) continue;
      events.push({
        at: h.at,
        type: h.status,
        auto: h.status === 'Cancelled' && h.role === 'System',
        by: h.changedBy ? { name: h.changedBy.name, role: h.changedBy.role } : { name: h.role === 'System' ? 'System' : '—', role: h.role || '' },
        note: h.note || '',
        student: { _id: s._id, name: s.name, courseName: s.courseName || '', courseYear: s.courseYear || '', status: s.applicationStatus },
        center: s.center || null,
      });
    }
  }
  events.sort((a, b) => new Date(b.at) - new Date(a.at));
  res.json({ events: events.slice(0, CANCEL_HISTORY_LIMIT), total: events.length, limit: CANCEL_HISTORY_LIMIT });
});

// POST /api/students/:id/restore — bring back an admission that was auto-cancelled for late payment,
// recording the payment that came in. It returns to its earlier status and gets
// TIMELINE_DAYS.restoreGrace days to complete the course fee, or it is cancelled again.
// When its course fee is already fully paid (verified), it is restored without a new payment.
exports.restoreAdmission = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id).populate('center', 'name');
  if (!s) { const e = new Error('Student not found'); e.status = 404; throw e; }
  if (s.applicationStatus !== 'Cancelled' || !s.autoCancelled) {
    const e = new Error('Only an admission cancelled automatically for late payment can be restored'); e.status = 400; throw e;
  }
  if (s.amountSettled) { const e = new Error('The amount for this admission is already settled; it cannot be restored'); e.status = 400; throw e; }
  if (s.universityCancelled) { const e = new Error('This admission is cancelled at the university too; it cannot be restored'); e.status = 400; throw e; }
  if (req.user.role === 'Counselor') {
    const me = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const mine = String(s.counselor || '') === String(req.user.counselorId || '')
      || (me?.centers || []).some(id => String(id) === String(s.center?._id || s.center));
    if (!mine) { const e = new Error('You can restore admissions only for your centres'); e.status = 403; throw e; }
  }

  const payment = await Payment.findOne({ student: s._id });
  if (payment && payment.netFee > 0 && payment.paidAmount >= payment.netFee) {
    // nothing left to pay: no payment is recorded, whatever the form sent
    const back = await restoreFullyPaidAdmission(s._id, req.user);
    if (!back) { const e = new Error('This admission could not be restored. Reload the page and try again'); e.status = 409; throw e; }
    return res.json({ ok: true, status: back.status, fullyPaid: true, awaitingVerification: false, graceDays: 0, withoutPayment: true });
  }

  const amount = Number(req.body.amount);
  const utrRef = String(req.body.utrRef || '').trim();
  if (!(amount > 0)) { const e = new Error('Payment amount is required'); e.status = 400; throw e; }
  if (!utrRef) { const e = new Error('UTR / reference number is required'); e.status = 400; throw e; }
  const paidAt = req.body.paidAt ? new Date(req.body.paidAt) : new Date();
  if (Number.isNaN(paidAt.getTime())) { const e = new Error('Valid payment date is required'); e.status = 400; throw e; }
  if (!payment || !(payment.netFee > 0)) { const e = new Error('Set the course fee for this student before restoring'); e.status = 400; throw e; }
  // The same UTR may already be on this student's own fee payment, still waiting for verification or rejected (the
  // centre paid it before the cancel). That is the same money: its payment is updated with what was entered here and
  // goes on to the accountant, instead of being refused as a duplicate.
  // The UTR on any other payment (another student paid in the same transfer, a document payment) does not stop a
  // counselor, as in the centre's own payment form: the payment goes to the accountant, who sees "UTR matched" on it
  // and decides. Admin's / accountant's payment is verified at once, so they are asked to confirm first.
  const sameUtr = await findDuplicateUtrMatches(utrRef);
  const ownTxs = sameUtr
    .filter(m => m.paymentId && String(m.paymentId) === String(payment._id))
    .map(m => payment.transactions.id(m.transactionId))
    .filter(tx => tx && (tx.type || 'Fee') === 'Fee' && !tx.documentRef);
  const otherMatches = sameUtr.filter(m => !ownTxs.some(tx => String(tx._id) === String(m.transactionId)));
  const OPEN = ['pending_accountant', 'pending_counselor', 'rejected'];
  if (ownTxs.some(tx => !OPEN.includes(tx.verificationStatus))) {
    const e = new Error('The payment with this UTR is already counted for this student. Enter the UTR of the new payment'); e.status = 409; throw e;
  }
  const ownTx = OPEN.map(status => ownTxs.find(tx => tx.verificationStatus === status)).find(Boolean) || null;

  // Admin's or accountant's payment is verified at once (the accountant is the verifier). A counselor's payment has
  // passed the counselor step (they entered it), so it goes to the accountant and counts only once verified.
  const verifiedAtOnce = ['Admin', 'Accountant'].includes(req.user.role);
  if (verifiedAtOnce && otherMatches.length && !(req.body.confirmDuplicate === true || req.body.confirmDuplicate === 'true')) {
    const where = otherMatches.slice(0, 3).map(m => `${m.studentName} ₹${m.amount} (${m.source}, ${String(m.status || '').replace(/_/g, ' ') || 'no status'})`).join('; ');
    const e = new Error(`This UTR is already on ${otherMatches.length} other payment${otherMatches.length === 1 ? '' : 's'}: ${where}${otherMatches.length > 3 ? ' and more' : ''}`);
    e.status = 409; e.details = { needsConfirm: true, duplicateMatches: otherMatches }; throw e;
  }
  const typedNote = String(req.body.note || '').trim();
  const status = {
    verificationStatus: verifiedAtOnce ? 'verified' : 'pending_accountant',
    ...(verifiedAtOnce
      ? { verifiedBy: req.user._id, verifiedAt: new Date() }
      : { counselorReviewedBy: req.user._id, counselorReviewedAt: new Date() }),
  };
  if (ownTx) {
    ownTx.set({
      amount,
      mode: req.body.mode === 'Bank Transfer' ? 'Bank Transfer' : 'UPI',
      utrRef,
      paidAt,
      note: ['Payment received after auto-cancel', typedNote || ownTx.note].filter(Boolean).join(' - ').replace(/^(Payment received after auto-cancel - )+/, 'Payment received after auto-cancel - '),
      lastUpdatedBy: req.user._id,
      lastUpdatedAt: new Date(),
      verificationNote: '',          // an old rejection reason does not stay on the payment sent again
      ...(verifiedAtOnce ? {} : { verifiedBy: undefined, verifiedAt: undefined }),
      ...status,
    });
    ['upiId', 'bankName', 'accountHolder', 'accountNumber', 'ifscCode', 'paidToAccountLabel'].forEach(f => { if (req.body[f]) ownTx[f] = req.body[f]; });
    if (req.body.paidToAccount) ownTx.paidToAccount = req.body.paidToAccount;
    if (req.file) ownTx.paymentScreenshot = `/uploads/${req.file.filename}`;
  } else {
    payment.transactions.push({
      amount,
      mode: req.body.mode === 'Bank Transfer' ? 'Bank Transfer' : 'UPI',
      utrRef,
      upiId: req.body.upiId || '',
      bankName: req.body.bankName || '',
      accountHolder: req.body.accountHolder || '',
      accountNumber: req.body.accountNumber || '',
      ifscCode: req.body.ifscCode || '',
      paidAt,
      note: ['Payment received after auto-cancel', typedNote].filter(Boolean).join(' - '),
      paymentScreenshot: req.file ? `/uploads/${req.file.filename}` : '',
      paidToAccount: req.body.paidToAccount || undefined,
      paidToAccountLabel: req.body.paidToAccountLabel || '',
      recordedBy: req.user._id,
      type: 'Fee',
      ...status,
    });
  }
  payment.$locals.skipAutoRestore = true;   // this request restores it itself, with its own history line
  await payment.save();

  const backTo = s.statusBeforeCancel || 'Submitted';
  const now = new Date();
  await Student.updateOne({ _id: s._id, applicationStatus: 'Cancelled' }, {
    $set: {
      applicationStatus: backTo, autoCancelled: false, restoredAt: now, restoredBy: req.user._id,
      rejectionReason: s.reasonBeforeCancel || '', settlementRequested: false, settlementForwardedToAccountant: false,
    },
    $inc: { restoreCount: 1 },
    $unset: { cancelledAt: 1, statusBeforeCancel: 1, reasonBeforeCancel: 1 },
  });
  const fullyPaid = payment.paidAmount >= payment.netFee;
  const awaitingVerification = !verifiedAtOnce;
  const grace = TIMELINE_DAYS.restoreGrace;
  const verifyNote = (awaitingVerification ? ' — sent to the accountant for verification' : '')
    + (otherMatches.length ? ` — this UTR is also on ${otherMatches.length} other payment${otherMatches.length === 1 ? '' : 's'}` : '');
  await pushHistory(s._id, 'Restored', req.user,
    `Restored with ${ownTx ? 'the payment already entered, now updated:' : 'a payment of'} ₹${amount} (UTR ${utrRef})${verifyNote}${fullyPaid ? ' — course fee fully paid' : `; ${grace} days to complete the course fee`}`);
  await audit('admission_restored', 'Student', s._id, req.user, { amount, utrRef, backTo, fullyPaid, awaitingVerification, updatedPayment: !!ownTx }, `${s.name} restored after late payment`);

  if (awaitingVerification) {
    await notifyRole('Accountant', {
      message: `Fee payment of ₹${amount} for ${s.name} (restored admission) forwarded by counselor ${req.user.name}. Please verify.`,
      type: 'payment_verified', role: 'Accountant', studentId: s._id,
    });
  }
  const message = `${s.name}'s admission was restored by ${req.user.name} after a payment of ₹${amount}.`
    + (awaitingVerification ? ' The payment is with the accountant for verification.' : '')
    + (fullyPaid ? '' : ` ${grace} days left to complete the course fee.`);
  const centreUsers = await User.find({ role: 'Center', centerId: s.center?._id || s.center, isActive: true }).select('_id').lean();
  if (centreUsers.length) await notify(centreUsers.map(u => u._id), { message, type: 'general', role: 'Center', studentId: s._id });
  await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, { message, type: 'general', studentId: s._id });

  res.json({ ok: true, status: backTo, fullyPaid, awaitingVerification, graceDays: fullyPaid ? 0 : grace, updatedPayment: !!ownTx, utrMatches: otherMatches.length });
});

// ── Cancel at the university (Accountant → "Cancel These Admissions") — rules in utils/universityCancel.js ──
// GET /api/admission-university-cancel?status=pending|done[&countOnly=1] — Accountant / Admin
exports.universityCancelList = asyncHandler(async (req, res) => {
  const status = req.query.status === 'done' ? 'done' : 'pending';
  const now = new Date();
  const due = await universityCancelDue(now);
  const counts = { pending: due.pending, waiting: due.waiting, done: due.done };
  if (req.query.countOnly) return res.json({ counts, waitDays: TIMELINE_DAYS.universityWait });   // the tab's badge

  const ids = status === 'done' ? due.doneIds : [...due.cancelled.map(c => c._id), ...due.active.map(r => r._id)];
  const students = await Student.find({ _id: { $in: ids } })
    .select('name phone enrollmentNumber courseName courseYear center counselor university universityName applicationStatus cancelledAt statusBeforeCancel rejectionReason statusHistory universityCancelledAt universityCancelledBy universityCancelNote')
    .populate('center', 'name city')
    .populate('counselor', 'name')
    .populate('university', 'name shortName')
    .populate('universityCancelledBy', 'name role')
    .sort(status === 'done' ? { universityCancelledAt: -1 } : { _id: 1 })
    .limit(status === 'done' ? 300 : 5000)
    .lean();
  const payments = await Payment.find({ student: { $in: students.map(x => x._id) } })
    .select('student netFee paidAmount transactions.amount transactions.type transactions.documentRef transactions.verificationStatus').lean();
  const paymentOf = new Map(payments.map(p => [String(p.student), p]));
  const activeOf = new Map(due.active.map(r => [String(r._id), r]));
  const DAY = 86400000;
  const rows = students.map(x => {
    const active = x.applicationStatus !== 'Cancelled' ? activeOf.get(String(x._id)) : null;
    return {
      _id: x._id, name: x.name, phone: x.phone || '', enrollmentNumber: x.enrollmentNumber || '',
      university: x.university?.name || x.universityName || '', courseName: x.courseName || '', courseYear: x.courseYear || '',
      center: x.center || null, counselor: x.counselor || null, submittedAt: firstSubmittedAt(x),
      // 'cancelled': cancelled here already · 'active': an older admission still active here — marking cancels it here too
      kind: active ? 'active' : 'cancelled',
      applicationStatus: x.applicationStatus, dayOfTimeline: active ? active.days : null,
      cancelledAt: active ? null : x.cancelledAt,
      toAccountantAt: active ? active.toAccountantAt : toAccountantAt(x.cancelledAt),
      daysSinceCancel: !active && x.cancelledAt ? Math.floor((now - new Date(x.cancelledAt)) / DAY) : null,
      statusBeforeCancel: x.statusBeforeCancel || '', reason: x.rejectionReason || '',
      universityCancelledAt: x.universityCancelledAt || null, universityCancelledBy: x.universityCancelledBy || null,
      universityCancelNote: x.universityCancelNote || '',
      ...feeSummary(paymentOf.get(String(x._id))),
    };
  });
  if (status === 'pending') rows.sort((a, b) => new Date(a.toAccountantAt) - new Date(b.toAccountantAt) || a.name.localeCompare(b.name));
  res.json({ status, rows, counts, waitDays: TIMELINE_DAYS.universityWait });
});

// POST /api/admission-university-cancel  { ids, note } — Accountant / Admin mark them cancelled at the university
exports.markUniversityCancelled = asyncHandler(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(String))].filter(id => /^[a-f\d]{24}$/i.test(id));
  if (!ids.length) { const e = new Error('Choose the admissions'); e.status = 400; throw e; }
  if (ids.length > 500) { const e = new Error('At most 500 at a time'); e.status = 400; throw e; }
  const note = String(req.body.note || '').trim().slice(0, 300);
  const now = new Date();
  const done = []; const failed = []; const cancelledHere = [];
  for (const id of ids) {
    const error = await cancelAtUniversity(id, req.user, note, now, row => cancelledHere.push(row));
    if (error) failed.push({ id, name: (/^[a-f\d]{24}$/i.test(id) ? (await Student.findById(id).select('name').lean())?.name : '') || '', error });
    else done.push(id);
  }
  if (cancelledHere.length) await tellCancelled(cancelledHere, req.user);
  res.status(done.length ? 200 : 400).json({ done, cancelledHere: cancelledHere.length, failed, ...(done.length ? {} : { error: failed.map(f => `${f.name || 'Admission'}: ${f.error}`).join('; ') }) });
});

// POST /api/students/:id/university-cancelled  { note } — one admission (same rules as the tab)
exports.confirmUniversityCancel = asyncHandler(async (req, res) => {
  const now = new Date();
  const cancelledHere = [];
  const error = await cancelAtUniversity(req.params.id, req.user, String(req.body.note || '').trim().slice(0, 300), now, row => cancelledHere.push(row));
  if (error) { const e = new Error(error); e.status = error === 'Student not found' ? 404 : 400; throw e; }
  if (cancelledHere.length) await tellCancelled(cancelledHere, req.user);
  res.json({ ok: true, universityCancelledAt: now });
});

// POST /api/students/:id/university-cancelled/undo  { reason }
// The university started the admission again: remove the mark so the admission can be restored with its payment.
// It stays cancelled in the CRM until a counselor / admin restores it.
exports.undoUniversityCancel = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id).select('name center counselor universityCancelled universityCancelNote');
  if (!s) { const e = new Error('Student not found'); e.status = 404; throw e; }
  if (!s.universityCancelled) { const e = new Error('This admission is not marked as cancelled at the university'); e.status = 400; throw e; }
  if (req.user.role === 'Counselor') {
    const me = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const mine = String(s.counselor || '') === String(req.user.counselorId || '')
      || (me?.centers || []).some(id => String(id) === String(s.center));
    if (!mine) { const e = new Error('You can change this only for your centres'); e.status = 403; throw e; }
  }
  const reason = String(req.body.reason || '').trim();
  if (reason.length < 3) { const e = new Error('Please write why the university cancellation is being undone'); e.status = 400; throw e; }

  const result = await Student.updateOne({ _id: s._id, universityCancelled: true }, {
    $set: { universityCancelled: false },
    $unset: { universityCancelledAt: 1, universityCancelledBy: 1, universityCancelNote: 1 },
  });
  if (!result.modifiedCount) { const e = new Error('This admission is not marked as cancelled at the university'); e.status = 400; throw e; }
  await pushHistory(s._id, 'University_Cancel_Undone', req.user,
    `University cancellation undone — ${reason}${s.universityCancelNote ? ` (earlier note: ${s.universityCancelNote})` : ''}`);
  await audit('university_cancel_undone', 'Student', s._id, req.user, { reason, earlierNote: s.universityCancelNote || '' }, `${s.name}: university cancellation undone`);
  res.json({ ok: true });
});

// GET /api/students/:id
exports.get = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id)
    .populate('center', 'name city state')
    .populate('counselor', 'name avatarColor email')
    .populate('university', 'name shortName')
    .populate('createdBy', 'name role')
    .populate('lastUpdatedBy', 'name role')
    .populate('statusHistory.changedBy', 'name role');
  await assertStudentAccess(req, s);
  res.json(s);
});

// POST /api/students
exports.create = asyncHandler(async (req, res) => {
  const body = { ...req.body };
  const { role, centerId } = req.user;

  if (role === 'Center') {
    body.center = centerId;
    if (!body.counselor) {
      const main = await mainCounselorOf(centerId);
      if (main) {
        body.counselor = main;
      } else if (!(await centreHeldByAdmin(centerId))) {   // a centre with Admin keeps its students unassigned
        const any = await Counselor.findOne({ isActive: true }).lean();
        if (any) body.counselor = any._id;
        else { const e = new Error('No counselor assigned to this center. Contact admin.'); e.status = 400; throw e; }
      }
    }
    body.applicationStatus = 'Draft';
  } else if (role === 'Counselor') {
    if (!body.center) { const e = new Error('Center required'); e.status = 400; throw e; }
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const allowed = (counselor?.centers || []).some(id => String(id) === String(body.center));
    if (!allowed) { const e = new Error('You can add students only for your assigned centers'); e.status = 403; throw e; }
    body.counselor = (await mainCounselorOf(body.center)) || req.user.counselorId;
    body.applicationStatus = 'Draft';
  } else if (role === 'ViewerCounselor') {
    if (!wantsCenterFlow(req)) { const e = new Error('Viewer counselors can add students only from center view'); e.status = 403; throw e; }
    if (!body.center) { const e = new Error('Center required'); e.status = 400; throw e; }
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const allowed = (counselor?.centers || []).some(id => String(id) === String(body.center));
    if (!allowed) { const e = new Error('You can add students only for your assigned centers'); e.status = 403; throw e; }
    body.counselor = (await mainCounselorOf(body.center, req.user.counselorId)) || req.user.counselorId;
    body.applicationStatus = 'Draft';
  } else if (role === 'AdmissionMarker') {
    if (role === 'AdmissionMarker') {
      assertAdmissionMarker(req, wantsCenterFlow(req));
      if (body.center && !(await Center.exists({ _id: body.center }))) { const e = new Error('Center not found'); e.status = 404; throw e; }
      if (body.center && !(await markerHasCentre(req.user._id, body.center))) throw notYourCentre();
      delete body.counselor;   // always filed under the centre's main counselor
    }
    if (!body.center) { const e = new Error('Center required'); e.status = 400; throw e; }
    if (!body.counselor) {
      const main = await mainCounselorOf(body.center);
      if (main) body.counselor = main;
      else if (!(await centreHeldByAdmin(body.center))) {
        const any = await Counselor.findOne({ isActive: true }).lean();
        if (any) body.counselor = any._id;
        else { const e = new Error('No counselor assigned to this center. Contact admin.'); e.status = 400; throw e; }
      }
    }
    body.applicationStatus = 'Draft';
  }

  if (body.universityId) {
    const uni = await University.findById(body.universityId);
    if (!uni) { const e = new Error('University not found'); e.status = 404; throw e; }
    if (uni.isActive === false) { const e = new Error('This university is inactive and cannot be selected'); e.status = 400; throw e; }
    body.university    = uni._id;
    body.universityName = uni.name;
    delete body.universityId;
  }
  delete body.university_text;

  body.createdBy = req.user._id;
  if (!body.gender) delete body.gender;
  if (!body.dob)    delete body.dob;

  const student = await Student.create(body);
  await Payment.create({ student: student._id, center: student.center });
  await audit('student_created', 'Student', student._id, req.user, {}, `Student ${student.name} created`);

  const populated = await Student.findById(student._id)
    .populate('center', 'name')
    .populate('counselor', 'name')
    .populate('university', 'name shortName')
    .populate('createdBy', 'name role')
    .populate('lastUpdatedBy', 'name role')
    .populate('statusHistory.changedBy', 'name role');
  res.status(201).json(populated);
});

// POST /api/students/existing-admission - Admin backfills an already-admitted student
exports.createExistingAdmission = asyncHandler(async (req, res) => {
  const data = parseJsonBodyField(req.body.details, req.body);
  const studentData = data.student || {};
  const feeData = data.fee || {};
  const txData = data.transaction || {};
  const docsData = Array.isArray(data.documents) ? data.documents : [];

  const name = cleanString(studentData.name);
  const centerId = cleanString(studentData.center);
  if (!name || !centerId) {
    const e = new Error('Student name and center are required'); e.status = 400; throw e;
  }

  const center = await Center.findById(centerId).populate('assignedCounselor', 'name');
  if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }

  let counselorId = cleanString(studentData.counselor) || cleanString(center.assignedCounselor?._id || center.assignedCounselor);
  if (!counselorId) {
    const linked = await Counselor.findOne({ centers: center._id, isActive: true }).select('_id').lean();
    counselorId = cleanString(linked?._id);
  }
  if (!counselorId) {
    const e = new Error('Counselor is required. Assign a counselor to this center first.'); e.status = 400; throw e;
  }
  const counselor = await Counselor.findById(counselorId);
  if (!counselor) { const e = new Error('Counselor not found'); e.status = 404; throw e; }

  let universityId = cleanString(studentData.university || studentData.universityId);
  let university = null;
  if (universityId) {
    university = await University.findById(universityId);
    if (!university) { const e = new Error('University not found'); e.status = 404; throw e; }
    if (university.isActive === false) { const e = new Error('This university is inactive and cannot be selected'); e.status = 400; throw e; }
  }

  const allowedFinalStatuses = ['Submitted', 'Counselor_Approved', 'Sent_To_University', 'Enrolled'];
  const finalStatus = allowedFinalStatuses.includes(studentData.applicationStatus)
    ? studentData.applicationStatus
    : (cleanString(studentData.enrollmentNumber) ? 'Enrolled' : 'Sent_To_University');
  const enrollmentNumber = cleanString(studentData.enrollmentNumber);
  if (finalStatus === 'Enrolled' && !enrollmentNumber) {
    const e = new Error('Enrollment number is required when final status is Enrolled'); e.status = 400; throw e;
  }

  const student = await Student.create({
    name,
    fatherName: cleanString(studentData.fatherName),
    motherName: cleanString(studentData.motherName),
    dob: studentData.dob ? actionDate(studentData.dob) : undefined,
    gender: ['Male', 'Female', 'Other'].includes(studentData.gender) ? studentData.gender : undefined,
    phone: cleanString(studentData.phone),
    email: cleanString(studentData.email),
    address: cleanString(studentData.address),
    aadharNumber: cleanString(studentData.aadharNumber),
    enrollmentNumber,
    enrollmentNumberChecked: Boolean(studentData.enrollmentNumberChecked),
    enrollmentNumberCheckedAt: studentData.enrollmentNumberChecked ? new Date() : undefined,
    enrollmentNumberCheckedBy: studentData.enrollmentNumberChecked ? req.user._id : undefined,
    coreLocked: Boolean(enrollmentNumber),
    courseName: cleanString(studentData.courseName),
    courseYear: cleanString(studentData.courseYear),
    university: university?._id,
    universityName: university?.name || cleanString(studentData.universityName),
    tenth_percent: cleanString(studentData.tenth_percent),
    tenth_year: cleanString(studentData.tenth_year),
    tenth_board: cleanString(studentData.tenth_board),
    twelfth_percent: cleanString(studentData.twelfth_percent),
    twelfth_year: cleanString(studentData.twelfth_year),
    twelfth_board: cleanString(studentData.twelfth_board),
    age: cleanString(studentData.age),
    center: center._id,
    counselor: counselor._id,
    applicationStatus: finalStatus,
    createdBy: req.user._id,
    lastUpdatedBy: req.user._id,
    lastUpdatedAt: new Date(),
    statusHistory: buildBackfillHistory(finalStatus, req.user, cleanString(studentData.note)),
  });

    const totalFee = toAmount(feeData.totalFee);
    const discount = toAmount(feeData.discount);
    const paidAmount = toAmount(txData.amount);
    const paymentPayload = {
      student: student._id,
      center: center._id,
      totalFee,
      discount,
      notes: cleanString(feeData.notes),
      lastUpdatedBy: req.user._id,
      lastUpdatedAt: new Date(),
      transactions: [],
    };
    if (paidAmount > 0) {
      const mode = txData.mode === 'Bank Transfer' ? 'Bank Transfer' : 'UPI';
      paymentPayload.transactions.push({
        amount: paidAmount,
        mode,
        upiId: cleanString(txData.upiId),
        utrRef: cleanString(txData.utrRef),
        bankName: cleanString(txData.bankName),
        accountHolder: cleanString(txData.accountHolder),
        accountNumber: cleanString(txData.accountNumber),
        ifscCode: cleanString(txData.ifscCode),
        note: cleanString(txData.note) || 'Existing admission payment added by Admin',
        paidAt: actionDate(txData.paidAt),
        recordedBy: req.user._id,
        verifiedBy: req.user._id,
        verifiedAt: actionDate(txData.verifiedAt),
        type: 'Fee',
        verificationStatus: 'verified',
        verificationNote: 'Backfilled and verified by Admin',
        paidToAccount: cleanString(txData.paidToAccount) || undefined,
        paidToAccountLabel: cleanString(txData.paidToAccountLabel),
      });
    }
  await Payment.create(paymentPayload);

    const filesByIndex = new Map();
    (req.files || []).forEach(file => {
      const match = String(file.fieldname || '').match(/^documentFile_([0-9]+)$/);
      if (match) filesByIndex.set(Number(match[1]), file);
    });

    const docsToCreate = docsData
      .map((doc, index) => ({ doc, index, name: cleanString(doc.name) }))
      .filter(row => row.name)
      .map(({ doc, index, name }) => {
        const file = filesByIndex.get(index);
        const requestedAt = actionDate(doc.requestedAt);
        const status = ['Requested', 'Fee_Approved', 'Sent_To_University', 'Dispatch_Received', 'Scanned', 'Payment_Verified', 'Dispatched', 'Delivered'].includes(doc.status)
          ? doc.status
          : 'Requested';
        const history = [{ status, changedBy: req.user._id, at: requestedAt, note: 'Existing document added by Admin' }];
        return {
          student: student._id,
          center: center._id,
          counselor: counselor._id,
          university: university?._id,
          name,
          type: cleanString(doc.type),
          note: cleanString(doc.note),
          origin: doc.origin === 'Inventory' ? 'Inventory' : 'Request',
          requestType: doc.requestType === 'Hard Copy' ? 'Hard Copy' : 'Soft Copy',
          fileUrl: file ? `/uploads/${file.filename}` : cleanString(doc.fileUrl),
          sizeKb: file ? Math.round(file.size / 1024) : 0,
          chargeFee: toAmount(doc.chargeFee),
          uploadedBy: req.user._id,
          verifiedBy: req.user._id,
          status,
          statusHistory: history,
        };
      });
  if (docsToCreate.length > 0) await StudentDoc.create(docsToCreate);

  await Counselor.updateOne({ _id: counselor._id }, { $addToSet: { centers: center._id } });
  if (!center.assignedCounselor) {
    await Center.updateOne({ _id: center._id }, { $set: { assignedCounselor: counselor._id } });
  }

  const populated = await Student.findById(student._id)
    .populate('center', 'name city')
    .populate('counselor', 'name avatarColor')
    .populate('university', 'name shortName avatarColor')
    .populate('createdBy', 'name role')
    .populate('lastUpdatedBy', 'name role');

  await audit('existing_admission_created', 'Student', populated._id, req.user, {
    status: populated.applicationStatus,
    center: populated.center?._id || populated.center,
  }, `Existing admission added for ${populated.name}`);

  const centerUser = await User.findOne({ centerId: populated.center?._id || populated.center, role: 'Center', isActive: true });
  if (centerUser) {
    await notify(centerUser._id, {
      message: `Existing admission added by Admin: ${populated.name}${populated.enrollmentNumber ? ` (${populated.enrollmentNumber})` : ''}`,
      type: 'general',
      role: 'Center',
      studentId: populated._id,
    });
  }
  res.status(201).json(populated);
});

// PUT /api/students/:id
exports.update = asyncHandler(async (req, res) => {
  const student = await Student.findById(req.params.id);
  await assertStudentAccess(req, student);
  const centerOriginated = await canUseCenterFlow(req, student.center);
  if (req.user.role === 'ViewerCounselor' && !centerOriginated) {
    const e = new Error('Viewer counselors can edit students only from center view'); e.status = 403; throw e;
  }
  if ((req.user.role === 'Center' || wantsCenterFlow(req)) && !centerOriginated) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  assertAdmissionMarker(req, centerOriginated, student);

  // Admin can edit all fields even if core is locked; others cannot touch locked fields
  if (student.coreLocked && req.user.role !== 'Admin') {
    ['name','fatherName','motherName','dob','aadharNumber'].forEach(f => delete req.body[f]);
  }
  if (centerOriginated) { delete req.body.counselor; delete req.body.center; }
  if (req.user.role !== 'Admin') {
    delete req.body.applicationStatus;
    delete req.body.coreLocked;
  }
  // Only Admin can directly update enrollmentNumber (to correct mistakes)
  if (req.user.role !== 'Admin') delete req.body.enrollmentNumber;
  if (req.body.gender === '') delete req.body.gender;

  if (req.body.universityId && ['Admin','Counselor','ViewerCounselor'].includes(req.user.role)) {
    const uni = await University.findById(req.body.universityId);
    if (uni && uni.isActive === false && String(student.university || '') !== String(uni._id)) {
      const e = new Error('This university is inactive and cannot be selected'); e.status = 400; throw e;
    }
    if (uni) { req.body.university = uni._id; req.body.universityName = uni.name; }
    delete req.body.universityId;
  }
  if (req.user.role === 'Admin' && req.body.university === '') {
    req.body.university = undefined;
    req.body.universityName = '';
  }

  const updateData = { ...req.body };
  if (req.user.role === 'Admin' && updateData.university) {
    const uni = await University.findById(updateData.university);
    if (uni && uni.isActive === false && String(student.university || '') !== String(uni._id)) {
      const e = new Error('This university is inactive and cannot be selected'); e.status = 400; throw e;
    }
    if (uni) updateData.universityName = uni.name;
  }
  if (req.user.role === 'Admin') {
    updateData.lastUpdatedBy = req.user._id;
    updateData.lastUpdatedAt = new Date();
    if (updateData.applicationStatus === 'Enrolled' && updateData.enrollmentNumber) {
      updateData.coreLocked = true;
    }
  }
  if (req.user.role === 'ViewerCounselor' && centerOriginated) {
    updateData.lastUpdatedBy = req.user._id;
    updateData.lastUpdatedAt = new Date();
  }
  let parsedDocs = null;
  validateSubmissionFiles(req.files || []);
  if (req.body.submissionDocs) {
    try {
      const parsed = typeof req.body.submissionDocs === 'string'
        ? JSON.parse(req.body.submissionDocs) : req.body.submissionDocs;
      if (Array.isArray(parsed)) { parsedDocs = normalizeSubmissionDocs(parsed.filter(d => d.name?.trim() || d.fileUrl)); updateData.submissionDocs = parsedDocs; }
    } catch {}
  }
  if (req.files && req.files.length > 0 && parsedDocs) {
    const fileMap = {};
    req.files.forEach(file => {
      const match = file.fieldname.match(/submissionFile_([0-9]+)/);
      if (match) fileMap[parseInt(match[1])] = file;
    });
    parsedDocs.forEach((doc, i) => {
      if (fileMap[i]) { doc.fileUrl = `/uploads/${fileMap[i].filename}`; doc.sizeKb = Math.round(fileMap[i].size/1024); }
    });
    updateData.submissionDocs = parsedDocs;
  }
  delete updateData.submissionDocNames;
  delete updateData.submissionDocCount;
  if (
    updateData.enrollmentNumber !== undefined &&
    String(updateData.enrollmentNumber || '').trim() !== String(student.enrollmentNumber || '').trim()
  ) {
    const checkedByAdmin = req.user.role === 'Admin' && (req.body.enrollmentNumberChecked === true || req.body.enrollmentNumberChecked === 'true');
    updateData.enrollmentNumberChecked = checkedByAdmin;
    updateData.enrollmentNumberCheckedAt = checkedByAdmin ? new Date() : undefined;
    updateData.enrollmentNumberCheckedBy = checkedByAdmin ? req.user._id : undefined;
  } else if (req.user.role === 'Admin' && updateData.enrollmentNumberChecked !== undefined) {
    const checked = updateData.enrollmentNumberChecked === true || updateData.enrollmentNumberChecked === 'true';
    updateData.enrollmentNumberChecked = checked;
    updateData.enrollmentNumberCheckedAt = checked ? (student.enrollmentNumberCheckedAt || new Date()) : undefined;
    updateData.enrollmentNumberCheckedBy = checked ? (student.enrollmentNumberCheckedBy || req.user._id) : undefined;
  }

  const updated = await Student.findByIdAndUpdate(req.params.id, updateData, { new: true })
    .populate('center','name').populate('counselor','name').populate('university','name shortName')
    .populate('createdBy', 'name role')
    .populate('lastUpdatedBy', 'name role')
    .populate('statusHistory.changedBy', 'name role');
  if (req.user.role === 'Admin') {
    const relatedSet = {};
    if (updateData.center) relatedSet.center = updateData.center;
    if (updateData.counselor) relatedSet.counselor = updateData.counselor;
    if (updateData.university !== undefined) relatedSet.university = updateData.university || undefined;
    if (Object.keys(relatedSet).length > 0) {
      if (relatedSet.center) await Payment.updateOne({ student: student._id }, { $set: { center: relatedSet.center } });
      await StudentDoc.updateMany({ student: student._id }, { $set: relatedSet });
      if (relatedSet.counselor && relatedSet.center) {
        await Counselor.updateOne({ _id: relatedSet.counselor }, { $addToSet: { centers: relatedSet.center } });
      }
    }
    if (updateData.applicationStatus && updateData.applicationStatus !== student.applicationStatus) {
      await pushHistory(student._id, updateData.applicationStatus, req.user, 'Status updated by Admin');
    }
  }
  await audit('student_updated', 'Student', student._id, req.user, {}, `Student ${student.name} updated`);
  res.json(updated);
});

// POST /api/students/:id/transfer-center  — Admin only
exports.transferCenter = asyncHandler(async (req, res) => {
  const { centerId, note } = req.body;
  if (!centerId) { const e = new Error('Target center required'); e.status = 400; throw e; }

  const student = await Student.findById(req.params.id)
    .populate('center', 'name')
    .populate('counselor', 'name');
  if (!student) { const e = new Error('Student not found'); e.status = 404; throw e; }

  const targetCenter = await Center.findById(centerId).populate('assignedCounselor', 'name');
  if (!targetCenter) { const e = new Error('Target center not found'); e.status = 404; throw e; }

  let targetCounselorId = targetCenter.assignedCounselor?._id || targetCenter.assignedCounselor;
  if (!targetCounselorId) {
    const linked = await Counselor.findOne({ centers: targetCenter._id, isActive: true }).select('_id name');
    if (linked) {
      targetCounselorId = linked._id;
      await Center.findByIdAndUpdate(targetCenter._id, { assignedCounselor: linked._id });
      targetCenter.assignedCounselor = linked;
    }
  }
  if (!targetCounselorId) {
    const e = new Error('Target center has no assigned counselor. Assign counselor to center first.'); e.status = 400; throw e;
  }

  if (!((targetCenter.assignedCounselor?.centers || []).some?.(id => String(id) === String(targetCenter._id)))) {
    await Counselor.findByIdAndUpdate(targetCounselorId, { $addToSet: { centers: targetCenter._id } });
  }

  const oldCenterId = student.center?._id || student.center;
  const oldCounselorId = student.counselor?._id || student.counselor;
  const sameCenter = String(oldCenterId) === String(targetCenter._id);
  const sameCounselor = String(oldCounselorId || '') === String(targetCounselorId);
  if (sameCenter && sameCounselor) {
    const e = new Error('Student is already assigned to this center and counselor'); e.status = 400; throw e;
  }

  await Student.findByIdAndUpdate(student._id, {
    $set: {
      center: targetCenter._id,
      counselor: targetCounselorId,
    },
    $push: {
      statusHistory: {
        status: 'Center_Transferred',
        note: note || `Transferred from ${student.center?.name || 'old center'} to ${targetCenter.name}`,
        changedBy: req.user._id,
        role: req.user.role,
        at: new Date(),
      },
    },
  });

  await Payment.updateOne(
    { student: student._id },
    { $set: { center: targetCenter._id } }
  );

  await StudentDoc.updateMany(
    { student: student._id },
    { $set: { center: targetCenter._id, counselor: targetCounselorId } }
  );

  const targetCenterUser = await User.findOne({ role: 'Center', centerId: targetCenter._id, isActive: true });
  if (targetCenterUser) {
    await notify(targetCenterUser._id, {
      message: `${student.name} has been assigned to your center by Admin.`,
      type: 'general',
      role: 'Center',
      studentId: student._id,
    });
  }

  await notifyCounselors({ counselorId: targetCounselorId, centerId: targetCenter._id }, {
    message: `${student.name} transferred to ${targetCenter.name}. The student is now in your centre's queue.`,
    type: 'general',
    studentId: student._id,
  });

  await audit('student_center_transferred', 'Student', student._id, req.user, {
    fromCenter: oldCenterId,
    toCenter: targetCenter._id,
    fromCounselor: oldCounselorId,
    toCounselor: targetCounselorId,
    note: note || '',
  }, `Admin transferred ${student.name} to ${targetCenter.name}`);

  const updated = await Student.findById(student._id)
    .populate('center','name city')
    .populate('counselor','name avatarColor')
    .populate('university','name shortName avatarColor');
  res.json(updated);
});

// POST /api/students/:id/submit
exports.submit = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id).populate('university','name');
  await assertStudentAccess(req, s);
  const centerOriginated = await canUseCenterFlow(req, s.center);
  if (req.user.role === 'ViewerCounselor' && !centerOriginated) {
    const e = new Error('Viewer counselors can submit applications only from center view'); e.status = 403; throw e;
  }
  if ((req.user.role === 'Center' || wantsCenterFlow(req)) && !centerOriginated) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  assertAdmissionMarker(req, centerOriginated);
  if (!['Draft','Changes_Requested'].includes(s.applicationStatus)) {
    const e = new Error('Application can only be submitted from Draft or Changes_Requested state'); e.status = 400; throw e;
  }

  if (!s.university && req.body.universityId) {
    const uni = await University.findById(req.body.universityId);
    if (uni && uni.isActive === false) { const e = new Error('This university is inactive and cannot be selected'); e.status = 400; throw e; }
    if (uni) {
      await Student.findByIdAndUpdate(req.params.id, { university: uni._id, universityName: uni.name });
      s.university = uni;
    }
  }

  if (!s.university) {
    const e = new Error('Please select a university before submitting the application'); e.status = 400; throw e;
  }

  if (req.body.feeDetails && s.applicationStatus === 'Draft') {
    const { totalFee, discount, notes, installments } = req.body.feeDetails;
    let payment = await Payment.findOne({ student: s._id });
    if (!payment) payment = new Payment({ student: s._id, center: s.center });
    if (totalFee !== undefined) payment.totalFee = Number(totalFee) || 0;
    if (discount !== undefined) payment.discount = Number(discount) || 0;
    if (notes !== undefined) payment.notes = notes || '';
    if (Array.isArray(installments)) {
      payment.installments = installments
        .map((row, idx) => ({
          installmentNumber: Number(row.installmentNumber || 0) || idx + 1,
          paymentDate: row.paymentDate ? new Date(row.paymentDate) : null,
          amount: Number(row.amount || 0) || 0,
          reasonOrRequirement: String(row.reasonOrRequirement || '').trim(),
        }))
        .filter(row => row.installmentNumber > 0
          && (row.amount > 0 || row.reasonOrRequirement || (row.paymentDate && !Number.isNaN(row.paymentDate.getTime()))));
      if (payment.installments.length > 0) {
        const expected = Math.max(0, (payment.totalFee || 0) - (payment.discount || 0));
        const total = payment.installments.reduce((sum, row) => sum + (Number(row.amount || 0) || 0), 0);
        if (expected > 0 && total !== expected) {
          const e = new Error(total < expected
            ? `Installment total is short by ₹${(expected - total).toLocaleString('en-IN')}`
            : `Fee and installment total mismatch. Net fee is ₹${expected.toLocaleString('en-IN')}, installment total is ₹${total.toLocaleString('en-IN')}`);
          e.status = 400; throw e;
        }
      }
    }
    await payment.save();
  }

  validateSubmissionFiles(req.files || []);
  if (req.body.submissionDocs) {
    try {
      const parsed = typeof req.body.submissionDocs === 'string'
        ? JSON.parse(req.body.submissionDocs) : req.body.submissionDocs;
      if (Array.isArray(parsed)) s.submissionDocs = normalizeSubmissionDocs(parsed.filter(d => d.name?.trim() || d.fileUrl));
    } catch {}
  }
  if (req.files && req.files.length > 0) {
    const file = req.files.find(f => /^submissionFile_[0-9]+$/.test(f.fieldname || '')) || req.files[0];
    s.submissionDocs = [{
      name: SUBMISSION_DOC_NAME,
      fileUrl: `/uploads/${file.filename}`,
      sizeKb: Math.round(file.size/1024),
    }];
  }

  const updated = await Student.findByIdAndUpdate(
    req.params.id,
    { applicationStatus: 'Submitted', submissionDocs: s.submissionDocs },
    { new: true }
  ).populate('center','name').populate('counselor','name').populate('university','name');
  await pushHistory(req.params.id, 'Submitted', req.user, '');

  // The admission goes straight to the accountant (no counselor review), together with the fee payments made before it
  // was submitted — they skip the counselor too. Payments added later go the usual way: counselor, then accountant.
  const withAdmission = await forwardPendingFeePaymentsToAccountant(req.params.id, req.user, 'Fee payment sent to the accountant with the admission');
  if (withAdmission > 0) {
    await pushHistory(req.params.id, 'Fee_Payment_Forwarded', req.user, `${withAdmission} fee payment${withAdmission > 1 ? 's' : ''} sent to the accountant with the admission`);
  }
  await notifyRole('Accountant', {
    message: `New admission: ${s.name} (${updated?.center?.name||''}) → ${s.university?.name||'University'}${withAdmission ? ` — with ${withAdmission} fee payment${withAdmission > 1 ? 's' : ''}` : ''}. Verify it.`,
    type: 'student_submitted', role: 'Accountant', studentId: s._id,
  });
  await audit('application_submitted', 'Student', s._id, req.user, {}, `${s.name} application submitted`);
  res.json(updated);
});

// POST /api/students/:id/approve
exports.counselorApprove = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id)
    .populate('center','name').populate('counselor','name').populate('university','name');
  if (!s || s.applicationStatus !== 'Submitted') { const e = new Error('Must be Submitted'); e.status = 400; throw e; }
  const updated = await Student.findByIdAndUpdate(req.params.id, { applicationStatus: 'Counselor_Approved' }, { new: true })
    .populate('center','name').populate('counselor','name').populate('university','name shortName');
  await pushHistory(req.params.id, 'Counselor_Approved', req.user, '');
  const forwardedPayments = await forwardPendingFeePaymentsToAccountant(req.params.id, req.user);
  if (forwardedPayments > 0) {
    await pushHistory(req.params.id, 'Fee_Payment_Forwarded', req.user, `${forwardedPayments} fee payment${forwardedPayments > 1 ? 's' : ''} forwarded with admission approval`);
  }

  await notifyRole('Accountant', {
    message: `Application approved: ${s.name} | Center: ${s.center?.name} | University: ${s.university?.name||'N/A'} | Course: ${s.courseName} ${s.courseYear} | Verify fee`,
    type: 'application_approved', studentId: s._id, role: 'Accountant'
  });
  await audit('counselor_approved', 'Student', s._id, req.user, {}, `Counselor approved ${s.name}`);
  res.json(updated);
});

// POST /api/students/:id/reject
exports.reject = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id);
  if (!s) { const e = new Error('Not found'); e.status = 404; throw e; }
  const allowed = ['Submitted','Counselor_Approved','Accountant_Pending'];
  if (!allowed.includes(s.applicationStatus)) { const e = new Error('Cannot reject from current status'); e.status = 400; throw e; }
  await Student.findByIdAndUpdate(req.params.id, { applicationStatus: 'Rejected', rejectionReason: req.body.reason||'' });
  s.applicationStatus = 'Rejected'; s.rejectionReason = req.body.reason||'';

  const centerUser = await User.findOne({ centerId: s.center, role:'Center', isActive:true });
  if (centerUser) await notify(centerUser._id, {
    message: `Application rejected for ${s.name}: ${s.rejectionReason}`,
    type: 'application_rejected', role: 'Center', studentId: s._id,
  });
  await pushHistory(req.params.id, 'Rejected', req.user, req.body.reason || '');
  await audit('rejected', 'Student', s._id, req.user, { reason: req.body.reason }, `${s.name} application rejected`);
  res.json(s);
});

// POST /api/students/:id/request-changes
exports.requestChanges = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id);
  if (!s || s.applicationStatus !== 'Submitted') { const e = new Error('Must be Submitted'); e.status = 400; throw e; }
  await Student.findByIdAndUpdate(req.params.id, { applicationStatus: 'Changes_Requested', changesRequested: req.body.note||'' });
  s.applicationStatus = 'Changes_Requested';

  const centerUser = await User.findOne({ centerId: s.center, role:'Center', isActive:true });
  if (centerUser) await notify(centerUser._id, {
    message: `Changes requested for ${s.name}: ${req.body.note||'Please update your application'}`,
    type: 'changes_requested', role: 'Center', studentId: s._id,
  });
  await audit('changes_requested', 'Student', s._id, req.user, { note: req.body.note }, `Changes requested for ${s.name}`);
  await pushHistory(req.params.id, 'Changes_Requested', req.user, req.body.note || '');
  res.json(s);
});

// POST /api/students/:id/accountant-action
exports.accountantAction = asyncHandler(async (req, res) => {
  const { action, note } = req.body;
  const s = await Student.findById(req.params.id).populate('university','name _id');
  if (!s) { const e = new Error('Not found'); e.status = 404; throw e; }
  if (!['Submitted','Counselor_Approved','Accountant_Pending','University_Rejected'].includes(s.applicationStatus)) {
    const e = new Error('Not in accountant queue'); e.status = 400; throw e;
  }

  let updateFields = {};
  if (action === 'approve') {
    updateFields = { applicationStatus: 'Sent_To_University' };
    // a fee payment made before the admission was submitted, still marked for the counselor (from before admissions went
    // straight to the accountant), is part of what the accountant approves now. A payment added after the submission
    // keeps the usual way: counselor, then accountant.
    if (['Submitted', 'Accountant_Pending'].includes(s.applicationStatus)) {
      const submittedAt = [...(s.statusHistory || [])].reverse().find(h => h.status === 'Submitted')?.at;
      if (submittedAt) await forwardPendingFeePaymentsToAccountant(req.params.id, req.user, 'Fee payment taken by the accountant with the admission', new Date(submittedAt));
    }
    const verifiedPayments = await verifyPendingFeePaymentsWithAdmission(req.params.id, req.user, note);
    if (verifiedPayments > 0) {
      await pushHistory(req.params.id, 'Fee_Payment_Verified', req.user, `${verifiedPayments} fee payment${verifiedPayments > 1 ? 's' : ''} verified with admission approval`);
    }

    const uniId = s.university?._id || s.university;
    if (uniId) {
      const uniUsers = await User.find({ role:'University', universityId: uniId, isActive:true }).select('_id').lean();
      for (const u of uniUsers) {
        await notify(u._id, {
          message: `New admission: ${s.name} | Course: ${s.courseName} ${s.courseYear} | Center: ${s.center?.name||''}`,
          type: 'application_approved', studentId: s._id, role: 'University',
        });
      }
    } else {
      await notifyRole('University', {
        message: `New admission: ${s.name} | Course: ${s.courseName} ${s.courseYear}`,
        type: 'application_approved', studentId: s._id, role: 'University',
      });
    }

    const sentAlert = {
      message: `${s.name}'s application sent to ${s.university?.name||'University'} for enrollment`,
      type:'application_approved', studentId:s._id, role:'Counselor'
    };
    const notified = await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, sentAlert);
    if (!notified.length) {
      const any = await User.findOne({ role:'Counselor', isActive:true });
      if (any) await notify(any._id, sentAlert);
    }

  } else if (action === 'reject' && s.applicationStatus === 'University_Rejected') {
    // (a university's rejection still goes to the counselor, as before)
    updateFields = { applicationStatus: 'Accountant_Rejected', rejectionReason: note||'', rejectedVia: 'accountant' };
    await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, {
      message: `Accountant rejected ${s.name}'s application: ${note||'Fee issue'}. Please review.`,
      type: 'application_rejected', studentId: s._id,
    });
  } else if (action === 'reject' || action === 'changes') {
    // Admissions come straight to the accountant (no counselor review), so the accountant answers the centre directly:
    // rejected (final), or sent back for changes — the centre edits it and submits again, and it comes back here.
    // The counselor is told too.
    const reason = String(note || '').trim();
    if (!reason) { const e = new Error(action === 'reject' ? 'Write why it is rejected - the centre sees it' : 'Write what the centre needs to change'); e.status = 400; throw e; }
    updateFields = action === 'reject'
      ? { applicationStatus: 'Rejected', rejectionReason: reason, rejectedVia: 'accountant' }
      : { applicationStatus: 'Changes_Requested', changesRequested: reason };
    const centreUsers = await User.find({ centerId: s.center, role: 'Center', isActive: true }).select('_id').lean();
    if (centreUsers.length) await notify(centreUsers.map(u => u._id), {
      message: action === 'reject' ? `Application rejected for ${s.name}: ${reason}` : `Application sent back for changes: ${s.name} — ${reason}. Please update it and submit again.`,
      type: action === 'reject' ? 'application_rejected' : 'changes_requested', role: 'Center', studentId: s._id,
    });
    await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, {
      message: action === 'reject' ? `Accountant rejected ${s.name}'s admission (sent to the centre): ${reason}` : `Accountant sent ${s.name}'s admission back to the centre for changes: ${reason}`,
      type: action === 'reject' ? 'application_rejected' : 'changes_requested', studentId: s._id,
    });
  } else {
    updateFields = { applicationStatus: 'Accountant_Pending' };
  }

  await Student.findByIdAndUpdate(req.params.id, updateFields);
  Object.assign(s, updateFields);

  const historyLabel = action === 'approve' ? 'Sent_To_University' : updateFields.applicationStatus;
  await pushHistory(req.params.id, historyLabel, req.user, note || '');
  await audit('accountant_action', 'Student', s._id, req.user, { action, note }, `Accountant ${action} for ${s.name}`);
  res.json(s);
});

// POST /api/students/:id/counselor-reforward
exports.counselorReforward = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id);
  if (!s || !['Accountant_Rejected','Changes_Requested'].includes(s.applicationStatus)) {
    const e = new Error('Cannot re-forward from current status'); e.status = 400; throw e;
  }
  const updated = await Student.findByIdAndUpdate(req.params.id,
    { applicationStatus: 'Counselor_Approved', rejectionReason: '' }, { new: true }
  );
  await notifyRole('Accountant', {
    message: `Application re-forwarded: ${s.name} — please re-review`,
    type: 'application_approved', studentId: s._id, role: 'Accountant',
  });
  await audit('counselor_reforward', 'Student', s._id, req.user, {}, `Counselor re-forwarded ${s.name} to accountant`);
  await pushHistory(req.params.id, 'Counselor_Approved', req.user, 'Re-forwarded to accountant');
  res.json(updated);
});

// POST /api/students/:id/counselor-send-to-center
exports.counselorSendToCenter = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id);
  if (!s || s.applicationStatus !== 'Accountant_Rejected') {
    const e = new Error('Must be Accountant_Rejected status'); e.status = 400; throw e;
  }
  const note = req.body.note || 'Please update your application and resubmit';
  const isUniversityPath = req.body.finalReject === true;
  const newStatus = isUniversityPath ? 'Rejected' : 'Changes_Requested';
  const updateFields = { applicationStatus: newStatus, changesRequested: newStatus === 'Changes_Requested' ? note : undefined };
  if (newStatus === 'Rejected') {
    updateFields.rejectionReason = note;
    updateFields.changesRequested = undefined;
    updateFields.rejectedVia = 'university';
  }

  const updated = await Student.findByIdAndUpdate(req.params.id, updateFields, { new: true });
  const centerUser = await User.findOne({ centerId: s.center, role:'Center', isActive:true });
  if (centerUser) await notify(centerUser._id, {
    message: newStatus === 'Rejected'
      ? `Application rejected for ${s.name} (University rejected): ${note}`
      : `Application sent back for changes: ${s.name} — ${note}`,
    type: newStatus === 'Rejected' ? 'application_rejected' : 'changes_requested',
    role: 'Center', studentId: s._id,
  });
  await audit('sent_back_to_center', 'Student', s._id, req.user, { note, newStatus }, `Counselor sent ${s.name} back to center as ${newStatus}`);
  await pushHistory(req.params.id, newStatus, req.user, note);
  res.json(updated);
});

// POST /api/students/:id/university-reject
exports.universityReject = asyncHandler(async (req, res) => {
  const { reason } = req.body;
  const s = await Student.findById(req.params.id).populate('university','name').populate('center','name');
  if (!s) { const e = new Error('Not found'); e.status = 404; throw e; }
  if (s.applicationStatus !== 'Sent_To_University') {
    const e = new Error('Student must be in Sent_To_University stage'); e.status = 400; throw e;
  }
  if (req.user.role === 'University') {
    if (req.user.universityId && String(s.university?._id||s.university) !== String(req.user.universityId)) {
      const e = new Error('Forbidden'); e.status = 403; throw e;
    }
  }
  const updated = await Student.findByIdAndUpdate(req.params.id,
    { applicationStatus: 'University_Rejected', rejectionReason: reason||'' },
    { new: true }
  ).populate('center','name').populate('counselor','name').populate('university','name shortName');

  await notifyRole('Accountant', {
    message: `University rejected ${s.name}'s application (${s.university?.name||''}): ${reason||'No reason given'}. Please review and forward to counselor.`,
    type: 'application_rejected', studentId: s._id, role: 'Accountant',
  });
  await pushHistory(req.params.id, 'University_Rejected', req.user, reason || '');
  await audit('university_rejected', 'Student', s._id, req.user, { reason }, `University rejected ${s.name}`);
  res.json(updated);
});

// POST /api/students/:id/accountant-forward-to-counselor
exports.accountantForwardToCounselor = asyncHandler(async (req, res) => {
  const { note } = req.body;
  const s = await Student.findById(req.params.id).populate('center','name').populate('university','name');
  if (!s) { const e = new Error('Not found'); e.status = 404; throw e; }
  if (s.applicationStatus !== 'University_Rejected') {
    const e = new Error('Student must be in University_Rejected stage'); e.status = 400; throw e;
  }
  const updated = await Student.findByIdAndUpdate(req.params.id,
    { applicationStatus: 'Accountant_Rejected', rejectionReason: s.rejectionReason || note || '', rejectedVia: 'university' },
    { new: true }
  ).populate('center','name').populate('counselor','name').populate('university','name shortName');

  await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, {
    message: `University rejected ${s.name}'s application (${s.university?.name||''}): ${s.rejectionReason||note||'Please review'}. Decide whether to send to center.`,
    type: 'application_rejected', studentId: s._id,
  });
  await pushHistory(req.params.id, 'Accountant_Rejected', req.user, `University rejection forwarded to counselor. Reason: ${s.rejectionReason || note || ''}`);
  await audit('accountant_forward_university_reject', 'Student', s._id, req.user, { note }, `Accountant forwarded university rejection of ${s.name} to counselor`);
  res.json(updated);
});

// POST /api/students/:id/enrollment
exports.assignEnrollment = asyncHandler(async (req, res) => {
  const { enrollmentNumber } = req.body;
  if (!enrollmentNumber?.trim()) { const e = new Error('Enrollment number required'); e.status = 400; throw e; }

  const s = await Student.findById(req.params.id).populate('university','name');
  if (!s || s.applicationStatus !== 'Sent_To_University') { const e = new Error('Not in university stage'); e.status = 400; throw e; }

  if (req.user.role === 'University') {
    if (req.user.universityId && String(s.university?._id||s.university) !== String(req.user.universityId)) {
      const e = new Error('Forbidden — student belongs to a different university'); e.status = 403; throw e;
    }
  }

  await Student.findByIdAndUpdate(req.params.id, {
    enrollmentNumber: enrollmentNumber.trim(),
    enrollmentNumberChecked: false,
    enrollmentNumberCheckedAt: undefined,
    enrollmentNumberCheckedBy: undefined,
    applicationStatus: 'Enrolled',
    coreLocked: true,
  });
  s.enrollmentNumber = enrollmentNumber.trim(); s.applicationStatus = 'Enrolled';

  await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, {
    message: `Enrollment assigned for ${s.name}: ${enrollmentNumber} (${s.university?.name||''})`,
    type: 'enrollment_assigned', studentId: s._id,
  });
  const centerUser = await User.findOne({ centerId: s.center, role:'Center', isActive:true });
  if (centerUser) await notify(centerUser._id, {
    message: `Enrollment assigned for ${s.name}: ${enrollmentNumber} (${s.university?.name||''})`,
    type: 'enrollment_assigned', role: 'Center', studentId: s._id,
  });
  await audit('enrollment_assigned', 'Student', s._id, req.user, { enrollmentNumber }, `Enrollment ${enrollmentNumber} assigned to ${s.name}`);
  await pushHistory(req.params.id, 'Enrolled', req.user, `Enrollment number: ${enrollmentNumber}`);
  res.json(s);
});

// POST /api/students/:id/enrollment-check - Center confirms enrollment number is correct
exports.checkEnrollmentNumber = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id)
    .populate('center', 'name')
    .populate('counselor', 'name')
    .populate('university', 'name shortName');
  await assertStudentAccess(req, s);
  const centerOriginated = await canUseCenterFlow(req, s.center?._id || s.center);
  if (req.user.role !== 'Admin' && !centerOriginated) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }

  if (!s.enrollmentNumber) {
    const e = new Error('Enrollment number is not assigned yet'); e.status = 400; throw e;
  }
  if (s.applicationStatus !== 'Enrolled') {
    const e = new Error('Enrollment can be checked only after student is enrolled'); e.status = 400; throw e;
  }

  if (s.enrollmentNumberChecked) {
    return res.json(s);
  }

  const updated = await Student.findByIdAndUpdate(
    s._id,
    {
      enrollmentNumberChecked: true,
      enrollmentNumberCheckedAt: new Date(),
      enrollmentNumberCheckedBy: req.user._id,
      $push: {
        statusHistory: {
          status: 'Enrollment_Checked',
          note: req.body.note || `Enrollment number checked by ${req.user.role}`,
          changedBy: req.user._id,
          role: req.user.role,
          at: new Date(),
        },
      },
    },
    { new: true }
  )
    .populate('center', 'name city')
    .populate('counselor', 'name avatarColor')
    .populate('university', 'name shortName avatarColor')
    .populate('enrollmentNumberCheckedBy', 'name role');

  await notifyCounselors({ counselorId: updated.counselor, centerId: updated.center }, {
    message: `Enrollment number checked by center for ${updated.name}: ${updated.enrollmentNumber}`,
    type: 'general',
    studentId: updated._id,
  });

  await audit('enrollment_checked', 'Student', updated._id, req.user, {
    enrollmentNumber: updated.enrollmentNumber,
  }, `Enrollment number checked for ${updated.name}`);
  res.json(updated);
});

// POST /api/students/:id/cancel  — Admin only
// ── Cancel list: old unpaid admissions past day 50 (they are not cancelled automatically) ──
// A counselor puts them on the list with a reason; Admin cancels them from it. A cancelled one works like an
// auto-cancel: it shows under Auto-cancelled and can be restored when the fee comes.
const listIdsOf = body => [...new Set((Array.isArray(body?.ids) ? body.ids : []).map(String))].filter(id => /^[a-f\d]{24}$/i.test(id)).slice(0, 300);
async function cancelListRows(req, ids) {
  const scope = req.user.role === 'Admin' ? [] : await studentScopeConditions(req);
  const rows = await buildTimeline([...scope, { _id: { $in: ids } }]);
  return new Map(rows.map(r => [String(r._id), r]));
}

// POST /admission-cancel-list { ids, reason } — Counselor / Admin
exports.addToCancelList = asyncHandler(async (req, res) => {
  const ids = listIdsOf(req.body);
  if (!ids.length) { const e = new Error('Choose the admissions'); e.status = 400; throw e; }
  const reason = String(req.body.reason || '').trim().slice(0, 300);
  if (!reason) { const e = new Error('Write why they should be cancelled'); e.status = 400; throw e; }
  const rows = await cancelListRows(req, ids);
  const added = []; const failed = [];
  for (const id of ids) {
    const row = rows.get(id);
    const no = error => failed.push({ id, name: row?.name || '', error });
    if (!row) { no('Not on your Admission Timeline (fully paid, cancelled or not your student)'); continue; }
    if (row.autoCancel) { no('Cancelled automatically at day 50 — no need to list it'); continue; }
    if (!row.overdue) { no(`Only after day ${TIMELINE_DAYS.cancel} (now day ${row.days})`); continue; }
    if (row.cancelList) { no('Already on the cancel list'); continue; }
    await Student.updateOne({ _id: id }, { $set: { cancelListedAt: new Date(), cancelListedBy: req.user._id, cancelListReason: reason } });
    await audit('admission_cancel_listed', 'Student', id, req.user, { reason, days: row.days, due: row.due }, `${row.name}: put on the cancel list — ${reason}`);
    added.push(row);
  }
  if (added.length && req.user.role !== 'Admin') {
    const names = added.map(r => r.name);
    const list = names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
    await notifyRole('Admin', {
      message: `${req.user.name || 'A counselor'} put ${added.length} admission${added.length === 1 ? '' : 's'} on the cancel list (Admission Timeline): ${list} — ${reason}`,
      type: 'general', role: 'Admin',
    });
  }
  res.status(added.length ? 200 : 400).json({ added: added.map(r => String(r._id)), failed, ...(added.length ? {} : { error: failed.map(f => `${f.name}: ${f.error}`).join('; ') }) });
});

// POST /admission-cancel-list/remove { ids } — Counselor / Admin: take admissions off the list
exports.removeFromCancelList = asyncHandler(async (req, res) => {
  const ids = listIdsOf(req.body);
  if (!ids.length) { const e = new Error('Choose the admissions'); e.status = 400; throw e; }
  const rows = await cancelListRows(req, ids);
  const removed = [];
  for (const id of ids) {
    const row = rows.get(id);
    if (!row?.cancelList) continue;
    await Student.updateOne({ _id: id }, { $unset: { cancelListedAt: 1, cancelListedBy: 1, cancelListReason: 1 } });
    await audit('admission_cancel_unlisted', 'Student', id, req.user, {}, `${row.name}: taken off the cancel list`);
    removed.push(id);
  }
  res.json({ removed });
});

// POST /admission-cancel-list/cancel { ids, note? } — Admin cancels admissions on the list
exports.cancelFromList = asyncHandler(async (req, res) => {
  const ids = listIdsOf(req.body);
  if (!ids.length) { const e = new Error('Choose the admissions'); e.status = 400; throw e; }
  const extra = String(req.body.note || '').trim().slice(0, 300);
  const rows = await cancelListRows(req, ids);
  const now = new Date();
  const cancelled = []; const failed = [];
  const namesFor = new Map();
  for (const id of ids) {
    const row = rows.get(id);
    const no = error => failed.push({ id, name: row?.name || '', error });
    if (!row) { no('Not on the Admission Timeline any more (fully paid or already cancelled)'); continue; }
    if (!row.cancelList) { no('Not on the cancel list'); continue; }
    const current = await Student.findById(id).select('applicationStatus rejectionReason').lean();
    if (!current || current.applicationStatus !== row.applicationStatus) { no('Changed meanwhile — reload'); continue; }
    const why = extra || row.cancelList.reason;
    const note = `Cancelled by Admin from the cancel list — course fee not fully paid (day ${row.days})${why ? `: ${why}` : ''}`;
    const result = await Student.updateOne(
      { _id: id, applicationStatus: row.applicationStatus },
      {
        $set: {
          applicationStatus: 'Cancelled', autoCancelled: true, cancelledAt: now,
          statusBeforeCancel: row.applicationStatus, reasonBeforeCancel: current.rejectionReason || '', rejectionReason: note,
        },
        $unset: { cancelListedAt: 1, cancelListedBy: 1, cancelListReason: 1 },
        $push: { statusHistory: { status: 'Cancelled', note, changedBy: req.user._id, role: req.user.role, at: now } },
      },
    );
    if (!result.modifiedCount) { no('Changed meanwhile — reload'); continue; }
    cancelled.push(id);
    await audit('admission_cancelled_from_list', 'Student', id, req.user, { days: row.days, due: row.due, previousStatus: row.applicationStatus, reason: why }, `${row.name}: ${note}`);
    const centreId = row.center?._id || row.center;
    const centreUsers = await User.find({ role: 'Center', centerId: centreId, isActive: true }).select('_id').lean();
    const counselorUsers = await require('../utils/helpers').centreCounselorUserIds({ counselorId: row.counselor?._id || row.counselor, centerId: centreId });
    [...centreUsers.map(u => u._id), ...counselorUsers].forEach(uid => {
      const k = String(uid); if (!namesFor.has(k)) namesFor.set(k, []); namesFor.get(k).push(row.name);
    });
  }
  for (const [userId, names] of namesFor) {
    const list = names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
    await notify(userId, {
      message: `${names.length} admission${names.length === 1 ? '' : 's'} cancelled by Admin — course fee not paid: ${list}. A counselor can restore it when the payment comes.`,
      type: 'application_rejected',
    });
  }
  res.status(cancelled.length ? 200 : 400).json({ cancelled, failed, ...(cancelled.length ? {} : { error: failed.map(f => `${f.name}: ${f.error}`).join('; ') }) });
});

exports.cancelApplication = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id)
    .populate('center', 'name')
    .populate('counselor', 'name')
    .populate('university', 'name');
  if (!s) { const e = new Error('Student not found'); e.status = 404; throw e; }

  if (s.applicationStatus === 'Cancelled') {
    const e = new Error('Application is already cancelled'); e.status = 400; throw e;
  }

  const reason     = (req.body.reason || '').trim();
  const prevStatus = s.applicationStatus;

  await Student.findByIdAndUpdate(req.params.id, {
    applicationStatus: 'Cancelled',
    rejectionReason: reason,
  });

  await pushHistory(s._id, 'Cancelled', req.user, reason || `Cancelled by Admin (was: ${prevStatus})`);

  const centerUser = await User.findOne({ centerId: s.center._id || s.center, role: 'Center', isActive: true });
  if (centerUser) {
    await notify(centerUser._id, {
      message: `Application for ${s.name} has been cancelled by Admin.${reason ? ' Reason: ' + reason : ''}`,
      type: 'application_rejected', role: 'Center', studentId: s._id,
    });
  }

  await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, {
    message: `Application for ${s.name} has been cancelled by Admin.${reason ? ' Reason: ' + reason : ''}`,
    type: 'application_rejected', studentId: s._id,
  });

  await audit('cancelled', 'Student', s._id, req.user, { reason, prevStatus }, `${s.name} application cancelled by Admin (was: ${prevStatus})`);
  res.json({ success: true, message: 'Application cancelled successfully' });
});

// POST /api/students/:id/request-settlement  — Center only
exports.requestSettlement = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id).populate('center', 'name').populate('counselor', 'name');
  if (!s) { const e = new Error('Student not found'); e.status = 404; throw e; }

  if (s.applicationStatus !== 'Cancelled') {
    const e = new Error('Settlement can only be requested for cancelled applications'); e.status = 400; throw e;
  }
  if (s.amountSettled) {
    const e = new Error('Amount is already settled'); e.status = 400; throw e;
  }
  const alreadyRequested = s.settlementRequested ||
    (s.statusHistory || []).some(h => h.status === 'Settlement_Requested');
  if (alreadyRequested) {
    const e = new Error('Settlement has already been requested'); e.status = 400; throw e;
  }
  if (req.user.role === 'Center' && String(s.center._id || s.center) !== String(req.user.centerId)) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  const centerOriginated = await canUseCenterFlow(req, s.center._id || s.center);
  if (req.user.role !== 'Admin' && !centerOriginated) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }

  const note = (req.body.note || '').trim();

  await Student.findByIdAndUpdate(req.params.id, {
    settlementRequested: true,
    settlementRequestedAt: new Date(),
  });

  await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, {
    message: `Settlement requested for cancelled student ${s.name} (${s.center?.name || ''}).${note ? ' Note: ' + note : ''} Please review and forward to accountant if approved.`,
    type: 'settlement_requested', studentId: s._id,
  });

  await pushHistory(s._id, 'Settlement_Requested', req.user, note || 'Settlement requested by center — counselor notified');
  await audit('settlement_requested', 'Student', s._id, req.user, { note }, `Settlement requested for ${s.name} by center`);
  res.json({ success: true, message: 'Settlement request sent to counselor successfully' });
});

// POST /api/students/:id/forward-settlement  — Counselor/Admin only
exports.forwardSettlement = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id).populate('center', 'name').populate('counselor', 'name');
  if (!s) { const e = new Error('Student not found'); e.status = 404; throw e; }

  if (s.applicationStatus !== 'Cancelled') {
    const e = new Error('Student must be in Cancelled status'); e.status = 400; throw e;
  }

  const hasRequest = s.settlementRequested ||
    (s.statusHistory || []).some(h => h.status === 'Settlement_Requested');
  if (!hasRequest) {
    const e = new Error('No settlement request found from center'); e.status = 400; throw e;
  }
  if (s.amountSettled) {
    const e = new Error('Amount is already settled'); e.status = 400; throw e;
  }
  const alreadyForwarded = s.settlementForwardedToAccountant ||
    (s.statusHistory || []).some(h => h.status === 'Settlement_Forwarded');
  if (alreadyForwarded) {
    const e = new Error('Settlement has already been forwarded to accountant'); e.status = 400; throw e;
  }

  const note = (req.body.note || '').trim();

  await Student.findByIdAndUpdate(req.params.id, {
    settlementForwardedToAccountant: true,
    settlementForwardedAt: new Date(),
    settlementForwardedBy: req.user._id,
  });

  const accountants = await User.find({ role: 'Accountant', isActive: true });
  for (const acc of accountants) {
    await notify(acc._id, {
      message: `Settlement forwarded by counselor for cancelled student ${s.name} (${s.center?.name || ''}).${note ? ' Note: ' + note : ''} Please process the refund/adjustment.`,
      type: 'settlement_forwarded', role: 'Accountant', studentId: s._id,
    });
  }

  const centerUser = await User.findOne({ centerId: s.center._id || s.center, role: 'Center', isActive: true });
  if (centerUser) {
    await notify(centerUser._id, {
      message: `Your settlement request for ${s.name} has been approved by counselor and forwarded to accountant for processing.`,
      type: 'settlement_forwarded', role: 'Center', studentId: s._id,
    });
  }

  await pushHistory(s._id, 'Settlement_Forwarded', req.user, note || 'Settlement forwarded to accountant by counselor');
  await audit('settlement_forwarded', 'Student', s._id, req.user, { note }, `Settlement for ${s.name} forwarded to accountant by counselor`);
  res.json({ success: true, message: 'Settlement forwarded to accountant successfully' });
});

// POST /api/students/:id/amount-settle  — Accountant/Admin marks amount as settled
exports.amountSettle = asyncHandler(async (req, res) => {
  const s = await Student.findById(req.params.id).populate('center','name').populate('university','name');
  if (!s) { const e = new Error('Not found'); e.status = 404; throw e; }

  if (!['Rejected', 'Cancelled'].includes(s.applicationStatus)) {
    const e = new Error('Student must be in Rejected or Cancelled status'); e.status = 400; throw e;
  }

  const updated = await Student.findByIdAndUpdate(req.params.id,
    { amountSettled: true, amountSettledAt: new Date(), amountSettledBy: req.user._id },
    { new: true }
  ).populate('center','name').populate('counselor','name').populate('university','name');

  const centerUser = await User.findOne({ centerId: s.center, role:'Center', isActive:true });
  if (centerUser) await notify(centerUser._id, {
    message: `Amount settled for ${s.name} — refund/adjustment has been processed by accountant.`,
    type: 'amount_settled', role: 'Center', studentId: s._id,
  });

  await pushHistory(req.params.id, 'Amount_Settled', req.user, 'Amount settled by accountant');
  await audit('amount_settled', 'Student', s._id, req.user, {}, `Amount settled for ${s.name}`);
  res.json(updated);
});

// DELETE /api/students/:id  — Admin only
// GET /api/accountant/students-queue?queue=admissions|unirejected|amountsettle
exports.accountantStudentsQueue = asyncHandler(async (req, res) => {
  const { queue } = req.query;
  let filter;
  if (queue === 'admissions') {
    filter = { applicationStatus: { $in: ['Submitted','Counselor_Approved','Accountant_Pending'] } };
  } else if (queue === 'unirejected') {
    filter = { $or: [
      { applicationStatus: 'University_Rejected' },
      { applicationStatus: 'Accountant_Rejected', rejectedVia: 'university' },
    ] };
  } else if (queue === 'amountsettle') {
    filter = { $or: [
      { applicationStatus: 'Rejected' },
      { applicationStatus: 'Cancelled', settlementForwardedToAccountant: true },
      { applicationStatus: 'Cancelled', 'statusHistory.status': 'Settlement_Forwarded' },
    ] };
  } else {
    const e = new Error('Invalid queue'); e.status = 400; throw e;
  }

  if (req.query.search) {
    const q = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter = { $and: [filter, { $or: [
      { name: { $regex: q, $options: 'i' } },
      { enrollmentNumber: { $regex: q, $options: 'i' } },
      { phone: { $regex: q, $options: 'i' } },
    ] }] };
  }

  const page  = Math.max(1, parseInt(req.query.page, 10)  || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const skip  = (page - 1) * limit;

  const [total, students] = await Promise.all([
    Student.countDocuments(filter),
    Student.find(filter)
      .populate('center', 'name city')
      .populate('counselor', 'name avatarColor')
      .populate('university', 'name shortName avatarColor')
      .populate('createdBy', 'name role')
      .populate('lastUpdatedBy', 'name role')
      .sort('-updatedAt')
      .skip(skip)
      .limit(limit),
  ]);
  if (queue === 'admissions' && students.length) {
    // each admission card shows the fee payment that came with it
    const payments = await Payment.find({ student: { $in: students.map(st => st._id) } })
      .select('student totalFee discount netFee paidAmount dueAmount transactions')
      .populate('transactions.recordedBy', 'name role')
      .populate('transactions.lastUpdatedBy', 'name role')
      .populate('transactions.verifiedBy', 'name role')   // (verified on the Fee Payments tab: the card shows it verified)
      .lean();
    const byStudent = new Map(payments.map(p => [String(p.student), p]));
    return res.json({ students: students.map(st => ({ ...st.toObject(), feePayment: byStudent.get(String(st._id)) || null })), total, page, pages: Math.ceil(total / limit) || 1 });
  }
  res.json({ students, total, page, pages: Math.ceil(total / limit) || 1 });
});

// DELETE /api/students/:id  — Admin only
exports.remove = asyncHandler(async (req, res) => {
  const StudentDocument = require('../models/StudentDocument');
  const Notification    = require('../models/Notification');
  const id = req.params.id;

  const student = await Student.findById(id).lean();
  if (!student) {
    const e = new Error('Student not found'); e.status = 404; throw e;
  }

  if (req.user.role !== 'Admin') {
    if (student.applicationStatus !== 'Draft') {
      const e = new Error('Only draft students can be deleted'); e.status = 400; throw e;
    }
    const allowed = await canUseCenterFlow(req, student.center);
    if (!allowed) {
      const e = new Error('Forbidden'); e.status = 403; throw e;
    }
  }

  const studentName = student?.name || id;

  // Delete all related records
  await Student.findByIdAndDelete(id);
  await Payment.deleteOne({ student: id });
  await StudentDocument.deleteMany({ student: id });
  await Notification.deleteMany({ studentId: id });

  await audit('student_deleted', 'Student', id, req.user, { studentName, applicationStatus: student.applicationStatus }, `Student "${studentName}" permanently deleted with all related records by ${req.user.role}`);
  res.status(204).end();
});
