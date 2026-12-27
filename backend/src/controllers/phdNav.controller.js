// GET /api/phd/nav-counts — what waits for this login on each PhD page, for the badges in the sidebar
// ({ '/phd-admissions': 3, … }; a page with nothing to count is left out). Apart from the regular /nav-counts.
const asyncHandler = require('express-async-handler');
const PhdScholar = require('../models/PhdScholar');
const { PHD_TIMELINE_STATUSES } = require('../utils/phdTimeline');
const { phdWorkStage } = require('../utils/phdWork');
const { entranceResultView } = require('../utils/phdEntranceResult');
const { PHD_CHECKED } = require('../utils/phdChecks');
const { INVENTORY_FIELDS } = require('./phdInventory.controller');

const count = filter => PhdScholar.countDocuments(filter);
const LIVE = { $nin: ['Draft', 'Cancelled'] };
// a Research Work request the coordinator has not decided on yet (utils/phdWork.js phdWorkStage 'check')
const WORK_TO_CHECK = { status: LIVE, 'phdWork.selected': true, 'phdWork.status': { $nin: ['Changes_Requested', 'With_Accountant', 'Accepted'] } };
const PAYMENT_CHECK = [...PHD_TIMELINE_STATUSES, 'Cancelled'];   // as in phdAccountant.controller.js

// payments the PhD Accountant can check now (a Research Work payment: once its request is sent on)
async function paymentsToCheck() {
  const rows = await PhdScholar.find({ status: { $in: PAYMENT_CHECK }, 'payments.status': 'pending' })
    .select('status phdWork.selected phdWork.status payments.status payments.purpose').lean();
  let n = 0;
  for (const s of rows) {
    const workOpen = s.status === 'Cancelled' || phdWorkStage(s.phdWork) === 'forwarded';
    n += (s.payments || []).filter(p => p.status === 'pending' && (p.purpose !== 'work' || workOpen)).length;
  }
  return n;
}

// documents sent to the PhD Accountant for verification and not verified yet (or changed after it)
async function documentsToVerify() {
  const sent = Object.keys(PHD_CHECKED).map(k => ({ [`deliverableChecks.${k}.requestedAt`]: { $ne: null } }));
  const rows = await PhdScholar.find({ status: { $in: PHD_TIMELINE_STATUSES }, $or: sent }).select(INVENTORY_FIELDS).lean();
  return rows.reduce((n, row) => n + Object.values(entranceResultView(row)?.checks || {}).filter(c => c.state === 'requested' || c.state === 'changed').length, 0);
}

exports.counts = asyncHandler(async (req, res) => {
  const { role } = req.user;
  const jobs = {};
  if (role === 'PhdCoordinator') {
    jobs['/phd-admissions'] = count({ status: 'Submitted' });                       // sent by a centre, to check
    jobs['/phd-research-work'] = count(WORK_TO_CHECK);                               // Research Work requests to check
    jobs['/phd-timeline'] = Promise.all([                                            // timelines to make
      count({ status: { $in: PHD_TIMELINE_STATUSES }, 'timeline.startDate': { $exists: false } }),
      count({ status: { $in: PHD_TIMELINE_STATUSES }, 'phdWork.selected': true, 'workTimeline.startDate': { $exists: false } }),
    ]).then(([a, b]) => a + b);
  } else if (role === 'PhdAccountant') {
    jobs['/phd-accounts'] = count({ status: 'With_Accountant' });                    // waiting for the accountant's decision
    jobs['/phd-payments'] = paymentsToCheck();
    // Research Work requests sent on to him that have a payment to check
    jobs['/phd-research-accounts'] = count({ status: { $ne: 'Draft' }, 'phdWork.selected': true, 'phdWork.status': { $in: ['With_Accountant', 'Accepted'] },
      payments: { $elemMatch: { status: 'pending', purpose: 'work' } } });
    jobs['/phd-verification'] = documentsToVerify();
  } else if (role === 'Center' && req.user.centerId) {
    // sent back to the centre to correct: the admission, or its Research Work request
    jobs['/center/phd'] = count({ center: req.user.centerId, $or: [
      { status: 'Changes_Requested' },
      { status: LIVE, 'phdWork.selected': true, 'phdWork.status': 'Changes_Requested' },
    ] });
  } else if (role === 'University' && req.user.universityId) {
    jobs['/university-phd'] = count({ university: req.user.universityId, status: 'Sent_To_University' });   // waiting for an enrollment number
  }
  const keys = Object.keys(jobs);
  const values = await Promise.all(keys.map(k => jobs[k]));
  res.json(Object.fromEntries(keys.map((k, i) => [k, values[i]]).filter(([, v]) => v > 0)));
});
