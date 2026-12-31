// The TF Panel's side of Research Work: the requests the PhD Accountant sent to it after verifying their payment.
// It gets the Research Work (ORCID iD, document, topic, timeline), the scholar's details and the scholar's documents (the
// PDF). It gets NOTHING of the money (charge, admission fee, payments), and the Aadhaar number is not among the details.
// Its work on a request: it fills and confirms the topics and the guide's name (for the letters), marks when the meeting
// was held, and then gets the student's demands made: four of them by the Research Work Coordinator, whose work it approves, the
// rest itself or by the publishers outside; and uploads them (the whole way of a request: utils/phdTfRequest.js).
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const User = require('../models/User');
const { audit, notifyRole } = require('../utils/helpers');
const { phdItemList } = require('../utils/phdItems');
const { PHD_CHECKED } = require('../utils/phdChecks');
const { PHD_LETTER_EDITS, phdTopicsOf } = require('../utils/phdTopics');
const { entranceResultView } = require('../utils/phdEntranceResult');
const { PHD_TF_SENT: SENT, PHD_TF_LIST, PHD_TF_DETAIL, PHD_TF_TOPICS: TOPICS, PHD_DAYS, phdRwcWorks, phdWorkWhere, phdWorksWhere, phdOnWorks, phdWorkList, phdTfStatus, phdRequestView } = require('../utils/phdTfRequest');
const { PHD_REPORT_TF_FIELDS, PHD_REPORT_UNSEEN, phdReportsNew } = require('../utils/phdReports');
const { markItem, CHECK_FIELDS } = require('./phdInventory.controller');
const { withUploads, readData } = require('./phd.controller');

const fail = (status, message) => Object.assign(new Error(message), { status });
const LIST = `${PHD_TF_LIST} researchTopic demands`;
const DETAIL = `${PHD_TF_DETAIL} researchTopic demands documents`;

function tfView(s) {
  const { documents, ...rest } = s;
  const { topics, guideName, topicsSaved, ...base } = phdRequestView(rest);
  const { tf, appliedAt } = s.phdWork;
  const list = phdWorkList(s);
  return {
    ...base,
    // on its page, not in the list
    ...(documents ? { topics, guideName, topicsSaved, documents: documents.map(d => ({ _id: d._id, name: d.name, fileUrl: d.fileUrl, fileName: d.fileName, sizeKb: d.sizeKb })) } : {}),
    work: { ...base.work, askedAt: appliedAt || null, status: phdTfStatus(tf, list, base.cancelled), newReports: phdReportsNew(s), sentAt: tf.sentAt, openedAt: tf.openedAt || null, list },
  };
}
const find = (id, fields) => (mongoose.isValidObjectId(id) ? PhdScholar.findOne({ _id: id, ...SENT }).select(fields).populate('center', 'name city').populate('demands.doneBy', 'name').lean() : null);
// for a change: the request, not one of a cancelled admission
async function findOpen(req, fields = '') {
  const scholar = await find(req.params.id, `name status phdWork.tf ${fields}`);
  if (!scholar) throw fail(404, 'Research Work request not found');
  if (scholar.status === 'Cancelled') throw fail(400, 'The admission of this scholar is cancelled. No work is to be done on this request');
  return scholar;
}
const answer = async (req, res) => res.json(tfView(await find(req.params.id, DETAIL)));
// the Research Work Coordinator is working on something of it, and is told what changed
async function tellRwc(scholar, what) {
  if (phdRwcWorks(scholar).some(w => !w.rwc.confirmedAt)) await notifyRole('PhdResearchCoordinator', { message: `The TF Panel changed ${what} of ${scholar.name}. Open Research Work to see it.`, type: 'general' });
}

// ── GET /api/phd/tf/requests — every request sent to the TF Panel, the newest first ──
exports.list = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find(SENT).select(LIST).populate('center', 'name city').populate('demands.doneBy', 'name').sort({ 'phdWork.tf.sentAt': -1, _id: -1 }).lean();
  res.json(rows.map(tfView));
});

// ── GET /api/phd/tf/requests/:id — one request with the scholar's details ──
exports.get = asyncHandler(async (req, res) => {
  const scholar = await find(req.params.id, DETAIL);
  if (!scholar) throw fail(404, 'Research Work request not found');
  res.json(tfView(scholar));
});

// ── POST /api/phd/tf/requests/:id/opened — its page is open: it is not a new request any more, and what was asked for since is seen ──
exports.opened = asyncHandler(async (req, res) => {
  const scholar = await find(req.params.id, 'name');
  if (!scholar) throw fail(404, 'Research Work request not found');
  if (req.user.adminAs) return answer(req, res);   // Admin looking at it: it stays new for the TF Panel
  const saved = await PhdScholar.updateOne({ _id: scholar._id, 'phdWork.tf.openedAt': null }, { $set: { 'phdWork.tf.openedAt': new Date(), 'phdWork.tf.openedBy': req.user._id } });
  await PhdScholar.updateOne({ _id: scholar._id, reportRequests: PHD_REPORT_UNSEEN }, { $set: { 'reportRequests.$[r].seenByTfAt': new Date() } }, { arrayFilters: [{ 'r.sentToTfAt': { $ne: null }, 'r.seenByTfAt': null }] });
  if (saved.modifiedCount) await audit('phd_work_tf_opened', 'PhdScholar', scholar._id, req.user, {}, `Research Work request of PhD scholar ${scholar.name} opened by the TF Panel`);
  await answer(req, res);
});

// ── PUT /api/phd/tf/requests/:id/meeting { at, notes, savedAt } — the meeting was held: when, and what was said (optional) ──
// savedAt: of the meeting that was on screen (null: none yet), so that one login does not write over another's
exports.saveMeeting = asyncHandler(async (req, res) => {
  const scholar = await findOpen(req);
  const now = new Date();
  const when = new Date(req.body.at);
  if (when > new Date(now.getTime() + 5 * 60000)) throw fail(400, 'The meeting time is in the future. Mark the meeting after it is held');   // (5 minutes: the clock of the computer may be ahead)
  if (when.getFullYear() < 2020) throw fail(400, 'Check the year of the meeting');
  const notes = req.body.notes.trim();
  const before = scholar.phdWork.tf.meeting;
  if (!before?.at || +before.at !== +when || (before.notes || '') !== notes) {
    const stale = fail(409, 'The meeting was changed by someone else just now. Refresh and try again.');
    if ((before?.savedAt ? before.savedAt.toISOString() : null) !== req.body.savedAt) throw stale;
    const saved = await PhdScholar.updateOne(
      { _id: scholar._id, ...SENT, 'phdWork.tf.sentAt': scholar.phdWork.tf.sentAt, 'phdWork.tf.meeting.savedAt': before?.savedAt || null },
      { $set: { 'phdWork.tf.meeting': { at: when, notes, savedAt: now, savedBy: req.user._id, byName: req.user.name } } },
    );
    if (!saved.modifiedCount) throw stale;
    await audit('phd_work_tf_meeting', 'PhdScholar', scholar._id, req.user, { before: before?.at ? { at: before.at, notes: before.notes } : null, after: { at: when, notes } }, `Meeting on the Research Work of PhD scholar ${scholar.name} ${before?.at ? 'changed' : 'marked'} by the TF Panel`);
  }
  await answer(req, res);
});

// ── the demands, one by one (utils/phdTfRequest.js) ──
const WORK_FIELDS = 'demands topics guideName topicsSaved phdWork.selected phdWork.status phdWork.orcidId phdWork.forwardedAt ' + PHD_REPORT_TF_FIELDS;
const WORKS = 'phdWork.tf.works';
const TO = { rwc: 'the Research Work Coordinator', publisher: 'Publisher 1', printer: 'Publisher 2 for the hard copies' };
const person = (what, user, at) => ({ [`${what}At`]: at, [`${what}By`]: user._id, [`${what}ByName`]: user.name });
const put = (path, values, each = '$') => Object.fromEntries(Object.entries(values).map(([k, v]) => [`${WORKS}.${each}.${path ? `${path}.` : ''}${k}`, v]));
const history = (scholar, user, note, at) => ({ statusHistory: { status: scholar.status, note, changedBy: user._id, role: user.role, at } });
const STALE = 'This was changed just now. Refresh and try again.';
const namesOf = works => works.map(w => w.name).join(', ');
// for a change: the request with its demands, and the chosen ones of them (items null: all that can go to the Research Work Coordinator)
async function findWorks(req, items) {
  const scholar = await findOpen(req, WORK_FIELDS);
  const list = phdWorkList(scholar);
  const works = !items ? list.filter(w => w.canSend.includes('rwc')) : [...new Set(items)].map(item => list.find(w => w.item === item));
  if (works.some(w => !w)) throw fail(404, 'It is not in the demands of this student any more. Refresh the page.');
  return { scholar, works };
}
// a demand has its entry in the works when something is done with it for the first time
const addWork = (scholar, w) => PhdScholar.updateOne({ _id: scholar._id, ...SENT, [`${WORKS}.item`]: { $ne: w.item } }, { $push: { [WORKS]: { item: w.item, name: w.name } } });

// the entry of a demand as it was read: nothing was sent or filled meanwhile
const asRead = w => ({ item: w.item, ...(w.byRwc ? { 'rwc.sentAt': w.rwc?.sentAt || null } : {}), 'publisher.sentAt': w.publisher?.sentAt || null, filledAt: w.filledAt });

// what is still to be done before anything can go to the Research Work Coordinator ('' when nothing is)
function sendProblem(s) {
  if (!s.topicsSaved?.confirmedAt || !s.guideName || !TOPICS.every(k => phdTopicsOf(s)[k])) return 'Fill all three topics and the guide name first, and confirm them';
  return s.phdWork.tf.meeting?.at ? '' : 'Mark the meeting first';
}

// ── POST /api/phd/tf/requests/:id/send { to: 'rwc', note } | { to: 'publisher' | 'printer', items: [demand] } ──
// To the Research Work Coordinator: the student's request, with all of its four works that are empty, and a note. To a publisher
// outside: the ticked demands are marked as sent.
exports.sendOn = asyncHandler(async (req, res) => {
  const { to } = req.body;
  const { scholar, works } = await findWorks(req, to === 'rwc' ? null : req.body.items);
  const problem = to === 'rwc' ? sendProblem(scholar) : '';
  if (problem) throw fail(400, problem);
  const note = (req.body.note || '').trim();
  if (to === 'rwc' && !note) throw fail(400, 'Write a note for the Research Work Coordinator');
  if (!works.length) throw fail(400, 'Nothing is left to send to the Research Work Coordinator');
  const cannot = works.find(w => !w.canSend.includes(to));
  if (cannot) throw fail(400, `${cannot.name} cannot be sent to ${TO[to]} now`);
  const now = new Date();
  for (const w of works) await addWork(scholar, w);
  const text = `${namesOf(works)} sent to ${TO[to]} by the TF Panel`;
  const values = { ...person('sent', req.user, now), ...(to === 'rwc' ? { note, marks: [] } : { dueAt: new Date(now.getTime() + PHD_DAYS[to] * 86400000) }) };
  // all of them or none, and only as they were read: two clicks at once send one request
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, ...phdWorksWhere(works, w => ({ ...asRead(w), 'printer.sentAt': null })), status: scholar.status },
    { $set: put('', { [to]: values }, '$[w]'), $push: history(scholar, req.user, text, now) }, phdOnWorks(works),
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  await audit(`phd_work_sent_to_${to}`, 'PhdScholar', scholar._id, req.user, { items: works.map(w => w.item), note }, `${text} (PhD scholar ${scholar.name})`);
  if (to === 'rwc') await notifyRole('PhdResearchCoordinator', { message: `New Research Work: ${namesOf(works)} of ${scholar.name}. Open Research Work to see the details.`, type: 'general' });
  await answer(req, res);
});

// ── POST /api/phd/tf/requests/:id/received { items } — the hard copies came back from Publisher 2 ──
exports.received = asyncHandler(async (req, res) => {
  const { scholar, works } = await findWorks(req, req.body.items);
  const now = new Date();
  const got = works.filter(w => w.printer && !w.printer.receivedAt);
  if (!got.length) throw fail(409, STALE);
  const text = `Hard copy of ${namesOf(got)} received from Publisher 2 by the TF Panel`;
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, ...phdWorksWhere(got, w => ({ 'printer.sentAt': w.printer.sentAt, 'printer.receivedAt': null })) },
    { $set: put('printer', person('received', req.user, now), '$[w]'), $push: history(scholar, req.user, text, now) }, phdOnWorks(got),
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  await audit('phd_work_copies_received', 'PhdScholar', scholar._id, req.user, { items: got.map(w => w.item) }, `${text} (PhD scholar ${scholar.name})`);
  await answer(req, res);
});

// what the Research Work Coordinator sent for approval: decided once, on the work that was read
async function decide(req, change, text, action) {
  const { scholar, works: [w] } = await findWorks(req, [req.params.item]);
  if (!w.rwc?.doneAt) throw fail(400, 'The Research Work Coordinator has not sent this work for approval');
  if (w.rwc.confirmedAt) throw fail(400, 'This work is already approved');
  const now = new Date();
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, ...phdWorkWhere({ item: w.item, 'rwc.doneAt': w.rwc.doneAt, 'rwc.confirmedAt': null }), status: scholar.status },
    (() => { const { $push, ...rest } = change(now); return { ...rest, $push: { ...$push, ...history(scholar, req.user, `${w.name}: ${text}`, now) } }; })(),
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  await audit(action, 'PhdScholar', scholar._id, req.user, { item: w.item, doneAt: w.rwc.doneAt }, `${w.name}: ${text} (PhD scholar ${scholar.name})`);
  return { scholar, w };
}

// ── POST /api/phd/tf/requests/:id/works/:item/confirm — the final approval ──
exports.confirm = asyncHandler(async (req, res) => {
  const { scholar, w } = await decide(req, now => ({ $set: put('rwc', person('confirmed', req.user, now)) }), 'verified and confirmed by the TF Panel', 'phd_work_tf_confirmed');
  await notifyRole('PhdResearchCoordinator', { message: `${w.name} of ${scholar.name} is verified and confirmed by the TF Panel.`, type: 'general' });
  await answer(req, res);
});

// ── POST /api/phd/tf/requests/:id/works/:item/send-back { note } — something is to be changed: back to the Research Work
// Coordinator, into the popup again; a new countdown starts with OK on it ──
exports.sendBack = asyncHandler(async (req, res) => {
  const note = req.body.note.trim();
  if (!note) throw fail(400, 'Write what is to be changed');
  const { scholar, w } = await decide(req, now => ({
    $set: put('rwc', { back: { at: now, by: req.user._id, byName: req.user.name, note } }),
    $push: put('rwc', { marks: { state: 'back', at: now, note, by: req.user._id, byName: req.user.name } }),
    $unset: put('rwc', Object.fromEntries(['doneAt', 'doneBy', 'doneByName', 'acceptedAt', 'acceptedBy'].map(k => [k, 1]))),
  }), `sent back to the Research Work Coordinator by the TF Panel: ${note}`, 'phd_work_tf_sent_back');
  await notifyRole('PhdResearchCoordinator', { message: `${w.name} of ${scholar.name} is sent back by the TF Panel: ${note}`, type: 'general' });
  await answer(req, res);
});

// a link as it is typed: with or without https://. '' when nothing is typed; only a web address is taken
function cleanLink(value) {
  const typed = String(value ?? '').trim();
  if (!typed) return '';
  let url = null;
  try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`); } catch { /* not an address */ }
  if (!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || typed.length > 1000) throw fail(400, 'Check the link. It has to be a web address.');
  return url.href;
}

// ── POST /api/phd/tf/requests/:id/works/:item/fill (a form: data { link }, file) — the final PDF and / or the link ──
// The demand is ticked by it, and what is uploaded stands on it in PhD Inventory. Without either it is only marked as done. For one
// that is with Publisher 1 it is what was received. Filled again: a new file takes the place of the old one.
exports.fill = withUploads(async (req, res) => {
  const { scholar, works: [w] } = await findWorks(req, [req.params.item]);
  const link = cleanLink(readData(req).link);
  if (w.auto) throw fail(400, `${w.name} is filled by itself`);
  if (w.state === 'rwc') throw fail(400, 'This is with the Research Work Coordinator. It can be filled after you approve it.');
  if (req.file && !/\.(pdf|jpe?g|png|webp)$/i.test(req.file.originalname || '')) throw fail(400, 'Upload a PDF or a photo (JPG, PNG)');
  if (w.done && !req.file && link === w.link) return answer(req, res);   // nothing is changed
  if (w.state === 'publisher' && !req.file && !link) throw fail(400, 'Upload the PDF or write the link that was received');
  const now = new Date();
  const file = req.file && { fileUrl: `/uploads/${req.file.filename}`, fileName: req.file.originalname.trim().slice(0, 160), sizeKb: Math.round(req.file.size / 1024), uploadedAt: now };
  await addWork(scholar, w);
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, ...phdWorkWhere({ ...asRead(w), 'file.fileUrl': w.file?.fileUrl || null }), status: scholar.status },
    { $set: { ...put('', { name: w.name, link, ...(file ? { file } : {}), ...(w.filledAt ? {} : person('filled', req.user, now)) }), ...(w.state === 'publisher' ? put('publisher', person('received', req.user, now)) : {}) } },
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  const item = phdItemList(scholar, 'demands').find(i => String(i._id) === w.item);
  if (!item.done) await markItem(scholar, 'demands', item, true, req.user);
  const text = `${w.name} ${w.state === 'publisher' ? 'received from Publisher 1' : file ? 'uploaded' : w.done ? 'changed' : 'marked as done'} by the TF Panel`;
  await PhdScholar.updateOne({ _id: scholar._id }, { $push: history(scholar, req.user, text, now) });
  await audit('phd_work_filled', 'PhdScholar', scholar._id, req.user, { item: w.item, before: { file: w.file, link: w.link }, after: { file: file || w.file, link } }, `${text} (PhD scholar ${scholar.name})`);
  await answer(req, res);
});

// ── POST /api/phd/tf/requests/:id/works/:item/undo { what: 'fill' | 'publisher' | 'printer' } — it was marked by mistake ──
// fill: the file, the link and the tick go (a tick of PhD Inventory stays); publisher: it was not sent; printer: the last mark of the
// hard copy goes, received first, then sent.
const UNDO = {
  fill:      { can: w => w.filledAt && !w.printer, problem: 'Take the hard copy mark off first', off: () => ({ ...put('', { file: 1, link: 1, filledAt: 1, filledBy: 1, filledByName: 1 }), ...put('publisher', { receivedAt: 1, receivedBy: 1, receivedByName: 1 }) }), text: 'filled mark' },
  publisher: { can: w => w.state === 'publisher', problem: 'It is not with Publisher 1 now', off: () => put('', { publisher: 1 }), text: 'Publisher 1 mark' },
  printer:   { can: w => w.printer, problem: 'It is not sent for a hard copy', off: w => (w.printer.receivedAt ? put('printer', { receivedAt: 1, receivedBy: 1, receivedByName: 1 }) : put('', { printer: 1 })), text: 'hard copy mark' },
};
exports.undo = asyncHandler(async (req, res) => {
  const { scholar, works: [w] } = await findWorks(req, [req.params.item]);
  const step = UNDO[req.body.what];
  if (!step.can(w)) throw fail(400, step.problem);
  const now = new Date();
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, ...phdWorkWhere({ item: w.item, filledAt: w.filledAt, 'publisher.receivedAt': w.publisher?.receivedAt || null, 'printer.sentAt': w.printer?.sentAt || null, 'printer.receivedAt': w.printer?.receivedAt || null }) },
    { $unset: step.off(w), $push: history(scholar, req.user, `${w.name}: ${step.text} taken off by the TF Panel`, now) },
  );
  if (!saved.modifiedCount) throw fail(409, STALE);
  if (req.body.what === 'fill') {
    const item = phdItemList(scholar, 'demands').find(i => String(i._id) === w.item);
    if (item.done && await User.exists({ _id: item.doneBy?._id, role: 'PhdTf' })) await markItem(scholar, 'demands', item, false, req.user);
  }
  await audit('phd_work_undone', 'PhdScholar', scholar._id, req.user, { item: w.item, what: req.body.what, before: { file: w.file, link: w.link, publisher: w.publisher, printer: w.printer } }, `${w.name}: ${step.text} taken off by the TF Panel (PhD scholar ${scholar.name})`);
  await answer(req, res);
});

const at = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const verifiedKeys = result => Object.entries(result?.checks || {}).filter(([, c]) => c.state === 'verified').map(([key]) => key);

// ── PUT /api/phd/tf/requests/:id/topics { topics: { thesis, rp1, rp2 }, guideName, savedAt } ──
// The TF Panel fills the topics and the guide's name, and confirms them with it; any of them can stay empty for now. thesis is
// the ONE topic of the synopsis and the thesis; each research paper (rp1, rp2) has its own. The letters take what is confirmed
// (utils/phdTopics.js). They are also seen in the student's details, and on the lines "Guide" and "Topics" of the demands, which
// are ticked when the guide / all three topics are filled.
// savedAt: of what was on screen (null: nothing saved yet), so that one login does not write over another's
exports.saveTopics = asyncHandler(async (req, res) => {
  const scholar = await findOpen(req, `demands ${CHECK_FIELDS.replace('phdWork.tf.sentAt', '')}`);
  const line = v => v.trim().replace(/\s+/g, ' ');
  const before = { ...phdTopicsOf(scholar), guide: scholar.guideName || '' };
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
        $set: { topics: { ...topics, synopsis: topics.thesis }, guideName: guide, topicsSaved: { at: now, by: req.user._id, byName: req.user.name, confirmedAt: now } },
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
      if (filled || await User.exists({ _id: item.doneBy?._id, role: 'PhdTf' })) await markItem(scholar, 'demands', item, filled, req.user);
    }
    // letters that were verified and print something else now
    const verified = new Set(verifiedKeys(entranceResultView(await find(req.params.id, `name status ${CHECK_FIELDS}`))));
    const again = verifiedKeys(entranceResultView(scholar)).filter(key => !verified.has(key)).map(key => PHD_CHECKED[key].name);
    if (again.length) {
      await notifyRole('PhdAccountant', { message: `The TF Panel confirmed new topics or a new guide for PhD scholar ${scholar.name}. Verify again: ${again.join(', ')}. Open Deliverable Soft Copy Verification.`, type: 'general' });
    }
    if (TOPICS.some(k => changed.includes(k))) await tellRwc(scholar, 'the topics');   // the guide is not theirs to know
  }
  await answer(req, res);
});
