// An admission cancelled for late payment does not stay cancelled once its course fee is fully paid (verified money):
// nobody has to add one more payment to restore it.
// Called after every save of a Payment (models/Payment.js), so the accountant's verification brings it back by itself,
// and by POST /students/:id/restore when nothing is left to pay (user = who pressed Restore).
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const User    = require('../models/User');
const { audit, notify, notifyCounselors } = require('./helpers');

// Returns { status } when the admission was restored, else null (not cancelled for late payment, cancelled at the
// university, settled, or the fee is not fully paid)
async function restoreFullyPaidAdmission(studentId, user = null) {
  const s = await Student.findOne({
    _id: studentId, applicationStatus: 'Cancelled', autoCancelled: true,
    universityCancelled: { $ne: true }, amountSettled: { $ne: true },
  }).select('name center counselor statusBeforeCancel reasonBeforeCancel').lean();
  if (!s) return null;
  const payment = await Payment.findOne({ student: s._id }).select('netFee paidAmount').lean();
  if (!payment || !(payment.netFee > 0) || payment.paidAmount < payment.netFee) return null;

  const now = new Date();
  const backTo = s.statusBeforeCancel || 'Submitted';
  const note = user
    ? 'Restored without a new payment: the course fee is fully paid and verified'
    : 'Restored automatically: the course fee is fully paid and verified';
  const result = await Student.updateOne({ _id: s._id, applicationStatus: 'Cancelled', autoCancelled: true }, {
    $set: {
      applicationStatus: backTo, autoCancelled: false, restoredAt: now, ...(user ? { restoredBy: user._id } : {}),
      rejectionReason: s.reasonBeforeCancel || '', settlementRequested: false, settlementForwardedToAccountant: false,
    },
    $inc: { restoreCount: 1 },
    $unset: { cancelledAt: 1, statusBeforeCancel: 1, reasonBeforeCancel: 1, ...(user ? {} : { restoredBy: 1 }) },
    $push: { statusHistory: { status: 'Restored', note, changedBy: user?._id, role: user?.role || 'System', at: now } },
  });
  if (!result.modifiedCount) return null;   // someone else restored it in the meantime

  await audit('admission_restored', 'Student', s._id, user || { role: 'System' },
    { backTo, fullyPaid: true, withoutPayment: true }, `${s.name} restored: course fee fully paid`);
  const message = `${s.name}'s admission is restored: the course fee is fully paid and verified.`;
  const centreUsers = await User.find({ role: 'Center', centerId: s.center, isActive: true }).select('_id').lean();
  if (centreUsers.length) await notify(centreUsers.map(u => u._id), { message, type: 'general', role: 'Center', studentId: s._id });
  await notifyCounselors({ counselorId: s.counselor, centerId: s.center }, { message, type: 'general', studentId: s._id });
  return { status: backTo };
}

module.exports = { restoreFullyPaidAdmission };
