// Admission payment timeline — shared by GET /admission-timeline and the auto-cancel job.
//
// An admission is on the timeline from its first submission until its course fee is fully paid
// (paid = verified money, Payment.paidAmount). Its clock starts at:
//   - a restore            -> the restore date; it then has 20 days to complete the fee
//   - an instalment plan   -> the due date of the first instalment not yet fully paid
//                             (Payment.installments, else the old-student dueTimeline)
//   - otherwise            -> the first submission
// Stage by days since the clock start: 0-14 none, 15-29 yellow, 30-44 orange, 45+ red (a restored admission is red).
// It is cancelled automatically at day 50 (day 20 after a restore).
// Only admissions FIRST SUBMITTED ON OR AFTER THE START DATE (1 Nov 2026) are on the timeline at all — and so under
// auto-cancel, the cancel list and the Accountant's "Cancel These Admissions". Older ones are left as they were.
// (TIMELINE_FROM can set a different timeline start; admissions on the timeline but before AUTO_CANCEL_FROM are
// flagged after day 50 for a manual decision instead of being cancelled.)
const Student = require('../models/Student');
const Payment = require('../models/Payment');
require('../models/Center');      // registered here so populate('center') also works outside the API (job / scripts)
require('../models/Counselor');   // same for populate('counselor')

// universityWait: a cancelled admission waits this many days (it can still be restored), then goes to the Accountant's
// "Cancel These Admissions" tab to be cancelled at the university
const TIMELINE_DAYS = { yellow: 15, orange: 30, red: 45, cancel: 50, restoreGrace: 20, universityWait: 5 };
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 86400000;
const istDay = d => Math.floor((new Date(d).getTime() + IST_OFFSET_MS) / DAY_MS);

// Auto-cancel applies only to admissions first submitted on or after this date (IST).
// Change it with AUTO_CANCEL_FROM=YYYY-MM-DD in .env.
const AUTO_CANCEL_FROM_DEFAULT = '2026-11-01';
function autoCancelFrom() {
  const fromEnv = new Date(`${String(process.env.AUTO_CANCEL_FROM || '').trim()}T00:00:00+05:30`);
  return Number.isNaN(fromEnv.getTime()) ? new Date(`${AUTO_CANCEL_FROM_DEFAULT}T00:00:00+05:30`) : fromEnv;
}

// The timeline starts with admissions first submitted on or after this date (IST): TIMELINE_FROM=YYYY-MM-DD in .env,
// else the auto-cancel start date
function timelineFrom() {
  const fromEnv = new Date(`${String(process.env.TIMELINE_FROM || '').trim()}T00:00:00+05:30`);
  return Number.isNaN(fromEnv.getTime()) ? autoCancelFrom() : fromEnv;
}
// Query part: has a submission on/after the start (the first one is checked with onTimeline)
const submittedSince = (from = timelineFrom()) => ({ statusHistory: { $elemMatch: { status: 'Submitted', at: { $gte: from } } } });
// An admission belongs to the timeline system: first submitted on or after the start (needs statusHistory)
function onTimeline(student, from = timelineFrom()) {
  const at = firstSubmittedAt(student);
  return !!at && at >= from;
}

// Admissions that can be on the timeline (and be auto-cancelled)
function timelineConditions(from = timelineFrom()) {
  return [
    submittedSince(from),
    // not started, closed, or rejected by the university (refund / adjustment path)
    { applicationStatus: { $nin: ['Draft', 'Cancelled', 'Rejected', 'University_Rejected'] } },
    { $nor: [{ applicationStatus: 'Accountant_Rejected', rejectedVia: 'university' }] },
  ];
}

function timelineStage(days) {
  if (days >= TIMELINE_DAYS.red) return 'red';
  if (days >= TIMELINE_DAYS.orange) return 'orange';
  if (days >= TIMELINE_DAYS.yellow) return 'yellow';
  return 'none';
}

function firstSubmittedAt(student) {
  const times = (student.statusHistory || [])
    .filter(h => h.status === 'Submitted' && h.at)
    .map(h => new Date(h.at).getTime());
  return times.length ? new Date(Math.min(...times)) : null;
}

// Due date of the first instalment that is not fully paid (null when there is no dated plan left to pay)
function firstUnpaidInstalmentDate(payment) {
  const plan = (payment?.installments || []).filter(r => Number(r.amount) > 0);
  const rows = plan.length ? plan : (payment?.dueTimeline || []).filter(r => Number(r.amount) > 0);
  const unpaid = rows
    .filter(r => r.paymentDate && Number(r.paidAmount || 0) < Number(r.amount))
    .sort((a, b) => new Date(a.paymentDate) - new Date(b.paymentDate));
  return unpaid[0]?.paymentDate || null;
}

function feeSummary(payment) {
  const netFee = Number(payment?.netFee || 0);
  const paid = Number(payment?.paidAmount || 0);
  const pending = (payment?.transactions || [])
    .filter(t => (t.type || 'Fee') === 'Fee' && !t.documentRef && ['pending_counselor', 'pending_accountant'].includes(t.verificationStatus))
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);
  return { feeSet: netFee > 0, netFee, paid, pending, due: Math.max(0, netFee - paid), fullyPaid: netFee > 0 && paid >= netFee };
}

// One timeline row, or null when the admission is not on the timeline (fully paid / never submitted)
function timelineRow(student, payment, today, cancelFrom, from) {
  const submittedAt = firstSubmittedAt(student);
  if (!submittedAt || submittedAt < from) return null;   // first submitted before the timeline start: not on it
  const fee = feeSummary(payment);
  if (fee.fullyPaid) return null;

  // Older admissions (before the auto-cancel start date) are never cancelled automatically
  const autoCancel = submittedAt >= cancelFrom;
  let basis = 'submission';
  let clockStart = submittedAt;
  let limit = TIMELINE_DAYS.cancel;
  if (autoCancel && student.restoredAt) {
    basis = 'restore'; clockStart = student.restoredAt; limit = TIMELINE_DAYS.restoreGrace;
  } else {
    const instalmentDue = firstUnpaidInstalmentDate(payment);
    if (instalmentDue) { basis = 'instalment'; clockStart = instalmentDue; }
  }
  const elapsed = today - istDay(clockStart);          // negative: the next instalment is not due yet
  const days = Math.max(0, elapsed);
  const daysLeft = limit - elapsed;
  return {
    _id: student._id,
    name: student.name,
    phone: student.phone || '',
    courseName: student.courseName || '',
    courseYear: student.courseYear || '',
    applicationStatus: student.applicationStatus,
    enrollmentNumber: student.enrollmentNumber || '',
    center: student.center || null,
    counselor: student.counselor || null,
    submittedAt,
    basis,
    clockStart,
    upcoming: elapsed < 0,
    days,
    daysLeft,
    stage: basis === 'restore' ? 'red' : timelineStage(days),
    autoCancel,
    overdue: daysLeft <= 0,                  // past the limit
    cancelDue: autoCancel && daysLeft <= 0,  // the job cancels it
    // still not cancelled universityWait days past the limit (an older admission the job does not cancel): it is on
    // the Accountant's "Cancel These Admissions" tab, who cancels it here and at the university
    withAccountant: daysLeft <= -TIMELINE_DAYS.universityWait,
    toAccountantAt: new Date((istDay(clockStart) + limit + TIMELINE_DAYS.universityWait) * DAY_MS - IST_OFFSET_MS),
    // on the cancel list (a counselor marked it; Admin cancels it)
    cancelList: student.cancelListedAt ? { at: student.cancelListedAt, by: student.cancelListedBy || null, reason: student.cancelListReason || '' } : null,
    ...fee,
  };
}

// Timeline rows for the students matching `conditions` (role scope, centre filter...), oldest first
async function buildTimeline(conditions = [], now = new Date()) {
  const from = timelineFrom();
  const students = await Student.find({ $and: [...conditions, ...timelineConditions(from)] })
    .select('name phone courseName courseYear applicationStatus enrollmentNumber center counselor statusHistory restoredAt cancelListedAt cancelListedBy cancelListReason')
    .populate('center', 'name city')
    .populate('counselor', 'name')
    .populate('cancelListedBy', 'name role')
    .lean();
  const payments = await Payment.find({ student: { $in: students.map(s => s._id) } })
    .select('student netFee paidAmount installments dueTimeline transactions.amount transactions.type transactions.documentRef transactions.verificationStatus')
    .lean();
  const paymentOf = new Map(payments.map(p => [String(p.student), p]));
  const today = istDay(now);
  const cancelFrom = autoCancelFrom();
  return students
    .map(s => timelineRow(s, paymentOf.get(String(s._id)), today, cancelFrom, from))
    .filter(Boolean)
    .sort((a, b) => a.daysLeft - b.daysLeft || b.days - a.days);
}

// When a cancelled admission goes to the Accountant (start of the IST day, universityWait days after the cancel)
function toAccountantAt(cancelledAt) {
  return cancelledAt ? new Date((istDay(cancelledAt) + TIMELINE_DAYS.universityWait) * DAY_MS - IST_OFFSET_MS) : null;
}
// Admissions cancelled before this moment have waited long enough: cancelledAt < universityCancelCutoff(now)
function universityCancelCutoff(now = new Date()) {
  return new Date((istDay(now) - TIMELINE_DAYS.universityWait + 1) * DAY_MS - IST_OFFSET_MS);
}

module.exports = { TIMELINE_DAYS, buildTimeline, feeSummary, firstSubmittedAt, autoCancelFrom, timelineFrom, submittedSince, onTimeline, toAccountantAt, universityCancelCutoff };
