// The PhD Coordinator asks the PhD Accountant for deliverables of a student (the whole way: utils/phdItemRequests.js)
const asyncHandler = require('express-async-handler');
const PhdScholar = require('../models/PhdScholar');
const { audit, notifyRole } = require('../utils/helpers');
const { phdItemList } = require('../utils/phdItems');
const { entranceResultView } = require('../utils/phdEntranceResult');
const { phdAskedOf, phdItemRequestsView, phdRequestGranted } = require('../utils/phdItemRequests');
const { view, fullScholar } = require('./phd.controller');
const { studentFor, INVENTORY_FIELDS, inventoryRow, markItem } = require('./phdInventory.controller');

const fail = (status, message) => Object.assign(new Error(message), { status });
const done = async (res, scholar) => res.json(view(await fullScholar(scholar._id)));
const minute = d => Math.floor(d / 60000);   // the time is typed in minutes
const timeText = d => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const namesOf = items => (items.length > 3 ? `${items.slice(0, 3).map(i => i.name).join(', ')} and ${items.length - 3} more` : items.map(i => i.name).join(', '));

// ── GET /api/phd/item-requests — the students something is asked for (the answer keeps of the deliverables what is verified) ──
exports.list = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find({ 'itemRequests.0': { $exists: true } }).select(INVENTORY_FIELDS).populate('center', 'name city').lean();
  const last = s => Math.max(...s.itemRequests.map(r => +(r.verifiedAt || r.requestedAt)));
  res.json(rows.sort((a, b) => last(b) - last(a)).map(inventoryRow));
});

// ── POST /api/phd/item-requests/seen — the PhD Coordinator opened the page: what is verified is not new any more ──
exports.seen = asyncHandler(async (req, res) => {
  if (req.user.adminAs) return res.json({ ok: true });   // Admin looking at the coordinator's page: "New" stays for the coordinator
  await PhdScholar.updateMany({ itemRequests: { $elemMatch: { verifiedAt: { $ne: null }, seenAt: null } } },
    { $set: { 'itemRequests.$[r].seenAt': new Date() } }, { arrayFilters: [{ 'r.verifiedAt': { $ne: null }, 'r.seenAt': null }] });
  res.json({ ok: true });
});

// ── POST /api/phd/scholars/:id/item-requests { items: [_id] } — asked for; what is asked for already stays as it is ──
exports.request = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, 'session deliverables itemRequests');
  const lines = phdItemList(scholar, 'deliverables');
  const items = [...new Set(req.body.items)].map(id => {
    const item = lines.find(i => String(i._id) === id);
    if (!item) throw fail(404, 'It is not in the list any more. Refresh the page.');
    return item;
  }).filter(i => !phdAskedOf(scholar, i._id));
  if (items.length) {
    const now = new Date(), names = namesOf(items);
    const saved = await PhdScholar.updateOne(   // once, also when it is pressed twice
      { _id: scholar._id, status: scholar.status, 'itemRequests.item': { $nin: items.map(i => String(i._id)) } },
      { $push: {
        itemRequests: { $each: items.map(i => ({ item: String(i._id), requestedAt: now, requestedBy: req.user._id, requestedByName: req.user.name })) },
        statusHistory: { status: scholar.status, note: `Soft copy requested from the PhD Accountant: ${names}`, changedBy: req.user._id, role: req.user.role, at: now },
      } },
    );
    if (saved.modifiedCount) {
      await audit('phd_items_requested', 'PhdScholar', scholar._id, req.user, { items: items.map(i => i.name) }, `Soft copy of ${names} of PhD scholar ${scholar.name} requested by the PhD Coordinator`);
      await notifyRole('PhdAccountant', { message: `${names} of PhD scholar ${scholar.name}: soft copy requested by the PhD Coordinator. Open Deliverable Soft Copy Verification to verify ${items.length > 1 ? 'them' : 'it'}.`, type: 'general' });
    }
  }
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/item-requests/verify { item } — a deliverable added for this student only: it is sent, the PhD
// Coordinator may have it. (A document made in the CRM is verified in its own window: phdInventory.controller.js verifyCheck, verifyCourseMarks.)
exports.verify = asyncHandler(async (req, res) => {
  const { item } = req.body;
  const scholar = await studentFor(req, INVENTORY_FIELDS);
  const asked = phdAskedOf(scholar, item);
  const request = phdItemRequestsView(scholar, phdItemList(scholar, 'deliverables'), entranceResultView(scholar)).find(r => r.item === item);
  if (!asked || !request) throw fail(404, 'The PhD Coordinator has not requested this soft copy');
  if (request.letter) throw fail(400, 'Open the document and verify it there');
  if (request.state !== 'verified') {
    if (request.left) throw fail(400, request.left);
    const grant = phdRequestGranted(asked, req.user, new Date());
    const saved = await PhdScholar.updateOne({ _id: scholar._id, status: scholar.status, deliverables: { $elemMatch: { _id: item, done: true } } }, { $set: grant.set }, grant.options);
    if (!saved.modifiedCount) throw fail(409, 'This admission was changed just now. Refresh and try again.');
    await audit('phd_item_verified', 'PhdScholar', scholar._id, req.user, { name: request.name }, `${request.name} of PhD scholar ${scholar.name} verified by the PhD Accountant for the PhD Coordinator`);
    await notifyRole('PhdCoordinator', { message: `${request.name} of PhD scholar ${scholar.name} is verified. Open PhD Deliverable Soft Copy to see it.`, type: 'general' });
  }
  await done(res, scholar);
});

// ── POST /api/phd/scholars/:id/item-requests/sent { items: [item], at } — the PhD Coordinator sent these to the centre on WhatsApp.
// at: when it happened, typed; when it is marked here is kept beside it. Only what is verified, each once, all of them or none.
// The request is completed with it, and the deliverable is ticked as sent in PhD Inventory (with the time it was sent; a tick that
// is there already stays as it is) ──
exports.sent = asyncHandler(async (req, res) => {
  const scholar = await studentFor(req, INVENTORY_FIELDS);
  const now = new Date(), typed = new Date(req.body.at);
  if (typed > new Date(now.getTime() + 5 * 60000)) throw fail(400, 'This date and time is still to come. Write when you sent it');   // (5 minutes: the clock of the computer may be ahead)
  const at = new Date(Math.min(typed, now));
  const deliverables = phdItemList(scholar, 'deliverables');
  const requests = phdItemRequestsView(scholar, deliverables, entranceResultView(scholar));
  const lines = [...new Set(req.body.items)].map(item => {
    const r = requests.find(x => x.item === item);
    if (!r) throw fail(404, 'This is not requested. Refresh the page.');
    if (r.state !== 'verified') throw fail(400, `${r.name} is not verified by the PhD Accountant yet`);
    if (r.sentAt) throw fail(409, `${r.name} is already marked as sent to the centre`);
    if (minute(at) < minute(new Date(r.verifiedAt))) throw fail(400, `This is before ${r.name} was verified (${timeText(r.verifiedAt)}). Check the date and time`);
    return r;
  });
  const text = `Sent to the centre on WhatsApp on ${timeText(at)}: ${namesOf(lines)}`;
  const saved = await PhdScholar.updateOne(   // as they were read: pressed twice, it is marked once
    { _id: scholar._id, status: scholar.status, $and: lines.map(r => ({ itemRequests: { $elemMatch: { item: r.item, verifiedAt: r.verifiedAt, sentAt: null } } })) },
    {
      $set: { 'itemRequests.$[r].sentAt': at, 'itemRequests.$[r].sentMarkedAt': now, 'itemRequests.$[r].sentBy': req.user._id, 'itemRequests.$[r].sentByName': req.user.name },
      $push: { statusHistory: { status: scholar.status, note: text, changedBy: req.user._id, role: req.user.role, at: now } },
    },
    { arrayFilters: [{ 'r.item': { $in: lines.map(r => r.item) } }] },
  );
  if (!saved.modifiedCount) throw fail(409, 'This was changed just now. Refresh and try again.');
  for (const r of lines) {   // the tick of PhD Inventory: it is sent
    const item = deliverables.find(i => String(i._id) === r.item);
    if (item && !item.done) await markItem(scholar, 'deliverables', item, true, req.user, at);
  }
  await audit('phd_items_sent_to_centre', 'PhdScholar', scholar._id, req.user, { items: lines.map(r => r.name), at }, `${namesOf(lines)} of PhD scholar ${scholar.name} sent to the centre on WhatsApp (${timeText(at)}), marked by the PhD Coordinator`);
  await done(res, scholar);
});
