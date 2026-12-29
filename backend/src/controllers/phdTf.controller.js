// The TF Panel's side of Research Work: the requests the PhD Accountant sent to it after verifying their payment.
// It gets the Research Work (ORCID iD, document, topic, timeline), the scholar's details and the scholar's documents (the
// PDF). It gets NOTHING of the money (charge, admission fee, payments), and the Aadhaar number is not among the details.
// It moves a request on (working, completed), and fills and confirms the topics and the guide's name for the letters.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const User = require('../models/User');
const { audit, notifyRole } = require('../utils/helpers');
const { PHD_WORK_WITH_TF } = require('../utils/phdWork');
const { phdItemList } = require('../utils/phdItems');
const { PHD_CHECKED } = require('../utils/phdChecks');
const { PHD_LETTER_EDITS } = require('../utils/phdTopics');
const { entranceResultView } = require('../utils/phdEntranceResult');
const { markItem, CHECK_FIELDS } = require('./phdInventory.controller');
const { phdTimelines } = require('../utils/phdTimeline');

const fail = (status, message) => Object.assign(new Error(message), { status });
const SENT = { status: { $ne: 'Draft' }, ...PHD_WORK_WITH_TF };
const LIST = 'name phone photo subject session universityName enrollmentNumber status center researchTopic workTimeline '
  + 'phdWork.orcidId phdWork.document phdWork.appliedAt phdWork.tf';
const DETAIL = `${LIST} fatherName motherName dob gender category email address city state pinCode registrationMode qualifications documents topics guideName topicsSaved applicationForm.domicileState entranceForm.faculty`;

const TOPICS = ['thesis', 'synopsis', 'rp1', 'rp2'];

// where a request is with the TF Panel: new (not opened yet), opened, working, completed
function tfStatus(tf, cancelled) {
  if (tf.completedAt) return 'completed';
  if (tf.startedAt) return 'working';
  return tf.openedAt || cancelled ? 'opened' : 'new';   // nothing is to be done on a cancelled one: it is not a new request
}
// only what is written here reaches the TF Panel
function tfView(s) {
  const { workTimeline: t, workTimelineNow } = phdTimelines(s);
  const { status, phdWork, workTimeline: _saved, documents, topics, guideName, topicsSaved, ...rest } = s;
  const cancelled = status === 'Cancelled';
  const { tf } = phdWork;
  return {
    ...rest,
    // on its page, not in the list
    ...(documents ? {
      documents: documents.map(d => ({ _id: d._id, name: d.name, fileUrl: d.fileUrl, fileName: d.fileName, sizeKb: d.sizeKb })),
      topics: Object.fromEntries(TOPICS.map(k => [k, topics?.[k] || ''])), guideName: guideName || '',
      topicsSaved: topicsSaved?.at ? { at: topicsSaved.at, byName: topicsSaved.byName || '', confirmedAt: topicsSaved.confirmedAt || null } : null,
    } : {}),
    cancelled,
    work: {
      orcidId: phdWork.orcidId, document: phdWork.document?.fileUrl ? phdWork.document : null, askedAt: phdWork.appliedAt || null,
      status: tfStatus(tf, cancelled), sentAt: tf.sentAt, openedAt: tf.openedAt || null,
      startedAt: tf.startedAt || null, startedBy: tf.startedBy?.name || '', completedAt: tf.completedAt || null, completedBy: tf.completedBy?.name || '',
    },
    workTimeline: t?.startDate ? { startDate: t.startDate, phaseDays: t.phaseDays, phases: (t.phases || []).map(p => ({ no: p.no, startDate: p.startDate, endDate: p.endDate })) } : null,
    workTimelineNow,
  };
}
const find = (id, fields) => (mongoose.isValidObjectId(id) ? PhdScholar.findOne({ _id: id, ...SENT }).select(fields).populate('center', 'name city').populate('phdWork.tf.startedBy phdWork.tf.completedBy', 'name').lean() : null);

// ── GET /api/phd/tf/requests — every request sent to the TF Panel, the newest first ──
exports.list = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find(SENT).select(LIST).populate('center', 'name city').sort({ 'phdWork.tf.sentAt': -1, _id: -1 }).lean();
  res.json(rows.map(tfView));
});

// ── GET /api/phd/tf/requests/:id — one request with the scholar's details ──
exports.get = asyncHandler(async (req, res) => {
  const scholar = await find(req.params.id, DETAIL);
  if (!scholar) throw fail(404, 'Research Work request not found');
  res.json(tfView(scholar));
});

// ── POST /api/phd/tf/requests/:id/opened — its page is open for the first time: it is not a new request any more ──
exports.opened = asyncHandler(async (req, res) => {
  const scholar = await find(req.params.id, 'name');
  if (!scholar) throw fail(404, 'Research Work request not found');
  const saved = await PhdScholar.updateOne({ _id: scholar._id, 'phdWork.tf.openedAt': null }, { $set: { 'phdWork.tf.openedAt': new Date(), 'phdWork.tf.openedBy': req.user._id } });
  if (saved.modifiedCount) await audit('phd_work_tf_opened', 'PhdScholar', scholar._id, req.user, {}, `Research Work request of PhD scholar ${scholar.name} opened by the TF Panel`);
  res.json(tfView(await find(req.params.id, DETAIL)));
});

// ── POST /api/phd/tf/requests/:id/status { status } — 'working': the work on it starts, or a completed one is taken back to
// working; 'completed': the work is done ──
exports.setStatus = asyncHandler(async (req, res) => {
  const to = String(req.body?.status || '');
  if (!['working', 'completed'].includes(to)) throw fail(400, 'Choose Working or Completed');
  const scholar = await find(req.params.id, 'name status phdWork.tf');
  if (!scholar) throw fail(404, 'Research Work request not found');
  if (scholar.status === 'Cancelled') throw fail(400, 'The admission of this scholar is cancelled. No work is to be done on this request');
  const { tf } = scholar.phdWork;
  const from = tfStatus(tf);
  if (from === to) throw fail(400, `This request is already ${to === 'working' ? 'in Working' : 'completed'}`);
  if (to === 'completed' && from !== 'working') throw fail(400, 'Start the work first, then mark it completed');
  const now = new Date();
  const [change, note] = to === 'completed'
    ? [{ $set: { 'phdWork.tf.completedAt': now, 'phdWork.tf.completedBy': req.user._id } }, 'Research Work completed by the TF Panel']
    : from === 'completed'
      ? [{ $unset: { 'phdWork.tf.completedAt': 1, 'phdWork.tf.completedBy': 1 } }, 'Research Work taken back to working by the TF Panel']
      : [{ $set: { 'phdWork.tf.startedAt': now, 'phdWork.tf.startedBy': req.user._id, ...(tf.openedAt ? {} : { 'phdWork.tf.openedAt': now, 'phdWork.tf.openedBy': req.user._id }) } }, 'Work on the Research Work started by the TF Panel'];
  // only from where it was read: two clicks at once change it once
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, ...SENT, 'phdWork.tf.sentAt': tf.sentAt, 'phdWork.tf.startedAt': tf.startedAt || null, 'phdWork.tf.completedAt': tf.completedAt || null },
    { ...change, $push: { statusHistory: { status: scholar.status, note, changedBy: req.user._id, role: req.user.role, at: now } } },
  );
  if (!saved.modifiedCount) throw fail(409, 'This request was changed just now. Refresh and try again.');
  await audit(`phd_work_tf_${to}`, 'PhdScholar', scholar._id, req.user, { from, to }, `${note}: PhD scholar ${scholar.name}`);
  res.json(tfView(await find(req.params.id, DETAIL)));
});

const at = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const verifiedKeys = result => Object.entries(result?.checks || {}).filter(([, c]) => c.state === 'verified').map(([key]) => key);

// ── PUT /api/phd/tf/requests/:id/topics { topics: { thesis, synopsis, rp1, rp2 }, guideName, savedAt } ──
// The TF Panel fills the topics and the guide's name, and confirms them with it; any of them can stay empty for now. The
// letters take what is confirmed (utils/phdTopics.js). They are also seen in the student's details, and on the lines "Guide"
// and "Topics" of the demands, which are ticked when the guide / all four topics are filled.
// savedAt: of what was on screen (null: nothing saved yet), so that one login does not write over another's
exports.saveTopics = asyncHandler(async (req, res) => {
  const scholar = await find(req.params.id, `name status demands ${CHECK_FIELDS}`);
  if (!scholar) throw fail(404, 'Research Work request not found');
  if (scholar.status === 'Cancelled') throw fail(400, 'The admission of this scholar is cancelled. No work is to be done on this request');
  const line = v => v.trim().replace(/\s+/g, ' ');
  const before = { ...Object.fromEntries(TOPICS.map(k => [k, scholar.topics?.[k] || ''])), guide: scholar.guideName || '' };
  const after = { ...Object.fromEntries(TOPICS.map(k => [k, line(req.body.topics[k])])), guide: line(req.body.guideName) };
  const KEYS = [...TOPICS, 'guide'];
  const changed = KEYS.filter(k => before[k] !== after[k]);
  // saved before there was a confirmation: confirmed now, also without a change
  const first = !scholar.topicsSaved?.confirmedAt && KEYS.some(k => after[k]);
  if (changed.length || first) {
    const savedAt = scholar.topicsSaved?.at || null;
    const stale = fail(409, 'The topics or the guide were changed by someone else just now. Refresh and try again.');
    if ((savedAt ? savedAt.toISOString() : null) !== req.body.savedAt) throw stale;
    // the letters take the new value: what the PhD Accountant wrote by hand in its place goes (it stays in the audit log)
    const replaced = Object.fromEntries(Object.entries(PHD_LETTER_EDITS)
      .filter(([k]) => after[k] && (first || changed.includes(k)))
      .flatMap(([, paths]) => paths).map(path => [path, at(scholar, path)]).filter(([, v]) => v != null));
    const now = new Date();
    const { guide, ...topics } = after;
    const saved = await PhdScholar.updateOne(
      { _id: scholar._id, ...SENT, 'topicsSaved.at': savedAt },
      {
        $set: { topics, guideName: guide, topicsSaved: { at: now, by: req.user._id, byName: req.user.name, confirmedAt: now } },
        ...(Object.keys(replaced).length ? { $unset: Object.fromEntries(Object.keys(replaced).map(path => [path, 1])) } : {}),
      },
    );
    if (!saved.modifiedCount) throw stale;
    await audit('phd_topics_saved', 'PhdScholar', scholar._id, req.user, { before, after, replaced: Object.entries(replaced).map(([field, value]) => ({ field, value })) }, `Topics and guide of PhD scholar ${scholar.name} saved and confirmed by the TF Panel`);
    // their demands: ticked when filled; a tick that came from here is taken off again when it is emptied, one of PhD Inventory stays
    const demands = phdItemList(scholar, 'demands');
    for (const [key, isChanged, filled] of [['guide', changed.includes('guide'), !!guide], ['topics', TOPICS.some(k => changed.includes(k)), TOPICS.every(k => after[k])]]) {
      const item = demands.find(i => i._id === key);
      if (!isChanged || filled === !!item.done) continue;
      if (filled || await User.exists({ _id: item.doneBy, role: 'PhdTf' })) await markItem(scholar, 'demands', item, filled, req.user);
    }
    // letters that were verified and print something else now
    const verified = new Set(verifiedKeys(entranceResultView(await find(req.params.id, `name status ${CHECK_FIELDS}`))));
    const again = verifiedKeys(entranceResultView(scholar)).filter(key => !verified.has(key)).map(key => PHD_CHECKED[key].name);
    if (again.length) {
      await notifyRole('PhdAccountant', { message: `The TF Panel confirmed new topics or a new guide for PhD scholar ${scholar.name}. Verify again: ${again.join(', ')}. Open Deliverable Verification.`, type: 'general' });
    }
  }
  res.json(tfView(await find(req.params.id, DETAIL)));
});
