// The PhD Coordinator's work on a PhD admission (every centre):
//  1. checks a submitted admission (details, payment screenshot, documents PDF)
//     and either sends it back to the centre with a reason or sends it on to the PhD Accountant
//  2. before sending makes the admission's timeline and, when Research Work is asked for, the Research Work's own (utils/phdTimeline.js)
// Lists: the timeline page (scholars under the phase they are in) and the Research Work asked for after admission.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const User = require('../models/User');
const { audit, notify, notifyRole } = require('../utils/helpers');
const { cleanPhdWork, phdFees, phdWorkStage, phdWorkCameBack, PHD_WORK_FORWARDED } = require('../utils/phdWork');
const { PHD_TIMELINE_STATUSES, PHD_MAKE_TIMELINE, buildPhdTimeline, phdTimelines, istDay } = require('../utils/phdTimeline');
const { phdWorkTfProblem, phdPaymentPlace, phdWithAccountant } = require('../utils/phdPayments');
const { centreText } = require('../utils/phdCentreView');
const { phdReportNames, phdReportStage, phdReportToFix } = require('../utils/phdReports');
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
  if (users.length) await notify(users.map(u => u._id), { message: centreText(message), type: 'general', role: 'Center' });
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

// what is sent on takes its payments with it: none of them waits for the coordinator any more
function sendPaymentsAlong(scholar, purpose) {
  for (const p of scholar.payments) if ((p.purpose === 'work' ? 'work' : 'admission') === purpose) p.withCoordinator = undefined;
}

// ── POST /api/phd/scholars/:id/payments/:payId/send — one payment of the centre: on to the PhD Accountant to verify ──
exports.sendPayment = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  const payment = mongoose.isValidObjectId(req.params.payId) ? scholar.payments.id(req.params.payId) : null;
  if (!payment) throw fail(404, 'Payment not found');
  if (payment.status !== 'pending') throw fail(400, `This payment is already ${payment.status}`);
  const place = phdPaymentPlace(payment, scholar);
  if (place === 'accountant') throw fail(400, 'This payment is already sent to the PhD Accountant');
  if (place === 'centre') throw fail(400, 'It is with the centre to correct. You can send the payment after the centre sends it again.');
  const work = payment.purpose === 'work';
  const amount = `₹${payment.amount.toLocaleString('en-IN')}`;
  const note = `${work ? 'Research Work payment' : 'Payment'} of ${amount} checked by the PhD Coordinator and sent to the PhD Accountant`;
  const saved = await PhdScholar.updateOne(   // once, also when it is pressed twice
    { _id: scholar._id, status: scholar.status, payments: { $elemMatch: { _id: payment._id, status: 'pending', sentAt: null } } },
    {
      $set: { 'payments.$.sentAt': new Date(), 'payments.$.sentBy': req.user._id },
      $unset: { 'payments.$.withCoordinator': 1 },
      $push: { statusHistory: { status: scholar.status, note, changedBy: req.user._id, role: req.user.role, at: new Date() } },
    },
  );
  if (!saved.modifiedCount) throw fail(409, 'This payment was changed just now. Refresh and try again.');
  await audit('phd_payment_sent_to_accountant', 'PhdScholar', scholar._id, req.user, { amount: payment.amount, utrRef: payment.utrRef, purpose: payment.purpose }, `${scholar.name}: ${note}`);
  await notifyRole('PhdAccountant', { message: `A ${work ? 'Research Work' : 'PhD'} payment of ${amount} for ${scholar.name} is sent to you by the PhD Coordinator. Open ${work ? 'Research Work Payments' : 'PhD Payments'} to check it.`, type: 'general' });
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/send-to-accountant { checks } — everything checked: on to the PhD Accountant ──
exports.sendToAccountant = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status !== 'Submitted') throw fail(400, 'Only an admission waiting for your check can be sent to the PhD Accountant');
  const checks = req.body?.checks || {};
  const needed = ['details', 'payment', 'documents'];   // Research Work is not part of this check: it is handled apart
  if (!needed.every(key => checks[key] === true)) throw fail(400, 'Tick every part after you check it, then send');
  if (!scholar.timeline?.startDate) throw fail(400, 'Make the admission timeline first, then send it to the PhD Accountant');
  // an unpaid admission whose cancel day is here would be cancelled as soon as it is sent on (jobs/autoCancelPhd.js)
  if (scholar.timeline.cancelOn && istDay(scholar.timeline.cancelOn) <= istDay(new Date()) && phdFees(scholar).due > 0) {
    throw fail(400, 'The dates of the admission timeline are over. Change the timeline first, then send it.');
  }
  scholar.status = 'With_Accountant';
  scholar.coordinatorCheck = { by: req.user._id, at: new Date() };
  sendPaymentsAlong(scholar, 'admission');
  pushHistory(scholar, req.user, 'Checked by the PhD Coordinator and sent to the PhD Accountant');
  await scholar.save();
  await audit('phd_sent_to_accountant', 'PhdScholar', scholar._id, req.user, {}, `PhD scholar ${scholar.name} checked and sent to the PhD Accountant`);
  await tellCentre(scholar, `PhD admission of ${scholar.name} is checked by the PhD Coordinator and sent to the PhD Accountant.`);
  await notifyRole('PhdAccountant', { message: `PhD admission of ${scholar.name} is sent to you by the PhD Coordinator. Open PhD Admissions to check the details and the payment.`, type: 'general' });
  await done(res, scholar);
});

// ── PUT /api/phd/scholars/:id/faculty { faculty } — "Faculty of Registration" of the Entrance Exam Form, left empty by the centre ──
exports.saveFaculty = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status === 'Cancelled') throw fail(400, 'This admission is cancelled');
  const faculty = str(req.body?.faculty, 120);
  if (!faculty) throw fail(400, 'Write the faculty of registration');
  const { registrationMode } = req.body;
  if (registrationMode !== undefined) {
    if (!['Full-Time', 'Part-Time'].includes(registrationMode)) throw fail(400, 'Select a registration mode');
    scholar.registrationMode = registrationMode;
  }
  scholar.set('entranceForm.faculty', faculty);
  await scholar.save();
  await audit('phd_faculty_saved', 'PhdScholar', scholar._id, req.user, { faculty, registrationMode }, 'Registration details saved for ' + scholar.name);
  await done(res, scholar);
});

// ── GET /api/phd/enrollment-alerts — the enrollments this coordinator has not pressed OK on (the popup) ──
// A number the university gave before this login was made is not shown.
exports.enrollmentAlerts = asyncHandler(async (req, res) => {
  const rows = await PhdScholar.find({ status: 'Enrolled', enrollmentNumber: { $nin: [null, ''] }, 'enrollment.at': { $gte: req.user.createdAt || new Date(0) }, 'enrollment.seenBy': { $ne: req.user._id } })
    .select('name subject enrollmentNumber enrollment.at enrollment.correctedAt center').populate('center', 'name city').sort({ 'enrollment.at': 1 }).limit(50).lean();
  res.json(rows.map(s => ({ _id: s._id, name: s.name, subject: s.subject, centre: [s.center?.name, s.center?.city].filter(Boolean).join(', '), enrollmentNumber: s.enrollmentNumber, at: s.enrollment.correctedAt || s.enrollment.at, corrected: !!s.enrollment.correctedAt })));
});

// ── POST /api/phd/enrollment-alerts/seen { items: [{ id, enrollmentNumber }] } — OK pressed: not shown to this login again ──
// (the number is part of it: a number corrected after the popup opened is shown again)
exports.enrollmentAlertsSeen = asyncHandler(async (req, res) => {
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).filter(i => mongoose.isValidObjectId(i?.id) && typeof i.enrollmentNumber === 'string').slice(0, 100);
  if (items.length) {
    await PhdScholar.bulkWrite(items.map(i => ({ updateOne: { filter: { _id: i.id, status: 'Enrolled', enrollmentNumber: i.enrollmentNumber }, update: { $addToSet: { 'enrollment.seenBy': req.user._id } } } })));
  }
  res.json({ ok: true });
});

// a timeline is made while the coordinator checks the admission (it is sent on only with its timeline), or changed later
function canMakeTimeline(scholar) {
  if (PHD_MAKE_TIMELINE.includes(scholar.status)) return;
  throw fail(400, scholar.status === 'Cancelled' ? 'This admission is cancelled' : 'This admission is with the centre to correct');
}

// ── PUT /api/phd/scholars/:id/timeline { startDate, phaseDays } — 4 phases of these days ──
exports.saveTimeline = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  canMakeTimeline(scholar);
  const first = !scholar.timeline?.startDate;
  const built = buildPhdTimeline(req.body);
  scholar.timeline = {
    ...built,
    madeBy: first ? req.user._id : scholar.timeline.madeBy, madeAt: first ? new Date() : scholar.timeline.madeAt,
    updatedBy: req.user._id, updatedAt: new Date(),
  };
  pushHistory(scholar, req.user, first ? `Admission timeline made: 4 phases of ${built.phaseDays} days` : `Admission timeline changed: 4 phases of ${built.phaseDays} days`);
  await scholar.save();
  await audit('phd_timeline_saved', 'PhdScholar', scholar._id, req.user, { phaseDays: built.phaseDays, first }, `Admission timeline ${first ? 'made' : 'changed'} for PhD scholar ${scholar.name}`);
  if (first) await tellCentre(scholar, `The admission timeline of PhD scholar ${scholar.name} is made. Open the scholar to see the 4 phases.`);
  await done(res, scholar);
});

// ── The Research Work request (the centre's: a charge, a payment of it, and maybe an ORCID iD and a document) ──
// It comes to the PhD Coordinator, who sends it on to the PhD Accountant, sends it back to the centre with what to
// correct (the charge, more money …), or corrects the charge here. The centre may leave the ORCID iD empty: the
// coordinator then asks for it by phone and fills it; the request cannot be sent on without it and without its timeline.
function workRequest(scholar) {
  if (!scholar.phdWork?.selected) throw fail(400, 'Research Work is not asked for this scholar');
  if (scholar.status === 'Cancelled') throw fail(400, 'This admission is cancelled');
  if (phdWorkStage(scholar.phdWork) !== 'check') {
    throw fail(400, scholar.phdWork.status === 'Changes_Requested' ? 'This Research Work request is with the centre to correct' : 'This Research Work request is already sent to the PhD Accountant');
  }
  return scholar.phdWork;
}

// ── POST /api/phd/scholars/:id/phd-work/forward — checked: on to the PhD Accountant ──
exports.forwardWork = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  const work = workRequest(scholar);
  // the PhD Accountant gets a scholar only after the admission is sent on
  if (!PHD_TIMELINE_STATUSES.includes(scholar.status)) throw fail(400, 'Send the admission to the PhD Accountant first, then the Research Work');
  if (!work.orcidId) throw fail(400, 'Fill the ORCID iD first. The Research Work cannot be sent on without it.');
  if (!scholar.workTimeline?.startDate) throw fail(400, 'Make the Research Work timeline first, then send it to the PhD Accountant');
  work.status = 'With_Accountant';
  work.sentBackReason = '';
  work.forwardedAt = new Date();
  work.forwardedBy = req.user._id;
  scholar.set('phdWork.tf', undefined);   // it goes to the TF Panel only when the accountant sends it (again)
  sendPaymentsAlong(scholar, 'work');
  pushHistory(scholar, req.user, 'Research Work checked by the PhD Coordinator and sent to the PhD Accountant');
  await scholar.save();
  await audit('phd_work_forwarded', 'PhdScholar', scholar._id, req.user, { fee: work.fee, orcidId: work.orcidId }, `Research Work of PhD scholar ${scholar.name} sent to the PhD Accountant`);
  await tellCentre(scholar, `Research Work of ${scholar.name} is checked by the PhD Coordinator and sent to the PhD Accountant.`);
  await notifyRole('PhdAccountant', { message: `Research Work of ${scholar.name} is sent to you by the PhD Coordinator. Open Research Work to see its details and check its payment.`, type: 'general' });
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/phd-work/send-back { reason } — back to the centre to correct or to add money ──
exports.sendBackWork = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  const work = workRequest(scholar);
  const reason = str(req.body?.reason);
  if (reason.length < 3) throw fail(400, 'Write what the centre has to correct');
  work.status = 'Changes_Requested';
  work.sentBackReason = reason;
  pushHistory(scholar, req.user, `Research Work sent back to the centre: ${reason}`);
  await scholar.save();
  await audit('phd_work_sent_back', 'PhdScholar', scholar._id, req.user, { reason }, `Research Work of PhD scholar ${scholar.name} sent back to the centre`);
  await tellCentre(scholar, `Research Work of ${scholar.name} is sent back to you to correct: ${reason}`);
  await done(res, scholar);
});

// ── PUT /api/phd/scholars/:id/phd-work { fee?, orcidId? } — the coordinator fills the ORCID iD or corrects the request here ──
exports.editWork = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  const work = workRequest(scholar);
  const clean = cleanPhdWork({ selected: true, fee: 'fee' in (req.body || {}) ? req.body.fee : work.fee, orcidId: 'orcidId' in (req.body || {}) ? req.body.orcidId : work.orcidId }, { strict: true });
  const changes = [];
  if (clean.fee !== work.fee) changes.push(`charge ₹${work.fee} to ₹${clean.fee}`);
  if (clean.orcidId !== (work.orcidId || '')) changes.push(`ORCID iD ${work.orcidId || 'empty'} to ${clean.orcidId || 'empty'}`);
  if (changes.length) {
    // the centre left the ORCID iD empty and it is only filled now: that is not a correction
    const filled = !work.orcidId && clean.orcidId && changes.length === 1;
    const did = by => (filled ? `ORCID iD ${clean.orcidId} filled${by}` : `corrected${by}: ${changes.join(', ')}`);
    if (phdWorkCameBack(work)) work.status = 'Requested';   // it was sent on without an ORCID iD: the coordinator sends it again
    work.fee = clean.fee;
    work.orcidId = clean.orcidId;
    scholar.lastUpdatedBy = req.user._id;
    scholar.lastUpdatedAt = new Date();
    pushHistory(scholar, req.user, `Research Work${filled ? ':' : ''} ${did(' by the PhD Coordinator')}`);
    await scholar.save();
    await audit(filled ? 'phd_work_orcid_filled' : 'phd_work_corrected', 'PhdScholar', scholar._id, req.user, { changes }, `Research Work of PhD scholar ${scholar.name}${filled ? ':' : ''} ${did('')}`);
    await tellCentre(scholar, filled ? `The ORCID iD of ${scholar.name} for the Research Work is filled by the PhD Coordinator: ${clean.orcidId}.` : `Research Work of ${scholar.name} is corrected by the PhD Coordinator: ${changes.join(', ')}.`);
  }
  await done(res, scholar);
});

// ── PUT /api/phd/scholars/:id/work-timeline { startDate, phaseDays } — Research Work: 2 phases, apart from the admission ──
exports.saveWorkTimeline = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (!scholar.phdWork?.selected) throw fail(400, 'Research Work is not asked for this scholar');
  canMakeTimeline(scholar);
  const first = !scholar.workTimeline?.startDate;
  const built = buildPhdTimeline(req.body, { work: true });
  scholar.workTimeline = {
    ...built,
    madeBy: first ? req.user._id : scholar.workTimeline.madeBy, madeAt: first ? new Date() : scholar.workTimeline.madeAt,
    updatedBy: req.user._id, updatedAt: new Date(),
  };
  pushHistory(scholar, req.user, `Research Work timeline ${first ? 'made' : 'changed'}: 2 phases of ${built.phaseDays} days`);
  await scholar.save();
  await audit('phd_work_timeline_saved', 'PhdScholar', scholar._id, req.user, { phaseDays: built.phaseDays, first }, `Research Work timeline ${first ? 'made' : 'changed'} for PhD scholar ${scholar.name}`);
  if (first) await tellCentre(scholar, `The Research Work timeline of PhD scholar ${scholar.name} is made. Open the scholar to see the 2 phases.`);
  await done(res, scholar);
});

const LIGHT = 'name phone subject universityName session status center admissionFee phdWork reportRequests.items reportRequests.sentToTfAt reportRequests.payments.status reportRequests.payments.amount payments.amount payments.status payments.purpose payments.sentAt payments.withCoordinator submittedAt timeline workTimeline cancelledAt cancelReason autoCancelled holdReason enrollmentNumber coordinatorCheck.at accountantCheck.at';
const light = s => {
  const { payments, reportRequests, ...rest } = s;
  const reports = (reportRequests || []).map(r => ({ names: phdReportNames(r), stage: phdReportStage(r), toFix: phdReportToFix(r) }));   // Shodhganga and the periodic report
  const workStage = phdWorkStage(s.phdWork);
  // still to be checked by the PhD Accountant, and the Research Work payments among them (his Research Work page)
  const his = (payments || []).filter(p => p.status === 'pending' && phdWithAccountant(p, s));
  const waitingPayments = his.length;
  const workWaitingPayments = his.filter(p => p.purpose === 'work').length;
  const workToSend = !!s.phdWork?.selected && !phdWorkTfProblem(s);   // the accountant can send it to the TF Panel now
  return { ...rest, reports, fees: phdFees(s), waitingPayments, workWaitingPayments, workToSend, workStage, ...phdTimelines(s) };
};

// ── GET /api/phd/timeline — the timeline page: every scholar with a timeline, plus who still needs one ──
// work: the same for the Research Work timelines, which are apart from the admission timelines
exports.timeline = asyncHandler(async (_req, res) => {
  const work = { status: { $in: PHD_MAKE_TIMELINE }, 'phdWork.selected': true };
  const [withTimeline, waiting, cancelled, workRows, workWaiting] = await Promise.all([
    PhdScholar.find({ status: { $in: PHD_MAKE_TIMELINE }, 'timeline.startDate': { $exists: true } }).select(LIGHT).populate('center', 'name city').sort({ 'timeline.cancelOn': 1 }).lean(),
    PhdScholar.find({ status: { $in: PHD_MAKE_TIMELINE }, 'timeline.startDate': { $exists: false } }).select(LIGHT).populate('center', 'name city').sort({ submittedAt: 1 }).lean(),
    PhdScholar.find({ status: 'Cancelled', autoCancelled: true }).select(LIGHT).populate('center', 'name city').sort({ cancelledAt: -1 }).limit(200).lean(),
    PhdScholar.find({ ...work, 'workTimeline.startDate': { $exists: true } }).select(LIGHT).populate('center', 'name city').sort({ 'workTimeline.startDate': 1 }).lean(),
    PhdScholar.find({ ...work, 'workTimeline.startDate': { $exists: false } }).select(LIGHT).populate('center', 'name city').sort({ 'phdWork.appliedAt': 1 }).lean(),
  ]);
  res.json({ rows: withTimeline.map(light), waiting: waiting.map(light), cancelled: cancelled.map(light), work: { rows: workRows.map(light), waiting: workWaiting.map(light) } });
});

// ── GET /api/phd/students — PhD Students: every scholar the coordinator has checked and sent on ──
// A request becomes a student the moment it is sent to the PhD Accountant, and stays in the list when it is cancelled later.
exports.students = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find({ $or: [
    { status: { $in: PHD_TIMELINE_STATUSES } },
    { status: 'Cancelled', $or: [{ 'coordinatorCheck.at': { $exists: true } }, { statusBeforeCancel: { $in: PHD_TIMELINE_STATUSES } }] },
  ] })
    .select(LIGHT)
    .populate('center', 'name city')
    .sort({ 'coordinatorCheck.at': -1, submittedAt: -1 })
    .lean();
  res.json(rows.map(light));
});

// ── GET /api/phd/work-requests — every scholar Research Work is asked for: with the admission or applied later ──
// The PhD Accountant gets the requests the coordinator checked and sent on, not the ones still being checked or corrected.
exports.workRequests = asyncHandler(async (req, res) => {
  const sentOn = req.user.role === 'PhdAccountant' ? PHD_WORK_FORWARDED : {};
  const rows = await PhdScholar.find({ status: { $ne: 'Draft' }, 'phdWork.selected': true, ...sentOn })
    .select(LIGHT)
    .populate('center', 'name city')
    .sort({ 'phdWork.appliedAt': -1 })
    .lean();
  res.json(rows.map(light));
});
