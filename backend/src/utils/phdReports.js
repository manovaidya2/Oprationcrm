// Shodhganga and the research progress periodic report. They are not in every student's demands at the TF Panel: only for a student
// they are asked for (scholar.reportRequests).
//  1. The PhD Coordinator asks for one of them or both, each with its own charge, with a payment (the centre has no part in it).
//  2. The PhD Accountant checks the payment: approved = verified and sent to the TF Panel in one step; rejected = the PhD Coordinator
//     corrects the charges and enters the payment again. The payment may be less than the charge: the rest is added later the same way.
//  3. The TF Panel has them in the demands of that student from then on (utils/phdTfRequest.js). It gets nothing of the money.
// The payments stand in the request itself, apart from scholar.payments: they are never counted in the admission fee or in the
// Research Work charge. One payment at a time waits for the check.
const { PHD_FIXED_ITEMS, phdItemList } = require('./phdItems');
const { phdWorkPastCoordinator } = require('./phdWork');
const { PHD_TIMELINE_STATUSES } = require('./phdTimeline');

const PHD_REPORT_ITEMS = ['progress_report', 'shodhganga'];
const phdReportName = item => PHD_FIXED_ITEMS.demands.find(d => d.key === item)?.name || item;
const phdReportNames = request => request.items.map(i => phdReportName(i.item)).join(' and ');

const pendingOf = request => (request.payments || []).find(p => p.status === 'pending') || null;
const sum = (payments, status) => payments.filter(p => p.status === status).reduce((n, p) => n + (Number(p.amount) || 0), 0);
function phdReportMoney(request) {
  const payments = request.payments || [];
  const charge = request.items.reduce((n, i) => n + (Number(i.charge) || 0), 0);
  const verified = sum(payments, 'verified'), pending = sum(payments, 'pending');
  return { charge, verified, pending, due: Math.max(0, charge - verified - pending) };
}
// check (with the PhD Accountant), back (its payment is rejected: with the PhD Coordinator again), tf (with the TF Panel)
const phdReportStage = request => (request.sentToTfAt ? 'tf' : pendingOf(request) ? 'check' : 'back');
// the PhD Coordinator has a payment to enter again: the last one was rejected and money is still missing
const phdReportToFix = request => !pendingOf(request) && (request.payments || []).at(-1)?.status === 'rejected' && phdReportMoney(request).due > 0;

// a request as the PhD Coordinator, the PhD Accountant and Admin get it
function phdReportView(request) {
  return {
    _id: request._id, items: request.items.map(i => ({ item: i.item, name: phdReportName(i.item), charge: i.charge })),
    ...phdReportMoney(request), stage: phdReportStage(request), toCheck: !!pendingOf(request), toFix: phdReportToFix(request),
    askedAt: request.askedAt, askedBy: request.askedByName || '', sentToTfAt: request.sentToTfAt || null, sentToTfBy: request.sentToTfByName || '',
    payments: [...(request.payments || [])].reverse().map(p => ({ ...p, place: 'accountant' })),   // the last one first
  };
}

// what can still be asked for a student: not asked yet, and not received already
function phdReportsFree(scholar) {
  const asked = new Set((scholar.reportRequests || []).flatMap(r => r.items.map(i => i.item)));
  const done = new Set(phdItemList(scholar, 'demands').filter(i => i.done).map(i => i._id));
  return PHD_REPORT_ITEMS.filter(item => !asked.has(item) && !done.has(item));
}
// why nothing can be asked for a student now ('' = it can): the TF Panel gets it with the Research Work
function phdReportProblem(scholar) {
  if (scholar.status === 'Cancelled') return 'This admission is cancelled';
  if (!PHD_TIMELINE_STATUSES.includes(scholar.status)) return 'This admission is not sent to the PhD Accountant yet';
  return phdWorkPastCoordinator(scholar.phdWork) ? '' : 'Send the Research Work of this student to the PhD Accountant first';
}

// ── at the TF Panel ──
const PHD_REPORT_TF_FIELDS = 'reportRequests.items.item reportRequests.sentToTfAt reportRequests.seenByTfAt';   // nothing of the money
// when each of them was sent there: Map(item → date)
const phdReportsAtTf = scholar => new Map((scholar.reportRequests || []).filter(r => r.sentToTfAt).flatMap(r => r.items.map(i => [i.item, r.sentToTfAt])));
const PHD_REPORT_UNSEEN = { $elemMatch: { sentToTfAt: { $ne: null }, seenByTfAt: null } };   // the student is not opened there since it came
const phdReportsNew = scholar => (scholar.reportRequests || []).filter(r => r.sentToTfAt && !r.seenByTfAt).flatMap(r => r.items.map(i => phdReportName(i.item)));

module.exports = {
  PHD_REPORT_ITEMS, phdReportName, phdReportNames, phdReportMoney, phdReportStage, phdReportToFix, phdReportView, phdReportsFree, phdReportProblem,
  PHD_REPORT_TF_FIELDS, phdReportsAtTf, PHD_REPORT_UNSEEN, phdReportsNew,
};
