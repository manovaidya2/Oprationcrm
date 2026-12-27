// Cancels a PhD admission automatically 5 days after its last timeline phase ends, when the fee is still not complete
// (utils/phdTimeline.js). A payment waiting for the PhD team's check counts as paid; a rejected one does not.
// Runs when the server starts and then every hour. AUTO_CANCEL_ADMISSIONS=off in .env stops it too.
const PhdScholar = require('../models/PhdScholar');
const User = require('../models/User');
const { notify, notifyRole } = require('../utils/helpers');
const { phdFees } = require('../utils/phdWork');
const { PHD_TIMELINE_STATUSES, PHD_CANCEL_AFTER_DAYS, istDay } = require('../utils/phdTimeline');

const EVERY_MS = 60 * 60 * 1000;
const rupee = n => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;

async function runPhdAutoCancel(now = new Date()) {
  const today = istDay(now);
  const due = await PhdScholar.find({ status: { $in: PHD_TIMELINE_STATUSES }, 'timeline.cancelOn': { $lte: now } })
    .select('name center status admissionFee phdWork payments.amount payments.status payments.purpose timeline.cancelOn').lean();
  const cancelled = [];
  for (const s of due) {
    if (istDay(s.timeline.cancelOn) > today) continue;
    const fees = phdFees(s);
    if (!(fees.due > 0)) continue;   // the fee is complete: nothing to cancel
    const reason = `Cancelled automatically: ${rupee(fees.due)} of the fee was not paid within ${PHD_CANCEL_AFTER_DAYS} days after the last phase.`;
    const done = await PhdScholar.updateOne(
      { _id: s._id, status: s.status },   // not if someone changed it meanwhile
      {
        $set: { status: 'Cancelled', autoCancelled: true, cancelledAt: now, statusBeforeCancel: s.status, cancelReason: reason },
        $push: { statusHistory: { status: 'Cancelled', note: reason, role: 'System', at: now } },
      },
    );
    if (!done.modifiedCount) continue;
    cancelled.push(s);
    const users = await User.find({ role: 'Center', centerId: s.center, isActive: true }).select('_id').lean();
    if (users.length) await notify(users.map(u => u._id), { message: `PhD admission of ${s.name} is cancelled automatically: ${rupee(fees.due)} of the fee was not paid in time.`, type: 'general', role: 'Center' });
  }
  if (cancelled.length) {
    const names = cancelled.map(s => s.name);
    const list = names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
    await notifyRole(['PhdCoordinator', 'PhdAccountant', 'Admin'], { message: `${names.length} PhD admission${names.length === 1 ? '' : 's'} cancelled automatically (fee not complete): ${list}.`, type: 'general' });
  }
  return { cancelled };
}

function startPhdAutoCancelJob() {
  if (String(process.env.AUTO_CANCEL_ADMISSIONS || '').toLowerCase() === 'off') {
    console.log('Auto-cancel of unpaid PhD admissions is OFF (AUTO_CANCEL_ADMISSIONS=off)');
    return;
  }
  const run = () => runPhdAutoCancel()
    .then(({ cancelled }) => { if (cancelled.length) console.log(`Auto-cancelled ${cancelled.length} unpaid PhD admission(s)`); })
    .catch(e => console.error('PhD auto-cancel failed:', e));
  run();
  setInterval(run, EVERY_MS);
}

module.exports = { runPhdAutoCancel, startPhdAutoCancelJob };
