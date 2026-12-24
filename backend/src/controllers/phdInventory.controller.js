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

async function loadFor(req) {
  const list = req.params.list;
  if (!Object.hasOwn(LISTS, list)) throw fail(404, 'List not found');
  const scholar = mongoose.isValidObjectId(req.params.id) ? await PhdScholar.findById(req.params.id).select(`name status ${list}`).lean() : null;
  if (!scholar || scholar.status === 'Draft') throw fail(404, 'PhD scholar not found');
  if (!PHD_TIMELINE_STATUSES.includes(scholar.status)) {
    throw fail(400, scholar.status === 'Cancelled' ? 'This admission is cancelled' : 'Send the admission to the PhD Accountant first, then make its lists');
  }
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
    .select('name phone subject universityName session status enrollmentNumber center demands deliverables coordinatorCheck.at')
    .populate('center', 'name city')
    .populate('demands.doneBy deliverables.doneBy', 'name')
    .sort({ 'coordinatorCheck.at': -1, submittedAt: -1 })
    .lean();
  res.json(rows.map(row => ({ ...row, ...phdItemLists(row) })));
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
