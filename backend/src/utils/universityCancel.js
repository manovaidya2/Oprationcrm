// "Cancel These Admissions" (Accountant / Admin): admissions to cancel at the university.
//  - cancelled here for late payment (by the auto-cancel job, or by Admin from the cancel list) — after a wait of
//    TIMELINE_DAYS.universityWait days, in which a counselor can still restore them
//  - older admissions the job does not cancel, still not paid universityWait days past their cancel day — marking
//    them cancels them here too, as Admin's cancel does
// Marking is permanent: the admission can no longer be restored (Undo is for a university that starts it again).
const Student = require('../models/Student');
const User    = require('../models/User');
const { buildTimeline, TIMELINE_DAYS, toAccountantAt, universityCancelCutoff, timelineFrom, submittedSince, onTimeline } = require('./admissionTimeline');
const { audit, notify, centreCounselorUserIds } = require('./helpers');

const LATE_CANCELLED = { applicationStatus: 'Cancelled', autoCancelled: true };
const fmtDay = d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

// What is due now and what is still waiting — only admissions of the timeline (first submitted from its start)
async function universityCancelDue(now = new Date()) {
  const cutoff = universityCancelCutoff(now);
  const from = timelineFrom();
  const [late, rows] = await Promise.all([
    Student.find({ ...LATE_CANCELLED, ...submittedSince(from) }).select('_id name cancelledAt universityCancelled statusHistory').lean(),
    buildTimeline([], now),
  ]);
  const mine = late.filter(s => onTimeline(s, from));
  const open = mine.filter(s => !s.universityCancelled);
  const cancelled = open.filter(s => s.cancelledAt && s.cancelledAt < cutoff).map(({ _id, name, cancelledAt }) => ({ _id, name, cancelledAt }));
  const doneIds = mine.filter(s => s.universityCancelled).map(s => s._id);
  const active = rows.filter(r => r.withAccountant);
  const waiting = open.length - cancelled.length + rows.filter(r => r.overdue && !r.withAccountant).length;
  return { cancelled, active, waiting, done: doneIds.length, doneIds, pending: cancelled.length + active.length };
}

// Mark one admission cancelled at the university; returns an error text, or null when done.
// `tell(row)` collects an admission that was still active here (its centre and counselors are told after the batch).
async function cancelAtUniversity(id, user, note = '', now = new Date(), tell = () => {}) {
  if (!/^[a-f\d]{24}$/i.test(String(id))) return 'Student not found';
  const s = await Student.findById(id).select('name applicationStatus autoCancelled cancelledAt universityCancelled rejectionReason statusHistory').lean();
  if (!s) return 'Student not found';
  if (!onTimeline(s)) return `Not on the Admission Timeline — submitted before ${fmtDay(timelineFrom())}`;
  if (s.universityCancelled) return 'Already marked as cancelled at the university';
  const by = user.role === 'Admin' ? 'Admin' : 'the Accountant';
  const uniNote = note ? `Cancelled at the university — ${note}` : 'Cancelled at the university';

  if (s.applicationStatus === 'Cancelled') {
    if (!s.autoCancelled) return 'Not an admission cancelled for late payment';
    if (!s.cancelledAt || s.cancelledAt >= universityCancelCutoff(now)) {
      return `Still in its ${TIMELINE_DAYS.universityWait}-day wait — it comes to the Accountant on ${fmtDay(toAccountantAt(s.cancelledAt || now))}`;
    }
    const result = await Student.updateOne({ _id: s._id, applicationStatus: 'Cancelled', universityCancelled: { $ne: true } }, {
      $set: { universityCancelled: true, universityCancelledAt: now, universityCancelledBy: user._id, universityCancelNote: note },
      $push: { statusHistory: { status: 'University_Cancel_Confirmed', note: uniNote, changedBy: user._id, role: user.role, at: now } },
    });
    if (!result.modifiedCount) return 'Already marked as cancelled at the university';
    await audit('university_cancel_confirmed', 'Student', s._id, user, { note }, `${s.name} confirmed cancelled at the university`);
    return null;
  }

  // still active here: an older admission past its cancel day and the wait — cancel it here too
  const [row] = await buildTimeline([{ _id: s._id }], now);
  if (!row) return 'Not on the Admission Timeline (fully paid, or not submitted)';
  if (!row.withAccountant) {
    return row.overdue
      ? `Still in its ${TIMELINE_DAYS.universityWait}-day wait — it comes to the Accountant on ${fmtDay(row.toAccountantAt)}`
      : `Not due — day ${row.days} of the course fee timeline`;
  }
  const reason = `Cancelled by ${by} — cancelled at the university, course fee not fully paid (day ${row.days})${note ? `: ${note}` : ''}`;
  const result = await Student.updateOne({ _id: s._id, applicationStatus: row.applicationStatus }, {
    $set: {
      applicationStatus: 'Cancelled', autoCancelled: true, cancelledAt: now,
      statusBeforeCancel: row.applicationStatus, reasonBeforeCancel: s.rejectionReason || '', rejectionReason: reason,
      universityCancelled: true, universityCancelledAt: now, universityCancelledBy: user._id, universityCancelNote: note,
    },
    $unset: { cancelListedAt: 1, cancelListedBy: 1, cancelListReason: 1 },
    $push: { statusHistory: { $each: [
      { status: 'Cancelled', note: reason, changedBy: user._id, role: user.role, at: now },
      { status: 'University_Cancel_Confirmed', note: uniNote, changedBy: user._id, role: user.role, at: now },
    ] } },
  });
  if (!result.modifiedCount) return 'Changed meanwhile — reload';
  await audit('admission_cancelled_at_university', 'Student', s._id, user, { days: row.days, previousStatus: row.applicationStatus, note }, `${s.name}: ${reason}`);
  tell(row);
  return null;
}

// The centre logins and counselors of admissions that were cancelled here by the batch: one alert each
async function tellCancelled(rows, user) {
  const namesFor = new Map();
  for (const row of rows) {
    const centreId = row.center?._id || row.center;
    const centreUsers = await User.find({ role: 'Center', centerId: centreId, isActive: true }).select('_id').lean();
    const counselors = await centreCounselorUserIds({ counselorId: row.counselor?._id || row.counselor, centerId: centreId });
    [...centreUsers.map(u => u._id), ...counselors].forEach(uid => {
      const k = String(uid); if (!namesFor.has(k)) namesFor.set(k, []); namesFor.get(k).push(row.name);
    });
  }
  const by = user.role === 'Admin' ? 'Admin' : 'the Accountant';
  for (const [userId, names] of namesFor) {
    const list = names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
    await notify(userId, {
      message: `${names.length} admission${names.length === 1 ? '' : 's'} cancelled by ${by} (cancelled at the university) — course fee not paid: ${list}.`,
      type: 'application_rejected',
    });
  }
}

module.exports = { universityCancelDue, cancelAtUniversity, tellCancelled };
