// PhD Inventory: two lists for every PhD student, kept by the PhD Coordinator.
//  - demands:      what we take from the student (a tick = received)
//  - deliverables: what we send to the student  (a tick = sent)
// The fixed items (utils/phdItems.js) stand in every student's list from the start; the coordinator can add more for one student.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const { audit } = require('../utils/helpers');
const { PHD_TIMELINE_STATUSES } = require('../utils/phdTimeline');
const { PHD_FIXED_ITEMS, savedOf, phdItemList, phdItemLists } = require('../utils/phdItems');
const { generateEntranceResult, entranceResultView, FIRST_NUMBER } = require('../utils/phdEntranceResult');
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
    throw fail(400, scholar.status === 'Cancelled' ? 'This admission is cancelled' : 'Send the admission to the PhD Accountant first, then make its lists');
  }
  return scholar;
}
async function loadFor(req) {
  const list = req.params.list;
  if (!Object.hasOwn(LISTS, list)) throw fail(404, 'List not found');
  const scholar = await studentFor(req, list);
  return { list, words: LISTS[list], scholar, items: phdItemList(scholar, list) };
}
function findItem(items, id) {
  const item = items.find(i => String(i._id) === String(id));
  if (!item) throw fail(404, 'It is not in the list any more');
  return item;
}
const done = async (res, scholar) => res.json(view(await fullScholar(scholar._id)));

// ── GET /api/phd/inventory — every PhD student with both lists ──
exports.list = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find({ status: { $in: PHD_TIMELINE_STATUSES } })
    .select('name phone subject universityName session status enrollmentNumber registrationMode entranceForm.faculty center demands deliverables coordinatorCheck.at gender fatherName motherName address city state pinCode entranceForm.maritalStatus entranceResult')
    .populate('center', 'name city')
    .populate('entranceResult.savedBy', 'name')
    .populate('demands.doneBy deliverables.doneBy', 'name')
    .sort({ 'coordinatorCheck.at': -1, submittedAt: -1 })
    .lean();
  res.json(rows.map(row => ({ ...row, ...phdItemLists(row), entranceResult: entranceResultView(row) })));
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

// ── PATCH /api/phd/scholars/:id/items/:list/:itemId { done } — tick or take the tick off ──
exports.tick = asyncHandler(async (req, res) => {
  const { list, words, scholar, items } = await loadFor(req);
  const item = findItem(items, req.params.itemId);
  if (typeof req.body?.done !== 'boolean') throw fail(400, 'Tick or untick');
  const on = req.body.done;
  if (on !== !!item.done) {   // ticked twice: who ticked it first stays
    const by = { doneAt: new Date(), doneBy: req.user._id };
    const mark = match => PhdScholar.updateOne(
      { _id: scholar._id, [list]: { $elemMatch: match } },
      on ? { $set: { [`${list}.$.done`]: true, [`${list}.$.doneAt`]: by.doneAt, [`${list}.$.doneBy`]: by.doneBy } }
        : { $set: { [`${list}.$.done`]: false }, $unset: { [`${list}.$.doneAt`]: 1, [`${list}.$.doneBy`]: 1 } },
    );
    const saved = item.fixed ? savedOf(scholar[list] || [], PHD_FIXED_ITEMS[list].find(f => f.key === item._id)) : item;
    if (saved) await mark({ _id: saved._id });
    else {   // a fixed item ticked for the first time: its line is saved now (once, also when two people tick it together)
      const first = await PhdScholar.updateOne({ _id: scholar._id, [`${list}.key`]: { $ne: item._id } }, { $push: { [list]: { key: item._id, name: item.name, done: true, ...by, addedBy: req.user._id, addedAt: by.doneAt } } });
      if (!first.modifiedCount) await mark({ key: item._id });
    }
    await audit('phd_item_ticked', 'PhdScholar', scholar._id, req.user, { list, name: item.name, done: on }, `${words.one} "${item.name}" of PhD scholar ${scholar.name} ${on ? `marked ${words.done}` : `marked not ${words.done}`}`);
  }
  await done(res, scholar);
});

exports.saveCourseMarks = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, 'entranceResult enrollmentNumber');
  if (!scholar.entranceResult?.date || !scholar.enrollmentNumber) throw fail(409, 'Registration details are incomplete');
  const { savedAt, sample, verifiedAt, ...fields } = req.body;
  if (sample) throw fail(400, 'Test marks cannot be saved as course marks');
  if (fields.start >= fields.end || fields.end > fields.issued) throw fail(400, 'Check the course period and issue date');
  if ([0, 6].includes(new Date(fields.issued).getUTCDay())) throw fail(400, 'Choose a weekday for the issue date');
  const record = { ...fields, savedAt: new Date(), savedBy: req.user._id };
  const updated = await PhdScholar.updateOne({
    _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, enrollmentNumber: scholar.enrollmentNumber,
    'entranceResult.courseMarks.savedAt': savedAt,
    'entranceResult.courseMarks.verifiedAt': verifiedAt ?? null,
  }, { $set: { 'entranceResult.courseMarks': record } }, { runValidators: true });
  if (!updated.modifiedCount) throw fail(409, 'Details changed. Refresh Inventory and try again');
  await audit('phd_course_marks_saved', 'PhdScholar', scholar._id, req.user,
    { before: scholar.entranceResult.courseMarks, after: record }, 'Course work marks saved for ' + scholar.name);
  await done(res, scholar);
});

async function courseRecord(req) {
  const scholar = await studentFor(req, 'enrollmentNumber entranceResult.courseMarks');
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
  if (!marks.verifiedAt) {
    const verifiedAt = new Date();
    const updated = await PhdScholar.updateOne({
      _id: scholar._id, status: { $in: PHD_TIMELINE_STATUSES }, enrollmentNumber: marks.enrollmentNumber,
      'entranceResult.courseMarks.savedAt': marks.savedAt, 'entranceResult.courseMarks.verifiedAt': null,
    }, { $set: {
      'entranceResult.courseMarks.verifiedAt': verifiedAt, 'entranceResult.courseMarks.verifiedBy': req.user._id,
    } });
    if (!updated.modifiedCount) throw fail(409, 'Record changed. Refresh and review again');
    await audit('phd_course_marks_verified', 'PhdScholar', scholar._id, req.user,
      { marks, verifiedAt }, 'Course work marks verified for ' + scholar.name);
  }
  await done(res, scholar);
});

exports.verifiedCourseMarks = asyncHandler(async (req, res) => {
  const { marks } = await courseRecord(req);
  if (!marks.verifiedAt || !marks.verifiedBy) throw fail(409, 'Accountant verification required');
  const signature = await require('node:fs/promises').readFile(require.resolve('../utils/phdRegistrarSignature.png'), 'base64');
  res.set('Cache-Control', 'private, no-store').json({ marks, signature });
});

function editLetter(kind) {
  return asyncHandler(async (req, res) => {
    const scholar = await studentFor(req, 'subject fatherName motherName gender address city state pinCode entranceForm.maritalStatus entranceForm.faculty registrationMode enrollmentNumber entranceResult');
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
  const scholar = await studentFor(req, 'subject fatherName motherName gender entranceForm.maritalStatus entranceResult');
  const before = entranceResultView(scholar);
  if (!before) throw fail(409, 'Generate the result letter first');
  const { savedAt, ...changes } = req.body;
  const modified = {};
  for (const [field, value] of Object.entries(changes)) {
    if (field === 'date') {
      const date = new Date(value + 'T00:00:00+05:30');
      if (Number.isNaN(date.getTime()) || new Date(+date + 330 * 60000).toISOString().slice(0, 10) !== value) throw fail(400, 'Choose a valid result date');
      if (value !== before.date) modified.date = date;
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
  if (item.done) throw fail(400, `It is marked ${words.done}. Take the tick off first, then remove it.`);
  await PhdScholar.updateOne({ _id: scholar._id }, { $pull: { [list]: { _id: item._id, done: { $ne: true } } } });
  await audit('phd_item_removed', 'PhdScholar', scholar._id, req.user, { list, name: item.name }, `${words.one} "${item.name}" removed for PhD scholar ${scholar.name}`);
  await done(res, scholar);
});
