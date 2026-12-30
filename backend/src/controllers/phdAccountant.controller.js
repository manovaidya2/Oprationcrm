// The PhD Accountant's work on a PhD admission the PhD Coordinator sent on (every centre):
//  1. checks every payment against its screenshot and PhD bank: verified or rejected (with a reason)
//  2. checks the details that go to the university, then decides:
//       (any answer of the centre's two forms that does not match can be corrected here first)
//       approve     → sent to the university
//       hold        → waits (with a reason) until the accountant takes the hold off
//       send back   → to the centre to correct; it comes again through the PhD Coordinator
//       cancel      → the admission is cancelled (with a reason)
//  3. Research Work: checks the payments of its charge, then sends the request to the TF Panel
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const User = require('../models/User');
const { audit, notify, notifyRole } = require('../utils/helpers');
const { formAnswers, formChanges, phdFormsState } = require('../utils/phdForms');
const { centreText } = require('../utils/phdCentreView');
const { view, fullScholar, applyForms, withUploads, readData, filesOf } = require('./phd.controller');

const { phdWithAccountant, phdWorkTfProblem } = require('../utils/phdPayments');
const fail = (status, message) => Object.assign(new Error(message), { status });
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const inr = n => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;

const WITH_ACCOUNTANT = ['With_Accountant', 'On_Hold'];              // waiting for the accountant's decision

async function loadScholar(req) {
  const scholar = mongoose.isValidObjectId(req.params.id) ? await PhdScholar.findById(req.params.id) : null;
  if (!scholar || scholar.status === 'Draft') throw fail(404, 'PhD scholar not found');   // a draft is the centre's own
  return scholar;
}
function pushHistory(scholar, user, note) {
  scholar.statusHistory.push({ status: scholar.status, note, changedBy: user._id, role: user.role, at: new Date() });
}
function needReason(req, message) {
  const reason = str(req.body?.reason);
  if (reason.length < 3) throw fail(400, message);
  return reason;
}
function mustBeWithAccountant(scholar) {
  if (!WITH_ACCOUNTANT.includes(scholar.status)) {
    throw fail(400, scholar.status === 'Submitted' ? 'The PhD Coordinator has not sent this admission to you yet' : 'This admission is not waiting for your decision');
  }
}
async function tellCentre(scholar, message) {
  const users = await User.find({ role: 'Center', centerId: scholar.center, isActive: true }).select('_id').lean();
  if (users.length) await notify(users.map(u => u._id), { message: centreText(message), type: 'general', role: 'Center' });
}
const tellCoordinators = message => notifyRole('PhdCoordinator', { message, type: 'general' });
async function done(res, scholar) { res.json(view(await fullScholar(scholar._id))); }

// ── POST /api/phd/scholars/:id/payments/:payId/check { decision: 'verified' | 'rejected' | 'pending', reason } ──
// 'pending' takes a check back (a wrong click), so the payment waits again.
exports.checkPayment = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  const payment = mongoose.isValidObjectId(req.params.payId) ? scholar.payments.id(req.params.payId) : null;
  if (!payment) throw fail(404, 'Payment not found');
  // it comes alone, or with its admission / Research Work request, when the coordinator sends it on
  if (!phdWithAccountant(payment, scholar)) throw fail(400, 'The PhD Coordinator has not sent this payment to you yet');
  const decision = req.body?.decision;
  if (!['verified', 'rejected', 'pending'].includes(decision)) throw fail(400, 'Choose verified or rejected');

  const what = payment.purpose === 'work' ? 'Research Work payment' : 'Payment';
  let note;
  if (decision === 'pending') {
    if (payment.status === 'pending') throw fail(400, 'This payment is not checked yet');
    // a rejected payment's UTR may have been entered again since: two live payments cannot carry one UTR
    const utr = str(payment.utrRef).toUpperCase();
    if (payment.status === 'rejected' && utr && scholar.payments.some(p => p !== payment && p.status !== 'rejected' && str(p.utrRef).toUpperCase() === utr)) {
      throw fail(400, 'This UTR / reference number is entered again in another payment of this scholar');
    }
    note = `Check taken back: ${payment.purpose === 'work' ? 'Research Work payment' : 'payment'} of ${inr(payment.amount)} (was ${payment.status}) waits again`;
    payment.status = 'pending';
    payment.statusNote = '';
    payment.verifiedBy = undefined;
    payment.verifiedAt = undefined;
  } else {
    if (payment.status !== 'pending') throw fail(400, `This payment is already ${payment.status}`);
    const reason = decision === 'rejected' ? needReason(req, 'Write why the payment is rejected') : '';
    payment.status = decision;
    payment.statusNote = reason;
    payment.verifiedBy = req.user._id;
    payment.verifiedAt = new Date();
    note = decision === 'verified'
      ? `${what} of ${inr(payment.amount)} verified (UTR ${payment.utrRef || 'not given'})`
      : `${what} of ${inr(payment.amount)} rejected: ${reason}`;
  }
  pushHistory(scholar, req.user, note);
  await scholar.save();
  await audit(`phd_payment_${decision === 'pending' ? 'check_undone' : decision}`, 'PhdScholar', scholar._id, req.user, { amount: payment.amount, utrRef: payment.utrRef }, `${scholar.name}: ${note}`);
  const named = payment.purpose === 'work' ? 'Research Work payment' : 'PhD payment';
  if (decision === 'verified') await tellCentre(scholar, `${named} of ${inr(payment.amount)} for ${scholar.name} is verified.`);
  if (decision === 'rejected') await tellCentre(scholar, `${named} of ${inr(payment.amount)} for ${scholar.name} is rejected: ${payment.statusNote}. Add the correct payment again.`);
  await done(res, scholar);
});

// ── PUT /api/phd/scholars/:id/forms { data, photo?, studentSignature?, guardianSignature? } ──
// The accountant corrects the centre's Application Form / Entrance Exam Form. What was changed is kept in the history.
exports.editForms = withUploads(async (req, res) => {
  const scholar = await loadScholar(req);
  if (!(req.user.adminAs && scholar.status !== 'Draft')) mustBeWithAccountant(scholar);   // Admin, working as the PhD Accountant, corrects the forms at any stage
  const missingNow = () => { const f = phdFormsState(scholar); return [...f.application.missing, ...f.entrance.missing]; };
  const before = formAnswers(scholar);
  const emptyBefore = new Set(missingNow().map(m => m.key));
  applyForms(scholar, readData(req), filesOf(req));
  if (!scholar.name) throw fail(400, "Student's name required");
  // an answer that was filled correctly cannot be left empty or wrong by a correction
  const spoiled = missingNow().filter(m => !emptyBefore.has(m.key)).map(m => m.label);
  if (spoiled.length) throw fail(400, `Fill correctly: ${spoiled.slice(0, 4).join(', ')}${spoiled.length > 4 ? ` and ${spoiled.length - 4} more` : ''}`);
  const changes = formChanges(before, formAnswers(scholar));
  if (changes.length) {
    const names = changes.map(c => c.name).join(', ');
    scholar.lastUpdatedBy = req.user._id;
    scholar.lastUpdatedAt = new Date();
    pushHistory(scholar, req.user, `Forms corrected by the PhD Accountant: ${names}`);
    await scholar.save();
    await audit('phd_forms_corrected', 'PhdScholar', scholar._id, req.user, { changes }, `Forms of PhD scholar ${scholar.name} corrected: ${names}`);
  }
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/approve — details and payments are right: sent to the university ──
exports.approve = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  mustBeWithAccountant(scholar);
  // a Research Work payment is apart from the admission: it does not hold the admission back
  // (and one that is still with the coordinator comes to be checked later)
  const waiting = scholar.payments.filter(p => p.status === 'pending' && p.purpose !== 'work' && phdWithAccountant(p, scholar)).length;
  if (waiting) throw fail(400, `Check ${waiting === 1 ? 'the payment that is' : `the ${waiting} payments that are`} waiting first, then approve`);
  scholar.status = 'Sent_To_University';
  scholar.holdReason = '';
  scholar.accountantCheck = { by: req.user._id, at: new Date() };
  pushHistory(scholar, req.user, 'Approved by the PhD Accountant and sent to the university');
  await scholar.save();
  await audit('phd_approved', 'PhdScholar', scholar._id, req.user, {}, `PhD scholar ${scholar.name} approved and sent to the university`);
  await tellCentre(scholar, `PhD admission of ${scholar.name} is approved by the PhD Accountant and sent to the university.`);
  await tellCoordinators(`PhD admission of ${scholar.name} is approved by the PhD Accountant and sent to the university.`);
  const uniUsers = scholar.university ? await User.find({ role: 'University', universityId: scholar.university, isActive: true }).select('_id').lean() : [];
  if (uniUsers.length) await notify(uniUsers.map(u => u._id), { message: `PhD admission of ${scholar.name} is sent to you for enrollment. Open PhD Admissions to see the details and give the enrollment number.`, type: 'general', role: 'University' });
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/hold { reason } — something has to be cleared first; it waits with the accountant ──
exports.hold = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status !== 'With_Accountant') throw fail(400, scholar.status === 'On_Hold' ? 'This admission is already on hold' : 'Only an admission waiting for your decision can be put on hold');
  const reason = needReason(req, 'Write why it is put on hold');
  scholar.status = 'On_Hold';
  scholar.holdReason = reason;
  pushHistory(scholar, req.user, `Put on hold by the PhD Accountant: ${reason}`);
  await scholar.save();
  await audit('phd_on_hold', 'PhdScholar', scholar._id, req.user, { reason }, `PhD scholar ${scholar.name} put on hold`);
  await tellCentre(scholar, `PhD admission of ${scholar.name} is put on hold by the PhD Accountant: ${reason}`);
  await tellCoordinators(`PhD admission of ${scholar.name} is put on hold by the PhD Accountant: ${reason}`);
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/resume — the hold is taken off ──
exports.resume = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status !== 'On_Hold') throw fail(400, 'This admission is not on hold');
  scholar.status = 'With_Accountant';
  scholar.holdReason = '';
  pushHistory(scholar, req.user, 'Hold taken off by the PhD Accountant');
  await scholar.save();
  await audit('phd_hold_removed', 'PhdScholar', scholar._id, req.user, {}, `Hold taken off PhD scholar ${scholar.name}`);
  await tellCentre(scholar, `The hold on the PhD admission of ${scholar.name} is taken off.`);
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/return { reason } — something is wrong or missing: back to the centre to correct ──
// The corrected admission comes again through the PhD Coordinator.
exports.sendBack = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  mustBeWithAccountant(scholar);
  const reason = needReason(req, 'Write what has to be corrected');
  scholar.status = 'Changes_Requested';
  scholar.changesRequested = reason;
  scholar.holdReason = '';
  pushHistory(scholar, req.user, `Sent back to the centre by the PhD Accountant: ${reason}`);
  await scholar.save();
  await audit('phd_sent_back_by_accountant', 'PhdScholar', scholar._id, req.user, { reason }, `PhD scholar ${scholar.name} sent back to the centre by the PhD Accountant`);
  await tellCentre(scholar, `PhD admission of ${scholar.name} is sent back to you by the PhD Accountant to correct: ${reason}`);
  await tellCoordinators(`PhD admission of ${scholar.name} is sent back to the centre by the PhD Accountant: ${reason}. It will come to you again after the centre corrects it.`);
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/cancel { reason } ──
exports.cancel = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  mustBeWithAccountant(scholar);
  const reason = needReason(req, 'Write why the admission is cancelled');
  scholar.statusBeforeCancel = scholar.status;
  scholar.status = 'Cancelled';
  scholar.autoCancelled = false;
  scholar.cancelledAt = new Date();
  scholar.cancelReason = `Cancelled by the PhD Accountant: ${reason}`;
  scholar.holdReason = '';
  pushHistory(scholar, req.user, scholar.cancelReason);
  await scholar.save();
  await audit('phd_cancelled', 'PhdScholar', scholar._id, req.user, { reason }, `PhD scholar ${scholar.name} cancelled by the PhD Accountant`);
  await tellCentre(scholar, `PhD admission of ${scholar.name} is cancelled by the PhD Accountant: ${reason}`);
  await tellCoordinators(`PhD admission of ${scholar.name} is cancelled by the PhD Accountant: ${reason}`);
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/phd-work/send-to-tf — Research Work: its payment is verified, on to the TF Panel ──
exports.sendWorkToTf = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (!scholar.phdWork?.selected) throw fail(400, 'Research Work is not asked for this scholar');
  const problem = phdWorkTfProblem(scholar);
  if (problem) throw fail(400, problem);
  const now = new Date();
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, status: scholar.status, 'phdWork.status': scholar.phdWork.status, 'phdWork.tf.sentAt': null },
    { $set: { 'phdWork.tf': { sentAt: now, sentBy: req.user._id } },
      $push: { statusHistory: { status: scholar.status, note: 'Research Work payment verified by the PhD Accountant and the request sent to the TF Panel', changedBy: req.user._id, role: req.user.role, at: now } } },
  );
  if (!saved.modifiedCount) throw fail(409, 'This request was changed just now. Refresh and try again.');
  await audit('phd_work_sent_to_tf', 'PhdScholar', scholar._id, req.user, { orcidId: scholar.phdWork.orcidId }, `Research Work of PhD scholar ${scholar.name} sent to the TF Panel`);
  await notifyRole('PhdTf', { message: `New Research Work request: ${scholar.name}. Open Research Work Request to see its details.`, type: 'general' });
  await tellCoordinators(`Research Work of ${scholar.name} is verified by the PhD Accountant.`);   // not where it goes after that
  await done(res, scholar);
});
