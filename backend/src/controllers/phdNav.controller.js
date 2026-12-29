// GET /api/phd/nav-counts — what waits for this login on each PhD page, for the badges in the sidebar
// ({ '/phd-admissions': 3, … }; a page with nothing to count is left out). Apart from the regular /nav-counts.
const asyncHandler = require('express-async-handler');
const PhdScholar = require('../models/PhdScholar');
const { PHD_TIMELINE_STATUSES, PHD_MAKE_TIMELINE } = require('../utils/phdTimeline');
const { PHD_WORK_FORWARDED, PHD_WORK_TO_CHECK, PHD_WORK_WITH_TF } = require('../utils/phdWork');
const { PHD_RWC_TODO, PHD_TF_CONFIRM } = require('../utils/phdTfRequest');
const { phdPaymentPlace, PHD_PLACE_FIELDS } = require('../utils/phdPayments');
const { entranceResultView } = require('../utils/phdEntranceResult');
const { PHD_CHECKED } = require('../utils/phdChecks');
const { INVENTORY_FIELDS } = require('./phdInventory.controller');

const count = filter => PhdScholar.countDocuments(filter);
const LIVE = { $nin: ['Draft', 'Cancelled'] };

// unchecked payments that wait at one place ('coordinator' | 'accountant'): { admission, work }
async function paymentsAt(place) {
  const rows = await PhdScholar.find({ status: { $ne: 'Draft' }, 'payments.status': 'pending' }).select(PHD_PLACE_FIELDS).lean();
  const n = { admission: 0, work: 0 };
  for (const s of rows) for (const p of s.payments || []) if (p.status === 'pending' && phdPaymentPlace(p, s) === place) n[p.purpose === 'work' ? 'work' : 'admission'] += 1;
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
    jobs['/phd-research-work'] = count({ status: LIVE, ...PHD_WORK_TO_CHECK });                               // Research Work requests to check
    const toSend = paymentsAt('coordinator');                                        // payments of centres to send to the accountant
    jobs['/phd-fees'] = toSend.then(n => n.admission);
    jobs['/phd-research-payments'] = toSend.then(n => n.work);
    jobs['/phd-timeline'] = Promise.all([                                            // timelines to make
      count({ status: { $in: PHD_MAKE_TIMELINE }, 'timeline.startDate': { $exists: false } }),
      count({ status: { $in: PHD_MAKE_TIMELINE }, 'phdWork.selected': true, 'workTimeline.startDate': { $exists: false } }),
    ]).then(([a, b]) => a + b);
  } else if (role === 'PhdAccountant') {
    jobs['/phd-accounts'] = count({ status: 'With_Accountant' });                    // waiting for the accountant's decision
    const toCheck = paymentsAt('accountant');
    jobs['/phd-payments'] = toCheck.then(n => n.admission);
    jobs['/phd-research-payments'] = toCheck.then(n => n.work);
    // Research Work requests sent on to him that have a payment to check, or are verified and wait to go to the TF Panel (utils/phdPayments.js phdWorkTfProblem)
    const unchecked = { $elemMatch: { status: 'pending', purpose: 'work', withCoordinator: { $ne: true } } };
    jobs['/phd-research-accounts'] = Promise.all([
      count({ status: { $ne: 'Draft' }, ...PHD_WORK_FORWARDED, payments: unchecked }),
      count({ status: { $in: PHD_TIMELINE_STATUSES }, ...PHD_WORK_FORWARDED, 'phdWork.tf.sentAt': null,
        $and: [{ payments: { $elemMatch: { status: 'verified', purpose: 'work' } } }, { payments: { $not: unchecked } }] }),
    ]).then(([a, b]) => a + b);
    jobs['/phd-verification'] = documentsToVerify();
  } else if (role === 'PhdTf') {
    jobs['/phd-tf-work'] = count({ status: LIVE, ...PHD_WORK_WITH_TF, 'phdWork.tf.openedAt': null });   // Research Work requests not opened yet
    jobs['/phd-tf-confirm'] = count(PHD_TF_CONFIRM);   // students with something the Research Work Coordinator sent for approval
  } else if (role === 'PhdResearchCoordinator') {
    jobs['/phd-rwc-work'] = count(PHD_RWC_TODO);   // students' requests with something to be done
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
