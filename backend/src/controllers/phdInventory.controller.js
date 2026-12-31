// PhD Inventory: two lists for every PhD student, kept by the PhD Inventory login.
//  - demands:      what we take from the student (a tick = received)
//  - deliverables: what we send to the student  (a tick = sent)
// The fixed items (utils/phdItems.js) stand in every student's list from the start; more can be added for one student.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const { audit, notifyRole } = require('../utils/helpers');
const { PHD_CHECKED, phdCheckMissing } = require('../utils/phdChecks');
const { PHD_TIMELINE_STATUSES } = require('../utils/phdTimeline');
const { PHD_FIXED_ITEMS, savedOf, phdItemList, phdItemLists } = require('../utils/phdItems');
const { scheduleUpdate, generateEntranceResult, entranceResultView, FIRST_NUMBER } = require('../utils/phdEntranceResult');
const { phdConfirmed, phdWithTf } = require('../utils/phdTopics');
const { phdAskedOf, phdItemRequestsView, phdRequestGranted } = require('../utils/phdItemRequests');
const { phdWorkStage } = require('../utils/phdWork');
const PhdCounter = require('../models/PhdCounter');
const { view, fullScholar } = require('./phd.controller');

const fail = (status, message) => Object.assign(new Error(message), { status });
const LISTS = { demands: { one: 'Demand', done: 'received' }, deliverables: { one: 'Deliverable', done: 'sent' } };
const MAX_ITEMS = 60;

// names typed one on each line, without repeats
function cleanNames(input) {
  const list = Array.isArray(input) ? input : String(input ?? '').split('\n');
  const names = new Map();
  for (const x of list) {
    const name = String(x ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()];
}

async function studentFor(req, fields) {
  const scholar = mongoose.isValidObjectId(req.params.id) ? await PhdScholar.findById(req.params.id).select(`name status ${fields}`).lean() : null;
  if (!scholar || scholar.status === 'Draft') throw fail(404, 'PhD scholar not found');
  if (!PHD_TIMELINE_STATUSES.includes(scholar.status)) {
    throw fail(400, scholar.status === 'Cancelled' ? 'This admission is cancelled' : 'The PhD Coordinator has not sent this admission on yet');
  }
  return scholar;
}
exports.studentFor = studentFor;   // phdItemRequests.controller.js
async function loadFor(req) {
  const list = req.params.list;
  if (!Object.hasOwn(LISTS, list)) throw fail(404, 'List not found');
  const scholar = await studentFor(req, `${list} phdWork.selected phdWork.status phdWork.orcidId phdWork.forwardedAt phdWork.tf.works`);
  return { list, words: LISTS[list], scholar, items: phdItemList(scholar, list) };
}
function findItem(items, id) {
  const item = items.find(i => String(i._id) === String(id));
  if (!item) throw fail(404, 'It is not in the list any more');
  return item;
}
const done = async (res, scholar) => res.json(view(await fullScholar(scholar._id)));

// ── GET /api/phd/inventory — every PhD student with both lists ──
// what a row of the inventory is read with (the letters are made from these; phdNav.controller.js counts with them too)
const TF_FIELDS = 'topics guideName topicsSaved phdWork.selected phdWork.status phdWork.orcidId phdWork.tf.sentAt';   // what the TF Panel filled, and whether the scholar is with it
const INVENTORY_FIELDS = 'name phone subject universityName session status enrollmentNumber registrationMode entranceForm.faculty center demands deliverables coordinatorCheck.at gender fatherName motherName address city state pinCode entranceForm.maritalStatus entranceResult deliverableChecks researchTopic itemRequests phdWork.forwardedAt phdWork.tf.works ' + TF_FIELDS;
exports.INVENTORY_FIELDS = INVENTORY_FIELDS;
// coordinatorRequests: what the PhD Coordinator asked the PhD Accountant for (utils/phdItemRequests.js)
function inventoryRow({ phdWork, ...row }) {
  const lists = phdItemLists({ ...row, phdWork }), entranceResult = entranceResultView({ ...row, phdWork });
  return { ...row, workStage: phdWorkStage(phdWork), ...lists, entranceResult, coordinatorRequests: phdItemRequestsView({ ...row, phdWork }, lists.deliverables, entranceResult) };
}
exports.inventoryRow = inventoryRow;

exports.list = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find({ status: { $in: PHD_TIMELINE_STATUSES } })
    .select(INVENTORY_FIELDS)
    .populate('center', 'name city')
    .populate('entranceResult.savedBy', 'name')
    .populate('demands.doneBy deliverables.doneBy', 'name')
    .sort({ 'coordinatorCheck.at': -1, submittedAt: -1 })
    .lean();
  res.json(rows.map(inventoryRow));
});

// ── POST /api/phd/scholars/:id/items/:list { names } — add to a list ──
exports.add = asyncHandler(async (req, res) => {
  const { list, words, scholar, items } = await loadFor(req);
  const names = cleanNames(req.body?.names);
  if (!names.length) throw fail(400, 'Write what to add to the list');
  const has = new Set(items.map(i => i.name.toLowerCase()));
  const fresh = names.filter(n => !has.has(n.toLowerCase()));
  if (!fresh.length) throw fail(400, names.length === 1 ? `"${names[0]}" is already in the list` : 'All of these are already in the list');
  if (items.length + fresh.length > MAX_ITEMS) throw fail(400, `A list can hold ${MAX_ITEMS} items`);
  await PhdScholar.updateOne({ _id: scholar._id }, { $push: { [list]: { $each: fresh.map(name => ({ name, addedBy: req.user._id, addedAt: new Date() })) } } });
  await audit('phd_item_added', 'PhdScholar', scholar._id, req.user, { list, names: fresh }, `${words.one} added for PhD scholar ${scholar.name}: ${fresh.join(', ')}`);
  await done(res, scholar);
});

// a tick on one line of a list, or the tick taken off (item: as phdItemList gives it). at: when it was done, if not now
async function markItem(scholar, list, item, on, user, at = new Date()) {
  const by = { doneAt: at, doneBy: user._id };
  const mark = match => PhdScholar.updateOne(
    { _id: scholar._id, [list]: { $elemMatch: match } },
    on ? { $set: { [`${list}.$.done`]: true, [`${list}.$.doneAt`]: by.doneAt, [`${list}.$.doneBy`]: by.doneBy } }
      : { $set: { [`${list}.$.done`]: false }, $unset: { [`${list}.$.doneAt`]: 1, [`${list}.$.doneBy`]: 1 } },
  );
  const saved = item.fixed ? savedOf(scholar[list] || [], PHD_FIXED_ITEMS[list].find(f => f.key === item._id)) : item;
  if (saved) await mark({ _id: saved._id });
  else {   // a fixed item ticked for the first time: its line is saved now (once, also when two people tick it together)
    const first = await PhdScholar.updateOne({ _id: scholar._id, [`${list}.key`]: { $ne: item._id } }, { $push: { [list]: { key: item._id, name: item.name, done: true, ...by, addedBy: user._id, addedAt: by.doneAt } } });
    if (!first.modifiedCount) await mark({ key: item._id });
  }
  const words = LISTS[list];
  await audit('phd_item_ticked', 'PhdScholar', scholar._id, user, { list, name: item.name, done: on }, `${words.one} "${item.name}" of PhD scholar ${scholar.name} ${on ? `marked ${words.done}` : `marked not ${words.done}`}`);
}
exports.markItem = markItem;   // the TF Panel's topics and guide tick their demands too (phdTf.controller.js)

// ── PATCH /api/phd/scholars/:id/items/:list/:itemId { done } — tick or take the tick off ──
exports.tick = asyncHandler(async (req, res) => {
  const { list, scholar, items } = await loadFor(req);
  const item = findItem(items, req.params.itemId);
  if (typeof req.body?.done !== 'boolean') throw fail(400, 'Tick or untick');
  const on = req.body.done;
  if (on !== !!item.done && item.locked) throw fail(400, item.locked);
  if (on !== !!item.done) await markItem(scholar, list, item, on, req.user);   // ticked twice: who ticked it first stays
  await done(res, scholar);
});

exports.saveCourseMarks = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, CHECK_FIELDS);
  if (!scholar.entranceResult?.date || !scholar.enrollmentNumber) throw fail(409, 'Registration details are incomplete');
  const { savedAt, sample, verifiedAt, ...fields } = req.body;
  if (sample) throw fail(400, 'Test marks cannot be saved as course marks');
  if (fields.start >= fields.end || fields.end > fields.issued) throw fail(400, 'Check the course period and issue date');
  if ([0, 6].includes(new Date(fields.issued).getUTCDay()) && fields.issued !== entranceResultView(scholar)?.scheduledMarksheet) throw fail(400, 'Choose a weekday for the issue date');
  const record = { ...fields, savedAt: new Date(), savedBy: req.user._id };
  const updated = await PhdScholar.updateOne({
    _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, enrollmentNumber: scholar.enrollmentNumber,
    'entranceResult.courseMarks.savedAt': savedAt,
    'entranceResult.courseMarks.verifiedAt': verifiedAt ?? null,
  }, { $set: { ...scheduleUpdate(scholar), 'entranceResult.courseMarks': record } }, { runValidators: true });
  if (!updated.modifiedCount) throw fail(409, 'Details changed. Refresh Inventory and try again');
  await audit('phd_course_marks_saved', 'PhdScholar', scholar._id, req.user,
    { before: scholar.entranceResult.courseMarks, after: record }, 'Course work marks saved for ' + scholar.name);
  await done(res, scholar);
});

async function courseRecord(req) {
  const scholar = await studentFor(req, 'enrollmentNumber entranceResult.courseMarks deliverableChecks.course_work_marksheet itemRequests');
  mayOpen(req, scholar, 'course_work_marksheet');
  const marks = scholar.entranceResult?.courseMarks;
  if (!marks?.savedAt || marks.scores?.length !== 4) throw fail(400, 'Save all four course marks first');
  if (!scholar.enrollmentNumber || marks.enrollmentNumber !== scholar.enrollmentNumber) {
    throw fail(409, 'Enrollment number must match the university registration');
  }
  return { scholar, marks };
}

exports.verifyCourseMarks = asyncHandler(async (req, res) => {
  const { scholar, marks } = await courseRecord(req);
  if (+marks.savedAt !== Date.parse(req.body.savedAt)) throw fail(409, 'Marks changed. Refresh and review again');
  // a request of PhD Inventory is answered by this verification (utils/phdChecks.js); without a request only the marks are verified
  const sent = scholar.deliverableChecks?.course_work_marksheet || {};
  const asked = phdAskedOf(scholar, 'course_work_marksheet');   // by the PhD Coordinator: answered by it too
  const waiting = !!asked && !(asked.verifiedAt && marks.verifiedAt && sent.requestedAt && sent.verifiedAt);
  const answer = verifiedAt => (sent.requestedAt || asked ? {
    ...(sent.requestedAt ? {} : sentByCoordinator('deliverableChecks.course_work_marksheet.', asked)),
    'deliverableChecks.course_work_marksheet.verifiedAt': verifiedAt, 'deliverableChecks.course_work_marksheet.verifiedBy': req.user._id,
    'deliverableChecks.course_work_marksheet.verifiedByName': req.user.name, ...phdRequestGranted(waiting ? asked : null, req.user, verifiedAt).set,
  } : {});
  const { options } = phdRequestGranted(waiting ? asked : null, req.user);
  if (marks.verifiedAt && ((sent.requestedAt && !sent.verifiedAt) || waiting)) {   // marks verified before they were asked for: verified again for the request
    const verifiedAt = new Date();
    const updated = await PhdScholar.updateOne({
      _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, 'entranceResult.courseMarks.savedAt': marks.savedAt, 'entranceResult.courseMarks.verifiedAt': marks.verifiedAt,
    }, { $set: answer(verifiedAt) }, options);
    if (!updated.modifiedCount) throw fail(409, 'Record changed. Refresh and review again');
    await audit('phd_deliverable_verified', 'PhdScholar', scholar._id, req.user, { deliverable: 'course_work_marksheet', verifiedAt }, 'Course work marksheet of PhD scholar ' + scholar.name + ' verified by the PhD Accountant');
    if (sent.requestedAt && !sent.verifiedAt) await tellVerified(PHD_CHECKED.course_work_marksheet, scholar);
    if (waiting) await tellCoordinator(PHD_CHECKED.course_work_marksheet, scholar);
  }
  if (!marks.verifiedAt) {
    const verifiedAt = new Date();
    const updated = await PhdScholar.updateOne({
      _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, enrollmentNumber: marks.enrollmentNumber,
      'entranceResult.courseMarks.savedAt': marks.savedAt, 'entranceResult.courseMarks.verifiedAt': null,
    }, { $set: {
      'entranceResult.courseMarks.verifiedAt': verifiedAt, 'entranceResult.courseMarks.verifiedBy': req.user._id,
      ...answer(verifiedAt),
    } }, options);
    if (!updated.modifiedCount) throw fail(409, 'Record changed. Refresh and review again');
    await audit('phd_course_marks_verified', 'PhdScholar', scholar._id, req.user,
      { marks, verifiedAt }, 'Course work marks verified for ' + scholar.name);
    if (sent.requestedAt) await tellVerified(PHD_CHECKED.course_work_marksheet, scholar);
    if (waiting) await tellCoordinator(PHD_CHECKED.course_work_marksheet, scholar);
  }
  await done(res, scholar);
});

// the PhD Coordinator opens only what was asked for and verified for that
function mayOpen(req, scholar, key) {
  if (req.user.role === 'PhdCoordinator' && !phdAskedOf(scholar, key)?.verifiedAt) throw fail(403, 'Request it from the PhD Accountant first');
}
const registrarSignature = () => require('node:fs/promises').readFile(require.resolve('../utils/phdRegistrarSignature.png'), 'base64');

exports.verifiedCourseMarks = asyncHandler(async (req, res) => {
  const { scholar, marks } = await courseRecord(req);
  const sent = scholar.deliverableChecks?.course_work_marksheet;
  if (!marks.verifiedAt || !marks.verifiedBy) throw fail(409, 'Accountant verification required');
  // PhD Inventory: only what was sent to the accountant and verified for that
  if (['PhdInventory', 'PhdCoordinator'].includes(req.user.role) && !(sent?.requestedAt && sent?.verifiedAt)) throw fail(409, 'Accountant verification required');
  const signature = await registrarSignature();
  res.set('Cache-Control', 'private, no-store').json({ marks, signature });
});

// ── Verification of the documents made here (utils/phdChecks.js) ──
const CHECK_FIELDS = 'subject session fatherName motherName gender address city state pinCode entranceForm.maritalStatus entranceForm.faculty registrationMode enrollmentNumber entranceResult deliverableChecks researchTopic itemRequests ' + TF_FIELDS;
exports.CHECK_FIELDS = CHECK_FIELDS;
exports.openResearchLetter = asyncHandler(async (req, res) => {
  const { key } = req.params;
  if (!['guide_allotment_letter', 'synopsis_letter', 'rdc_letter', 'pre_thesis_letter', 'thesis_letter', 'viva_voce_letter', 'notification'].includes(key)) throw fail(404, 'Unknown research letter');
  const scholar = await studentFor(req, CHECK_FIELDS);
  mayOpen(req, scholar, key);
  const result = entranceResultView(scholar);
  const preview = ['PhdAccountant', 'Admin'].includes(req.user.role);
  if (!result || (!preview && result.checks[key].state !== 'verified')) throw fail(409, 'Verify this letter first');
  const director = ['thesis_letter', 'viva_voce_letter', 'notification'].includes(key) ? undefined : await require('node:fs/promises').readFile(require.resolve('../utils/phdDirectorSignature.png'), 'base64');
  const deputy = ['rdc_letter', 'thesis_letter', 'viva_voce_letter', 'notification'].includes(key) ? await registrarSignature() : undefined;
  res.set('Cache-Control', 'private, no-store').json({ letter: result[PHD_CHECKED[key].part], director, deputy });
});

const editResearch = (part, label, action) => asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, CHECK_FIELDS);
  const before = entranceResultView(scholar)?.[part];
  if (!before) throw fail(409, 'Generate the entrance result first');
  const { savedAt, ...changes } = req.body;
  if (part === 'rdc' && (changes.meeting || before.meeting) > (changes.date || before.isoDate)) throw fail(400, 'The meeting cannot follow the RDC letter');
  const prefix = 'entranceResult.' + part + 'Edits.';
  const set = { [prefix + 'savedAt']: new Date(), [prefix + 'savedBy']: req.user._id };
  for (const [key, value] of Object.entries(changes)) set[prefix + key] = value;
  const updated = await PhdScholar.updateOne({ _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, [prefix + 'savedAt']: savedAt }, { $set: set }, { runValidators: true });
  if (!updated.modifiedCount) throw fail(409, 'Letter changed. Refresh and try again');
  await audit(action, 'PhdScholar', scholar._id, req.user, { before, changes }, label + ' corrected for ' + scholar.name);
  await done(res, scholar);
});
exports.editRdcLetter = editResearch('rdc', 'RDC letter', 'phd_rdc_letter_edited');
exports.editViva = editResearch('viva', 'Viva-Voce letter', 'phd_viva_edited');
exports.editNotification = editResearch('notification', 'Notification letter', 'phd_notification_edited');
exports.editThesis = editResearch('thesis', 'Thesis certificate', 'phd_thesis_edited');
exports.editPreThesis = editResearch('preThesis', 'Pre-thesis certificate', 'phd_pre_thesis_edited');

exports.verifiedCourseCertificate = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, CHECK_FIELDS);
  mayOpen(req, scholar, 'course_work_certificate');
  const result = entranceResultView(scholar);
  if (!result?.certificate || result.checks.course_work_certificate.state !== 'verified') {
    throw fail(409, 'Certificate verification required. Refresh and review again.');
  }
  res.set('Cache-Control', 'private, no-store').json({ certificate: result.certificate, signature: await registrarSignature() });
});

const tellVerified = (doc, scholar) => notifyRole('PhdInventory', { message: `${doc.name} of PhD scholar ${scholar.name} is verified by the PhD Accountant. It can be opened in PhD Inventory.`, type: 'general' });
const tellCoordinator = (doc, scholar) => notifyRole('PhdCoordinator', { message: `${doc.name} of PhD scholar ${scholar.name} is verified. Open PhD Deliverable Soft Copy to download it.`, type: 'general' });
// asked for by the PhD Coordinator only: verified for that, it is verified for PhD Inventory too
const sentByCoordinator = (at, asked) => ({ [`${at}requestedAt`]: asked.requestedAt, [`${at}requestedBy`]: asked.requestedBy, [`${at}requestedByName`]: asked.requestedByName });
async function checkFor(req) {
  const key = req.params.key;
  if (!Object.hasOwn(PHD_CHECKED, key)) throw fail(404, 'This deliverable has no document to verify');
  const scholar = await studentFor(req, CHECK_FIELDS);
  const result = entranceResultView(scholar);
  if (!result) throw fail(400, 'Generate the entrance result first');
  const missing = phdCheckMissing(key, result, scholar);
  if (missing.length) throw fail(400, `Needed first: ${missing.join(', ')}`);
  return { doc: PHD_CHECKED[key], scholar, check: result.checks[key], at: `deliverableChecks.${key}.` };
}

// ── POST /api/phd/scholars/:id/deliverables/:key/request — PhD Inventory sends a document to the PhD Accountant ──
exports.requestCheck = asyncHandler(async (req, res) => {
  const { doc, scholar, check, at } = await checkFor(req);
  if (check.state === 'none') {
    const saved = await PhdScholar.updateOne({ _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, [`${at}requestedAt`]: null },
      { $set: { [`${at}requestedAt`]: new Date(), [`${at}requestedBy`]: req.user._id, [`${at}requestedByName`]: req.user.name } });
    if (saved.modifiedCount) {
      await audit('phd_deliverable_sent_for_verification', 'PhdScholar', scholar._id, req.user, { deliverable: req.params.key }, `${doc.name} of PhD scholar ${scholar.name} sent to the PhD Accountant for verification`);
      await notifyRole('PhdAccountant', { message: `${doc.name} of PhD scholar ${scholar.name} is sent to you for verification. Open Deliverable Soft Copy Verification.`, type: 'general' });
    }
  }
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/deliverables/:key/verify { hash } — the PhD Accountant read the letter and it is correct ──
// hash: of the letter as the accountant saw it, so a letter changed meanwhile is not verified unread.
// (The marksheet is verified in its own window: POST …/course-marks/verify.)
exports.verifyCheck = asyncHandler(async (req, res) => {
  const { doc, scholar, check, at } = await checkFor(req);
  if (!doc.printed) throw fail(400, 'Open the marksheet and verify it there');
  const asked = phdAskedOf(scholar, req.params.key);   // by the PhD Coordinator
  const waiting = !!asked && !(asked.verifiedAt && check.state === 'verified');
  if (check.state === 'none' && !asked) throw fail(400, 'Nobody has sent it for verification');
  if (req.body.hash !== check.hash) throw fail(409, 'The letter changed. Read it again, then verify.');
  if (check.state !== 'verified' || waiting) {
    const now = new Date(), grant = phdRequestGranted(waiting ? asked : null, req.user, now);
    const saved = await PhdScholar.updateOne({ _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES } }, { $set: {
      ...(check.state === 'verified' ? {} : { ...scheduleUpdate(scholar), [`${at}verifiedAt`]: now, [`${at}verifiedBy`]: req.user._id, [`${at}verifiedByName`]: req.user.name, [`${at}verifiedHash`]: check.hash }),
      ...(check.state === 'none' ? sentByCoordinator(at, asked) : {}), ...grant.set,
    } }, grant.options);
    if (!saved.modifiedCount) throw fail(409, 'This admission was changed just now. Refresh and try again.');
    await audit('phd_deliverable_verified', 'PhdScholar', scholar._id, req.user, { deliverable: req.params.key, hash: check.hash }, `${doc.name} of PhD scholar ${scholar.name} verified by the PhD Accountant`);
    if (['requested', 'changed'].includes(check.state)) await tellVerified(doc, scholar);
    if (waiting) await tellCoordinator(doc, scholar);
  }
  await done(res, scholar);
});

// ── PATCH /api/phd/scholars/:id/course-certificate { savedAt, date?, name?, … } — the PhD Accountant corrects the certificate ──
// savedAt: of the corrections the accountant had on screen (null: none yet)
exports.editCourseCertificate = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, CHECK_FIELDS);
  const certificate = entranceResultView(scholar)?.certificate;
  if (!certificate) throw fail(409, 'The certificate is made after the marksheet is verified with the result Pass');
  const { savedAt, ...changes } = req.body;
  const realDay = iso => { const d = new Date(iso + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? d : null; };
  if (changes.date) {
    const day = realDay(changes.date);
    if (!day) throw fail(400, 'Choose a valid certificate date');
    if ([0, 6].includes(day.getUTCDay()) && changes.date !== entranceResultView(scholar)?.scheduledMarksheet) throw fail(400, 'Choose a weekday for the certificate date');
    if (changes.date < certificate.minDate) throw fail(400, 'The certificate cannot be dated before the marksheet');
  }
  if (changes.registrationDate && !realDay(changes.registrationDate.split('/').reverse().join('-'))) throw fail(400, 'Write the registration date as DD/MM/YYYY');
  if (!Object.keys(changes).length) return done(res, scholar);
  const prefix = 'entranceResult.certificateEdits.';
  const set = { [prefix + 'savedAt']: new Date(), [prefix + 'savedBy']: req.user._id };
  for (const [key, value] of Object.entries(changes)) set[prefix + key] = value;
  const updated = await PhdScholar.updateOne({ _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, [prefix + 'savedAt']: savedAt }, { $set: set }, { runValidators: true });
  if (!updated.modifiedCount) throw fail(409, 'The certificate changed. Refresh and try again');
  await audit('phd_course_certificate_edited', 'PhdScholar', scholar._id, req.user, { before: certificate, changes }, 'Course work certificate corrected for ' + scholar.name);
  await done(res, scholar);
});

// ── PATCH /api/phd/scholars/:id/guide-allotment — the PhD Accountant's corrections on the Guide / Supervisor Allotment Letter ──
// { savedAt (of what he had on screen; null: nothing saved yet), date, name, faculty, supervisorName, designation, department }
exports.editGuideAllotment = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, CHECK_FIELDS);
  const guide = entranceResultView(scholar)?.guide;
  if (!guide) throw fail(409, 'Generate the entrance result first');
  const { savedAt, ...changes } = req.body;
  if (changes.date) {
    const day = new Date(changes.date + 'T00:00:00Z');
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== changes.date) throw fail(400, 'Choose a valid letter date');
    if (changes.date < guide.minDate) throw fail(400, 'The guide cannot be allotted before the Ph.D. registration');
  }
  if (!Object.keys(changes).length) return done(res, scholar);
  const prefix = 'entranceResult.guideAllotment.';
  const set = { [prefix + 'savedAt']: new Date(), [prefix + 'savedBy']: req.user._id };
  for (const [key, value] of Object.entries(changes)) set[prefix + key] = value;
  const updated = await PhdScholar.updateOne({ _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, [prefix + 'savedAt']: savedAt }, { $set: set }, { runValidators: true });
  if (!updated.modifiedCount) throw fail(409, 'The letter changed. Refresh and try again');
  await audit('phd_guide_allotment_edited', 'PhdScholar', scholar._id, req.user, { before: guide, changes }, 'Guide allotment letter corrected for ' + scholar.name);
  await done(res, scholar);
});

// ── PUT /api/phd/scholars/:id/research-topic { topic } — PhD Inventory writes the topic of research ──
// It is printed on the Synopsis Letter: a change after that letter was verified needs its verification again. Not for a
// scholar whose Research Work is with the TF Panel: there the topic is the one the TF Panel confirms.
exports.saveResearchTopic = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, 'researchTopic ' + TF_FIELDS);
  if (phdWithTf(scholar) || phdConfirmed(scholar).synopsis) throw fail(400, 'The TF Panel fills the topic of this student. It comes on the letter when the TF Panel confirms it.');
  const { topic } = req.body, before = scholar.researchTopic || '';
  if (topic !== before) {
    const saved = await PhdScholar.updateOne({ _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES } }, { $set: { researchTopic: topic } }, { runValidators: true });
    if (!saved.matchedCount) throw fail(409, 'This admission was changed just now. Refresh and try again.');
    await audit('phd_research_topic_saved', 'PhdScholar', scholar._id, req.user, { before, topic }, 'Topic of research ' + (before ? 'changed' : 'written') + ' for ' + scholar.name);
  }
  await done(res, scholar);
});

// ── PATCH /api/phd/scholars/:id/synopsis-letter — the PhD Accountant's corrections on the Synopsis Letter ──
// { savedAt (of what he had on screen; null: nothing saved yet), date, name, department, supervisorName, topic }
exports.editSynopsisLetter = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, CHECK_FIELDS);
  const synopsis = entranceResultView(scholar)?.synopsis;
  if (!synopsis) throw fail(409, 'Generate the entrance result first');
  const { savedAt, topic, ...changes } = req.body;
  if (changes.date) {
    const day = new Date(changes.date + 'T00:00:00Z');
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== changes.date) throw fail(400, 'Choose a valid letter date');
    if (changes.date < synopsis.minDate) throw fail(400, 'The synopsis letter cannot be dated before the course work marksheet');
  }
  if (topic === undefined && !Object.keys(changes).length) return done(res, scholar);
  const prefix = 'entranceResult.synopsisEdits.';
  const set = { [prefix + 'savedAt']: new Date(), [prefix + 'savedBy']: req.user._id };
  if (topic !== undefined) set[phdConfirmed(scholar).synopsis ? prefix + 'topic' : 'researchTopic'] = topic;
  for (const [key, value] of Object.entries(changes)) set[prefix + key] = value;
  const updated = await PhdScholar.updateOne({ _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, [prefix + 'savedAt']: savedAt }, { $set: set }, { runValidators: true });
  if (!updated.modifiedCount) throw fail(409, 'The letter changed. Refresh and try again');
  await audit('phd_synopsis_letter_edited', 'PhdScholar', scholar._id, req.user, { before: synopsis, changes: req.body }, 'Synopsis letter corrected for ' + scholar.name);
  await done(res, scholar);
});

function editLetter(kind) {
  return asyncHandler(async (req, res) => {
    const scholar = await studentFor(req, CHECK_FIELDS);
    const result = entranceResultView(scholar);
    if (!result) throw fail(409, 'Generate the entrance result first');
    const registration = kind === 'registration';
    const { savedAt, sourceSavedAt, offerSavedAt, date, ...changes } = req.body;
    const letter = result[kind];
    if (date && !letter.dateOptions.includes(date)) throw fail(400, 'Select an available letter date');
    const base = registration ? result.offer.isoDate : result.date;
    if (date) changes.dayOffset = (Date.parse(date) - Date.parse(base)) / 86400000;
    const prefix = 'entranceResult.' + kind + 'Edits.';
    const set = { [prefix + 'savedAt']: new Date(), [prefix + 'savedBy']: req.user._id };
    for (const [key, value] of Object.entries(changes)) set[prefix + key] = value;
    const updated = await PhdScholar.updateOne({
      _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, 'entranceResult.savedAt': sourceSavedAt,
      'entranceResult.number': scholar.entranceResult.number, [prefix + 'savedAt']: savedAt,
      ...(registration ? { 'entranceResult.offerEdits.savedAt': offerSavedAt } : {}),
    }, { $set: set }, { runValidators: true });
    if (!updated.modifiedCount) throw fail(409, 'Letter changed. Refresh Inventory and try again');
    const event = registration ? 'phd_registration_letter_edited' : 'phd_admission_offer_edited';
    await audit(event, 'PhdScholar', scholar._id, req.user, { before: letter, changes }, (registration ? 'Registration letter' : 'Admission offer') + ' corrected for ' + scholar.name);
    await done(res, scholar);
  });
}
exports.editAdmissionOffer = editLetter('offer');
exports.editRegistration = editLetter('registration');

exports.editEntranceResult = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, CHECK_FIELDS);
  const before = entranceResultView(scholar);
  if (!before) throw fail(409, 'Generate the result letter first');
  const { savedAt, ...changes } = req.body;
  const modified = {};
  for (const [field, value] of Object.entries(changes)) {
    if (field === 'date') {
      const date = new Date(value + 'T00:00:00+05:30');
      if (Number.isNaN(date.getTime()) || new Date(+date + 330 * 60000).toISOString().slice(0, 10) !== value) throw fail(400, 'Choose a valid result date');
      if (value !== before.date) {
        modified.date = date;
        modified.dateOverride = true;
      }
    } else if (value !== before.letter[field]) {
      modified[field] = value;
    }
  }
  if (!Object.keys(modified).length) return done(res, scholar);
  const set = { 'entranceResult.savedBy': req.user._id, 'entranceResult.savedAt': new Date() };
  for (const [field, value] of Object.entries(modified)) set['entranceResult.' + field] = value;
  const updated = await PhdScholar.updateOne(
    { _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, 'entranceResult.number': scholar.entranceResult.number, 'entranceResult.savedAt': savedAt },
    { $set: set }, { runValidators: true }
  );
  if (!updated.modifiedCount) throw fail(409, 'The letter changed. Reopen Inventory for the latest details');
  await audit('phd_entrance_result_edited', 'PhdScholar', scholar._id, req.user, { before: before.letter, changes: modified }, 'Entrance exam result corrected for ' + scholar.name);
  await done(res, scholar);
});

exports.saveEntranceResult = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, 'subject session entranceResult');
  if (entranceResultView(scholar)) return done(res, scholar);
  if (!scholar.subject) throw fail(400, 'The PhD subject is empty in the Application Form');
  const generated = generateEntranceResult(scholar.session);
  const number = scholar.entranceResult?.number || await PhdCounter.next('entranceResult', FIRST_NUMBER);
  const result = { ...generated, number, savedBy: req.user._id, savedAt: new Date() };
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, session: scholar.session, status: { $in: PHD_TIMELINE_STATUSES }, 'entranceResult.date': null },
    { $set: { entranceResult: result } }
  );
  if (saved.modifiedCount) {
    await audit('phd_entrance_result_saved', 'PhdScholar', scholar._id, req.user, { session: scholar.session, ...result }, 'Entrance exam result generated for ' + scholar.name);
  } else {
    const current = await studentFor(req, 'entranceResult');
    if (!entranceResultView(current)) throw fail(409, 'Admission changed. Refresh and try again');
  }
  await done(res, scholar);
});

// ── DELETE /api/phd/scholars/:id/items/:list/:itemId — take an item off (not one that is ticked) ──
exports.remove = asyncHandler(async (req, res) => {
  const { list, words, scholar, items } = await loadFor(req);
  const item = findItem(items, req.params.itemId);
  if (item.fixed) throw fail(400, 'It is in the list of every student and cannot be removed');
  if (item.locked) throw fail(400, item.locked);
  if (item.done) throw fail(400, `It is marked ${words.done}. Take the tick off first, then remove it.`);
  await PhdScholar.updateOne({ _id: scholar._id }, { $pull: { [list]: { _id: item._id, done: { $ne: true } } } });
  await audit('phd_item_removed', 'PhdScholar', scholar._id, req.user, { list, name: item.name }, `${words.one} "${item.name}" removed for PhD scholar ${scholar.name}`);
  await done(res, scholar);
});
