// The PhD Coordinator's work on a PhD admission (every centre):
//  1. checks a submitted admission (details, payment screenshot, documents PDF, PhD Work when asked)
//     and either sends it back to the centre with a reason or sends it on to the PhD Accountant
//  2. after that, makes the scholar's work and payment timeline (utils/phdTimeline.js)
// Lists: the timeline page (scholars under the phase they are in) and the PhD Work asked for after admission.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const User = require('../models/User');
const { audit, notify, notifyRole } = require('../utils/helpers');
const { phdFees, phdWorkText } = require('../utils/phdWork');
const { PHD_TIMELINE_STATUSES, buildPhdTimeline, phdTimelineNow } = require('../utils/phdTimeline');
const { view, fullScholar } = require('./phd.controller');

const fail = (status, message) => Object.assign(new Error(message), { status });
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);

async function loadScholar(req) {
  const scholar = mongoose.isValidObjectId(req.params.id) ? await PhdScholar.findById(req.params.id) : null;
  if (!scholar || scholar.status === 'Draft') throw fail(404, 'PhD scholar not found');   // a draft is the centre's own
  return scholar;
}
function pushHistory(scholar, user, note) {
  scholar.statusHistory.push({ status: scholar.status, note, changedBy: user._id, role: user.role, at: new Date() });
}
// the centre's own logins are told what happened to their scholar
async function tellCentre(scholar, message) {
  const users = await User.find({ role: 'Center', centerId: scholar.center, isActive: true }).select('_id').lean();
  if (users.length) await notify(users.map(u => u._id), { message, type: 'general', role: 'Center' });
}
async function done(res, scholar) { res.json(view(await fullScholar(scholar._id))); }

// ── POST /api/phd/scholars/:id/send-back { reason } — something is wrong: back to the centre to correct ──
exports.sendBack = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status !== 'Submitted') throw fail(400, 'Only an admission waiting for your check can be sent back');
  const reason = str(req.body?.reason);
  if (reason.length < 3) throw fail(400, 'Write what the centre has to correct');
  scholar.status = 'Changes_Requested';
  scholar.changesRequested = reason;
  pushHistory(scholar, req.user, `Sent back to the centre: ${reason}`);
  await scholar.save();
  await audit('phd_sent_back', 'PhdScholar', scholar._id, req.user, { reason }, `PhD scholar ${scholar.name} sent back to the centre`);
  await tellCentre(scholar, `PhD admission of ${scholar.name} is sent back to you to correct: ${reason}`);
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/send-to-accountant { checks } — everything checked: on to the PhD Accountant ──
exports.sendToAccountant = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status !== 'Submitted') throw fail(400, 'Only an admission waiting for your check can be sent to the PhD Accountant');
  const checks = req.body?.checks || {};
  const needed = ['details', 'payment', 'documents', ...(scholar.phdWork?.selected ? ['phdWork'] : [])];
  if (!needed.every(key => checks[key] === true)) throw fail(400, 'Tick every part after you check it, then send');
  scholar.status = 'With_Accountant';
  scholar.coordinatorCheck = { by: req.user._id, at: new Date() };
  pushHistory(scholar, req.user, 'Checked by the PhD Coordinator and sent to the PhD Accountant');
  await scholar.save();
  await audit('phd_sent_to_accountant', 'PhdScholar', scholar._id, req.user, {}, `PhD scholar ${scholar.name} checked and sent to the PhD Accountant`);
  await tellCentre(scholar, `PhD admission of ${scholar.name} is checked by the PhD Coordinator and sent to the PhD Accountant.`);
  await notifyRole('PhdAccountant', { message: `PhD admission of ${scholar.name} is sent to you by the PhD Coordinator. Open PhD Accounts to check the details and the payment.`, type: 'general' });
  await done(res, scholar);
});

// ── PUT /api/phd/scholars/:id/timeline { startDate, phaseDays, phases: [{ documents, amount }] x4 } ──
exports.saveTimeline = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (!PHD_TIMELINE_STATUSES.includes(scholar.status)) {
    throw fail(400, scholar.status === 'Cancelled' ? 'This admission is cancelled' : 'Send the admission to the PhD Accountant first, then make its timeline');
  }
  const first = !scholar.timeline?.startDate;
  const built = buildPhdTimeline(req.body);
  scholar.timeline = {
    ...built,
    madeBy: first ? req.user._id : scholar.timeline.madeBy, madeAt: first ? new Date() : scholar.timeline.madeAt,
    updatedBy: req.user._id, updatedAt: new Date(),
  };
  pushHistory(scholar, req.user, first ? `Work and timeline made: 4 phases of ${built.phaseDays} days` : `Work and timeline changed: 4 phases of ${built.phaseDays} days`);
  await scholar.save();
  await audit('phd_timeline_saved', 'PhdScholar', scholar._id, req.user, { phaseDays: built.phaseDays, first }, `Work and timeline ${first ? 'made' : 'changed'} for PhD scholar ${scholar.name}`);
  if (first) await tellCentre(scholar, `The work and payment timeline of PhD scholar ${scholar.name} is made. Open the scholar to see the 4 phases.`);
  await done(res, scholar);
});

const LIGHT = 'name phone subject universityName session status center admissionFee phdWork payments.amount payments.status submittedAt timeline cancelledAt cancelReason autoCancelled holdReason';
const light = s => {
  const { payments, ...rest } = s;
  const waitingPayments = (payments || []).filter(p => p.status === 'pending').length;   // still to be checked by the PhD Accountant
  return { ...rest, fees: phdFees(s), waitingPayments, phdWorkText: phdWorkText(s.phdWork), timelineNow: phdTimelineNow(s.timeline) };
};

// ── GET /api/phd/timeline — the timeline page: every scholar with a timeline, plus who still needs one ──
exports.timeline = asyncHandler(async (_req, res) => {
  const [withTimeline, waiting, cancelled] = await Promise.all([
    PhdScholar.find({ status: { $in: PHD_TIMELINE_STATUSES }, 'timeline.startDate': { $exists: true } }).select(LIGHT).populate('center', 'name city').sort({ 'timeline.cancelOn': 1 }).lean(),
    PhdScholar.find({ status: { $in: PHD_TIMELINE_STATUSES }, 'timeline.startDate': { $exists: false } }).select(LIGHT).populate('center', 'name city').sort({ submittedAt: 1 }).lean(),
    PhdScholar.find({ status: 'Cancelled', autoCancelled: true }).select(LIGHT).populate('center', 'name city').sort({ cancelledAt: -1 }).limit(200).lean(),
  ]);
  res.json({ rows: withTimeline.map(light), waiting: waiting.map(light), cancelled: cancelled.map(light) });
});

// ── GET /api/phd/students — PhD Students: every scholar the coordinator has checked and sent on ──
// A request becomes a student the moment it is sent to the PhD Accountant, and stays in the list when it is cancelled later.
exports.students = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find({ $or: [
    { status: { $in: PHD_TIMELINE_STATUSES } },
    { status: 'Cancelled', $or: [{ 'coordinatorCheck.at': { $exists: true } }, { statusBeforeCancel: { $in: PHD_TIMELINE_STATUSES } }] },
  ] })
    .select(LIGHT + ' enrollmentNumber coordinatorCheck.at accountantCheck.at')
    .populate('center', 'name city')
    .sort({ 'coordinatorCheck.at': -1, submittedAt: -1 })
    .lean();
  res.json(rows.map(light));
});

// ── GET /api/phd/work-requests — PhD Work asked for after the admission (not with it) ──
exports.workRequests = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find({ status: { $ne: 'Draft' }, 'phdWork.selected': true, 'phdWork.appliedWith': 'later' })
    .select(LIGHT + ' enrollmentNumber')
    .populate('center', 'name city')
    .sort({ 'phdWork.appliedAt': -1 })
    .lean();
  res.json(rows.map(light));
});
