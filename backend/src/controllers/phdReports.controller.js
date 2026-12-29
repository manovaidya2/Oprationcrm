// Requests for Shodhganga and the research progress periodic report (the whole way: utils/phdReports.js): the PhD Coordinator asks for
// them with a payment, the PhD Accountant approves them, which sends them to the TF Panel, or rejects the payment.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const { audit, notifyRole } = require('../utils/helpers');
const { phdWorkStage, PHD_WORK_WITH_TF } = require('../utils/phdWork');
const { PHD_REPORT_ITEMS, phdReportName, phdReportNames, phdReportMoney, phdReportView, phdReportsFree, phdReportProblem } = require('../utils/phdReports');
const { withUploads, readData, filesOf, cleanPayment } = require('./phd.controller');

const fail = (status, message) => Object.assign(new Error(message), { status });
const inr = n => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
const STALE = 'This request was changed just now. Refresh and try again.';
const PAGE = 'Open Shodhganga and Periodic Report';
const tell = (role, message) => notifyRole(role, { message, type: 'general' });
const history = (scholar, user, note, at) => ({ statusHistory: { status: scholar.status, note, changedBy: user._id, role: user.role, at } });

async function loadScholar(req) {
  const scholar = mongoose.isValidObjectId(req.params.id) ? await PhdScholar.findById(req.params.id).lean() : null;
  if (!scholar || scholar.status === 'Draft') throw fail(404, 'PhD scholar not found');
  return scholar;
}
async function loadRequest(req) {
  const scholar = await loadScholar(req);
  const request = (scholar.reportRequests || []).find(r => String(r._id) === req.params.reqId);
  if (!request) throw fail(404, 'This request is not there any more. Refresh the page.');
  return { scholar, request };
}

const ROW = 'name phone email photo subject universityName session status center phdWork.selected phdWork.status phdWork.orcidId phdWork.tf.sentAt reportRequests';
const rowsOf = s => {
  const { reportRequests, phdWork, ...scholar } = s;
  return (reportRequests || []).map(r => ({ ...phdReportView(r), scholar: { ...scholar, workStage: phdWorkStage(phdWork) } }));
};
const read = filter => PhdScholar.find(filter).select(ROW).populate('center', 'name city')
  .populate('reportRequests.payments.recordedBy reportRequests.payments.verifiedBy', 'name').lean();
const answer = async (res, scholar, reqId) => res.json((await read({ _id: scholar._id })).flatMap(rowsOf).find(r => String(r._id) === String(reqId)));

// ── GET /api/phd/report-requests — every request, the newest first ──
exports.list = asyncHandler(async (_req, res) => {
  const rows = await read({ status: { $ne: 'Draft' }, 'reportRequests.0': { $exists: true } });
  res.json(rows.flatMap(rowsOf).sort((a, b) => b.askedAt - a.askedAt));
});

// [{ item, charge }] as it was typed → as it is saved
function cleanItems(input) {
  const items = (Array.isArray(input) ? input : []).filter(i => PHD_REPORT_ITEMS.includes(i?.item));
  if (!items.length) throw fail(400, 'Tick Shodhganga, the periodic report, or both');
  if (new Set(items.map(i => i.item)).size !== items.length) throw fail(400, 'The same report is there twice');
  return PHD_REPORT_ITEMS.map(key => items.find(i => i.item === key)).filter(Boolean).map(({ item, charge }) => {
    const clean = Math.round(Number(charge));
    if (!(clean > 0) || clean > 999999999) throw fail(400, `${phdReportName(item)}: enter its charge`);
    return { item, charge: clean };
  });
}
async function paymentFor(req, scholar, d, left) {
  const payment = await cleanPayment(scholar, d.payment, filesOf(req).get('paymentScreenshot'), req.user, 'report');
  if (payment.amount > left) throw fail(400, `The payment is more than what is to be paid (${inr(left)})`);
  return payment;
}

// ── POST /api/phd/scholars/:id/report-requests { items: [{ item, charge }], payment } + file "paymentScreenshot" ──
exports.create = withUploads(async (req, res) => {
  const scholar = await loadScholar(req);
  const problem = phdReportProblem(scholar);
  if (problem) throw fail(400, problem);
  const d = readData(req);
  const items = cleanItems(d.items);
  const free = phdReportsFree(scholar);
  const taken = items.find(i => !free.includes(i.item));
  if (taken) throw fail(400, `${phdReportName(taken.item)} is already requested or received for this student`);
  const now = new Date();
  const request = { _id: new mongoose.Types.ObjectId(), items, askedAt: now, askedBy: req.user._id, askedByName: req.user.name, payments: [] };
  const payment = await paymentFor(req, scholar, d, phdReportMoney(request).charge);
  const what = items.map(i => `${phdReportName(i.item)} (charge ${inr(i.charge)})`).join(' and ');
  const note = `${what} requested by the PhD Coordinator and sent to the PhD Accountant with a payment of ${inr(payment.amount)}`;
  const saved = await PhdScholar.updateOne(   // once, also when it is pressed twice
    { _id: scholar._id, status: scholar.status, 'reportRequests.items.item': { $nin: items.map(i => i.item) } },
    { $push: { reportRequests: { ...request, payments: [payment] }, ...history(scholar, req.user, note, now) } },
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  await audit('phd_report_asked', 'PhdScholar', scholar._id, req.user, { items, amount: payment.amount, utrRef: payment.utrRef }, `PhD scholar ${scholar.name}: ${note}`);
  await tell('PhdAccountant', `${phdReportNames(request)} of ${scholar.name}: sent to you by the PhD Coordinator with a payment of ${inr(payment.amount)}. ${PAGE} to check it.`);
  res.status(201);
  await answer(res, scholar, request._id);
});

// ── POST /api/phd/scholars/:id/report-requests/:reqId/payments { items?, payment } + file "paymentScreenshot" ──
// The payment again after it was rejected (the charges can be corrected with it until the TF Panel has the request), or the rest of the charge.
exports.addPayment = withUploads(async (req, res) => {
  const { scholar, request } = await loadRequest(req);
  if (scholar.status === 'Cancelled') throw fail(400, 'This admission is cancelled. No payment can be added.');
  if ((request.payments || []).some(p => p.status === 'pending')) throw fail(400, 'A payment is already with the PhD Accountant to check');
  const d = readData(req);
  const items = request.sentToTfAt || !d.items ? request.items : cleanItems(d.items);
  if (items.map(i => i.item).join() !== request.items.map(i => i.item).join()) throw fail(400, 'Only the charges can be corrected. To change what is requested, cancel this request and make a new one.');
  const { due } = phdReportMoney({ ...request, items });
  if (!due) throw fail(400, 'The full charge is already paid');
  const payment = await paymentFor(req, scholar, d, due);
  const now = new Date();
  const changed = items.filter((i, n) => i.charge !== request.items[n].charge).map((i) => `${phdReportName(i.item)} ${inr(i.charge)}`);
  const note = `${phdReportNames(request)}: payment of ${inr(payment.amount)} sent to the PhD Accountant by the PhD Coordinator${changed.length ? ` (charge corrected: ${changed.join(', ')})` : ''}`;
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, status: scholar.status, reportRequests: { $elemMatch: { _id: request._id, sentToTfAt: request.sentToTfAt || null, 'payments.status': { $ne: 'pending' } } } },
    { $set: { 'reportRequests.$.items': items }, $push: { 'reportRequests.$.payments': payment, ...history(scholar, req.user, note, now) } },
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  await audit('phd_report_payment_added', 'PhdScholar', scholar._id, req.user, { items, amount: payment.amount, utrRef: payment.utrRef }, `PhD scholar ${scholar.name}: ${note}`);
  await tell('PhdAccountant', `${phdReportNames(request)} of ${scholar.name}: a payment of ${inr(payment.amount)} is sent to you by the PhD Coordinator. ${PAGE} to check it.`);
  await answer(res, scholar, request._id);
});

// ── POST /api/phd/scholars/:id/report-requests/:reqId/check { payId, decision: 'approved' | 'rejected', reason } ──
// Approved: the payment is verified, and the request goes to the TF Panel with it (the first time). Rejected: back to the PhD Coordinator.
exports.check = asyncHandler(async (req, res) => {
  const { scholar, request } = await loadRequest(req);
  const { payId, decision } = req.body;
  const payment = (request.payments || []).find(p => String(p._id) === payId);
  if (!payment) throw fail(404, 'Payment not found');
  if (payment.status !== 'pending') throw fail(400, `This payment is already ${payment.status}`);
  const yes = decision === 'approved', reason = (req.body.reason || '').trim();
  if (!yes && reason.length < 3) throw fail(400, 'Write why the payment is rejected');
  const toTf = yes && !request.sentToTfAt && scholar.status !== 'Cancelled';   // of a cancelled admission only the money is counted
  if (toTf && phdWorkStage(scholar.phdWork) !== 'tf') throw fail(400, 'Send the Research Work of this student to the TF Panel first, then approve this request');
  const now = new Date();
  const names = phdReportNames(request);
  const note = yes ? `${names}: payment of ${inr(payment.amount)} verified by the PhD Accountant${toTf ? ' and sent to the TF Panel' : ''}`
    : `${names}: payment of ${inr(payment.amount)} rejected by the PhD Accountant: ${reason}`;
  const pay = { status: yes ? 'verified' : 'rejected', statusNote: yes ? '' : reason, verifiedBy: req.user._id, verifiedAt: now };
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, ...(toTf ? PHD_WORK_WITH_TF : {}), status: scholar.status,
      reportRequests: { $elemMatch: { _id: request._id, sentToTfAt: request.sentToTfAt || null, payments: { $elemMatch: { _id: payment._id, status: 'pending' } } } } },
    {
      $set: {
        ...Object.fromEntries(Object.entries(pay).map(([k, v]) => [`reportRequests.$[r].payments.$[p].${k}`, v])),
        ...(toTf ? { 'reportRequests.$[r].sentToTfAt': now, 'reportRequests.$[r].sentToTfBy': req.user._id, 'reportRequests.$[r].sentToTfByName': req.user.name } : {}),
      },
      $push: history(scholar, req.user, note, now),
    },
    { arrayFilters: [{ 'r._id': request._id }, { 'p._id': payment._id }] },
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  await audit(yes ? 'phd_report_approved' : 'phd_report_rejected', 'PhdScholar', scholar._id, req.user, { items: request.items, amount: payment.amount, utrRef: payment.utrRef, toTf }, `PhD scholar ${scholar.name}: ${note}`);
  if (toTf) await tell('PhdTf', `${names} ${request.items.length > 1 ? 'are' : 'is'} requested for ${scholar.name}. Open Research Work Request to see ${request.items.length > 1 ? 'them' : 'it'} in the demands of this student.`);
  await tell('PhdCoordinator', yes ? `${names} of ${scholar.name}: the payment of ${inr(payment.amount)} is verified.`
    : `${names} of ${scholar.name}: the payment of ${inr(payment.amount)} is rejected: ${reason}. Open Research Work to correct it.`);
  await answer(res, scholar, request._id);
});

// ── DELETE /api/phd/scholars/:id/report-requests/:reqId — asked for by mistake: the PhD Coordinator takes it back, until it is approved ──
exports.remove = asyncHandler(async (req, res) => {
  const { scholar, request } = await loadRequest(req);
  if (request.sentToTfAt || (request.payments || []).some(p => p.status === 'verified')) throw fail(400, 'This request is already approved. It cannot be cancelled.');
  const names = phdReportNames(request);
  const note = `${names}: request cancelled by the PhD Coordinator`;
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, reportRequests: { $elemMatch: { _id: request._id, sentToTfAt: null, 'payments.status': { $ne: 'verified' } } } },
    { $pull: { reportRequests: { _id: request._id } }, $push: history(scholar, req.user, note, new Date()) },
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  await audit('phd_report_cancelled', 'PhdScholar', scholar._id, req.user, { request }, `PhD scholar ${scholar.name}: ${note}`);
  if ((request.payments || []).some(p => p.status === 'pending')) await tell('PhdAccountant', `${names} of ${scholar.name}: the request is cancelled by the PhD Coordinator. There is nothing to check any more.`);
  res.status(204).end();
});
