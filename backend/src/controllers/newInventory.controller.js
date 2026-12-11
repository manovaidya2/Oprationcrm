// "New Inventory": students, and their marksheets / other documents: held in the office, sent to the centre,
// or received by the centre. (It replaced the older Document Inventory; scripts/move-old-inventory.js moved that in.)
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Student = require('../models/Student');
const Counselor = require('../models/Counselor');
const InventoryDocument = require('../models/InventoryDocument');
const StudentDoc = require('../models/StudentDocument');
const { audit, notify, notifyCounselors, notifyRole } = require('../utils/helpers');
const User = require('../models/User');
const { movedToOther } = require('../utils/docSection');   // Duplicate Marksheet / transcripts: Other documents
const Center = require('../models/Center');
const University = require('../models/University');
const { timelineFrom } = require('../utils/admissionTimeline');   // the Inventory Pending List: students before the start

const SECTIONS = ['Marksheet', 'Other'];
// where a document is: 'office' (held here), 'sent' (couriered to the centre), 'received' (the centre has it)
const CENTRE_STATES = ['office', 'sent', 'received'];
function centreStateFields(state, user, at = new Date()) {
  if (state === 'received') return { centreReceivedAt: at, centreReceivedBy: user._id };
  if (state === 'sent') return { sentToCentreAt: at, sentToCentreBy: user._id };
  return {};
}
const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const isId = v => v && mongoose.Types.ObjectId.isValid(String(v));
const escapeRegex = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cleanPacket = v => String(v || '').trim().replace(/\s+/g, ' ').slice(0, 60);
// "2026-11-20" (India) → a date: noon that day for a received date; start / end of the day for a filter
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const ymdAt = (v, time) => (YMD.test(String(v || '')) ? new Date(`${v}T${time}+05:30`) : null);
function receivedDateOf(v) {
  if (v === undefined || v === null || v === '') return new Date();
  const d = ymdAt(v, '12:00:00');
  if (!d || Number.isNaN(d.getTime())) throw fail(400, 'Enter the date it was received');
  if (d.getTime() > Date.now() + 86400000) throw fail(400, 'The received date cannot be in the future');
  return d;
}
// New Inventory entries matching the list filters (packet number, received between two dates); null: no such filter
function itemFilterOf(query) {
  const f = {};
  const packet = cleanPacket(query.packetNo);
  if (packet) f.packetNo = new RegExp(escapeRegex(packet), 'i');
  const from = ymdAt(query.receivedFrom, '00:00:00');
  const to = ymdAt(query.receivedTo, '23:59:59.999');
  if (from || to) f.receivedAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  return Object.keys(f).length ? f : null;
}

// Counselors see the students of the centres they work on (same rule as the Document Inventory)
async function scopeFilter(req) {
  if (!['Counselor', 'ViewerCounselor'].includes(req.user.role)) return {};
  const me = await Counselor.findById(req.user.counselorId).select('centers').lean();
  const centers = me?.centers || [];
  return { $or: [{ counselor: req.user.counselorId }, ...(centers.length ? [{ center: { $in: centers } }] : [])] };
}

async function loadStudent(req) {
  if (!isId(req.params.id)) throw fail(404, 'Student not found');
  const student = await Student.findOne({ _id: req.params.id, ...(await scopeFilter(req)) })
    .select('name enrollmentNumber courseName courseYear applicationStatus center counselor university')
    .populate('center', 'name city').populate('university', 'name shortName').lean();
  if (!student) throw fail(404, 'Student not found');
  return student;
}

const itemsOf = studentId => InventoryDocument.find({ student: studentId })
  .populate('addedBy', 'name role')
  .populate('fromRequest', 'name status requestType')
  .populate('files.uploadedBy', 'name role')
  .populate('sentToCentreBy', 'name role')
  .populate('centreReceivedBy', 'name role')
  .populate('correctionCheckedBy', 'name role')
  .populate('log.by', 'name role')
  .populate('matches.by', 'name role')
  .populate('matches.request', 'name status requestType createdAt')
  .sort('createdAt').lean();

// GET /api/new-inventory/students?search=&centerId=&packetNo=&receivedFrom=&receivedTo=&page=&limit= — enrolled students,
// with how many marksheets / other documents are held for each and their packet numbers. With a packet number or a
// received date: only the students with a document in that packet / received then (and how many matched).
exports.students = asyncHandler(async (req, res) => {
  const filter = { applicationStatus: 'Enrolled', enrollmentNumber: { $exists: true, $ne: '' }, ...(await scopeFilter(req)) };
  if (isId(req.query.centerId)) filter.center = req.query.centerId;
  const and = [];
  const q = String(req.query.search || '').trim();
  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    and.push({ $or: [{ name: re }, { enrollmentNumber: re }] });
  }
  const itemFilter = itemFilterOf(req.query);
  if (itemFilter) and.push({ _id: { $in: await InventoryDocument.distinct('student', itemFilter) } });
  if (and.length) filter.$and = and;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 24));
  const [total, students] = await Promise.all([
    Student.countDocuments(filter),
    Student.find(filter).select('name enrollmentNumber courseName courseYear center')
      .populate('center', 'name city').sort('name').skip((page - 1) * limit).limit(limit).lean(),
  ]);
  const ids = students.map(s => s._id);
  const [counts, packets, matched] = await Promise.all([
    InventoryDocument.aggregate([
      { $match: { student: { $in: ids } } },
      { $group: { _id: { student: '$student', section: '$section' }, n: { $sum: 1 } } },
    ]),
    InventoryDocument.aggregate([
      { $match: { student: { $in: ids }, packetNo: { $nin: [null, ''] } } },
      { $group: { _id: '$student', packets: { $addToSet: '$packetNo' } } },
    ]),
    itemFilter ? InventoryDocument.aggregate([
      { $match: { student: { $in: ids }, ...itemFilter } },
      { $group: { _id: { student: '$student', section: '$section' }, n: { $sum: 1 } } },
    ]) : [],
  ]);
  const countOf = new Map(counts.map(c => [`${c._id.student}:${c._id.section}`, c.n]));
  const packetsOf = new Map(packets.map(p => [String(p._id), p.packets.sort()]));
  const matchedOf = new Map();
  matched.forEach(m => {
    const k = String(m._id.student);
    if (!matchedOf.has(k)) matchedOf.set(k, { Marksheet: 0, Other: 0 });
    matchedOf.get(k)[m._id.section] = m.n;
  });
  // with a packet / date filter: how many documents it matches in all (every page, the same students as the list)
  let matchedTotal = null;
  if (itemFilter) {
    const allIds = await Student.distinct('_id', filter);
    const bySection = await InventoryDocument.aggregate([
      { $match: { student: { $in: allIds }, ...itemFilter } },
      { $group: { _id: '$section', n: { $sum: 1 } } },
    ]);
    const of = sec => bySection.find(b => b._id === sec)?.n || 0;
    matchedTotal = { documents: of('Marksheet') + of('Other'), Marksheet: of('Marksheet'), Other: of('Other'), students: total };
  }
  res.json({
    students: students.map(s => {
      const m = matchedOf.get(String(s._id)) || { Marksheet: 0, Other: 0 };
      return {
        ...s,
        held: { Marksheet: countOf.get(`${s._id}:Marksheet`) || 0, Other: countOf.get(`${s._id}:Other`) || 0 },
        packets: packetsOf.get(String(s._id)) || [],
        ...(itemFilter ? { matched: m.Marksheet + m.Other, matchedBy: m } : {}),
      };
    }),
    total, page, pages: Math.ceil(total / limit) || 1,
    ...(matchedTotal ? { matchedTotal } : {}),
  });
});

// ── Inventory Pending List ──
// Old students — enrolled, first submitted before the timeline start (1 Nov 2026), or added without a submission before
// it — and their marksheets: each of the usual marksheets is Done (in the New Inventory), Pending (not added yet) or
// Not needed (marked by the Inventory team, e.g. Year Four of a 3-year course). A student is on the list while a
// marksheet is pending, and leaves it when every one is done or not needed. (Other documents are not counted.)
const PENDING_COLUMNS = ['Marksheet Year One', 'Marksheet Year Two', 'Marksheet Year Three', 'Marksheet Year Four', 'Marksheet Year Five', 'Consolidated Marksheet', 'Final Marksheet'];
const COLUMN_KEYS = PENDING_COLUMNS.map(n => InventoryDocument.nameKeyOf(n));
const placeOfItem = i => (i.correctionSentAt ? 'correction' : i.centreReceivedAt ? 'received' : i.sentToCentreAt ? 'sent' : i.correctionCheckPending ? 'check' : 'office');

function oldEnrolledFilter() {
  const from = timelineFrom();
  return { $and: [
    { applicationStatus: 'Enrolled', enrollmentNumber: { $exists: true, $ne: '' } },
    { $or: [
      { statusHistory: { $elemMatch: { status: 'Submitted', at: { $lt: from } } } },   // a submission before the start = the first one was
      { 'statusHistory.status': { $ne: 'Submitted' }, createdAt: { $lt: from } },
    ] },
  ] };
}

// every old student (matching the filter) with the state of each marksheet — light: only what the list needs comes from
// the database (the first submission date, not the whole history); centre / university / counselor stay ids (names are
// added for the rows shown, see withNames)
async function pendingRows(match = {}) {
  const students = await Student.aggregate([
    { $match: { $and: [oldEnrolledFilter(), match] } },
    { $project: {
      name: 1, enrollmentNumber: 1, courseName: 1, courseYear: 1, center: 1, university: 1, counselor: 1, inventoryNotNeeded: 1, createdAt: 1,
      firstSubmittedAt: { $min: { $map: { input: { $filter: { input: { $ifNull: ['$statusHistory', []] }, cond: { $eq: ['$$this.status', 'Submitted'] } } }, in: '$$this.at' } } },
    } },
    { $sort: { name: 1 } },
  ]);
  const items = students.length
    ? await InventoryDocument.find({ student: { $in: students.map(st => st._id) }, section: 'Marksheet' })
      .select('student name nameKey receivedAt createdAt correctionCheckPending correctionSentAt sentToCentreAt centreReceivedAt').lean()
    : [];
  const itemsBy = new Map();
  items.forEach(i => { const k = String(i.student); if (!itemsBy.has(k)) itemsBy.set(k, []); itemsBy.get(k).push(i); });
  return students.map(({ firstSubmittedAt, createdAt, inventoryNotNeeded, ...st }) => {
    const held = itemsBy.get(String(st._id)) || [];
    const heldOf = new Map(held.map(i => [i.nameKey, i]));
    const notNeeded = new Set(inventoryNotNeeded || []);
    const marksheets = PENDING_COLUMNS.map((name, idx) => {
      const item = heldOf.get(COLUMN_KEYS[idx]);
      if (item) return { name, state: 'done', place: placeOfItem(item), at: item.receivedAt || item.createdAt };
      return { name, state: notNeeded.has(COLUMN_KEYS[idx]) ? 'not_needed' : 'pending' };
    });
    // marksheets held under another name (e.g. semester-wise): shown as done too
    const others = held.filter(i => !COLUMN_KEYS.includes(i.nameKey)).map(i => ({ name: i.name, place: placeOfItem(i) }));
    return {
      ...st, submittedAt: firstSubmittedAt || createdAt, marksheets, others,
      done: marksheets.filter(m => m.state === 'done').length + others.length,
      pending: marksheets.filter(m => m.state === 'pending').length,
    };
  });
}

// the centre / university / counselor names, for the rows shown (a page, or one row)
async function withNames(rows) {
  const ids = key => [...new Set(rows.map(r => String(r[key] || '')).filter(isId))];
  const [centres, universities, counselors] = await Promise.all([
    Center.find({ _id: { $in: ids('center') } }).select('name city').lean(),
    University.find({ _id: { $in: ids('university') } }).select('name shortName').lean(),
    Counselor.find({ _id: { $in: ids('counselor') } }).select('name').lean(),
  ]);
  const byId = list => new Map(list.map(x => [String(x._id), x]));
  const [c, u, k] = [byId(centres), byId(universities), byId(counselors)];
  return rows.map(r => ({ ...r, center: c.get(String(r.center)) || null, university: u.get(String(r.university)) || null, counselor: k.get(String(r.counselor)) || null }));
}

// the counts at the top of the list (also on Team Monitoring)
const pendingCounts = rows => ({
  students: rows.filter(r => r.pending > 0).length,                 // students with a marksheet pending
  done: rows.filter(r => r.pending === 0).length,                     // students with nothing pending
  marksheetsPending: rows.reduce((n, r) => n + r.pending, 0),
  marksheetsDone: rows.reduce((n, r) => n + r.done, 0),
});

// The whole list is worked out once and kept a short while: turning pages, picking a centre or searching reads it at
// once. Any change made through the CRM (a write request) drops it at once (markPendingStale, routes/index.js), so the
// next read is fresh; the time limit covers changes made by scripts.
const PENDING_KEEP_MS = 20000;
let pendingCache = null;   // { at, promise: { rows, listed, counts, centres } }
exports.markPendingStale = () => { pendingCache = null; };
async function buildPendingList() {
  const rows = await pendingRows();
  const listed = rows.filter(r => r.pending > 0);
  const perCentre = new Map();
  listed.forEach(r => { const k = String(r.center || ''); if (k) perCentre.set(k, (perCentre.get(k) || 0) + 1); });
  const names = await Center.find({ _id: { $in: [...perCentre.keys()] } }).select('name city').lean();
  const centres = names.map(c => ({ _id: c._id, name: c.name, city: c.city || '', count: perCentre.get(String(c._id)) || 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { rows, listed, counts: pendingCounts(rows), centres };
}
function pendingList() {
  if (!pendingCache || Date.now() - pendingCache.at > PENDING_KEEP_MS) {
    const entry = { at: Date.now(), promise: buildPendingList() };
    entry.promise.catch(() => { if (pendingCache === entry) pendingCache = null; });
    pendingCache = entry;
  }
  return pendingCache.promise;
}
exports.pendingSummary = async () => (await pendingList()).counts;

// GET /api/new-inventory/pending?search=&centerId=&page=&limit=
exports.pendingList = asyncHandler(async (req, res) => {
  const { listed: everyone, counts, centres } = await pendingList();
  const centreId = isId(req.query.centerId) ? String(req.query.centerId) : '';
  const q = String(req.query.search || '').trim().toLowerCase();
  const listed = everyone.filter(r => (!centreId || String(r.center) === centreId)
    && (!q || String(r.name || '').toLowerCase().includes(q) || String(r.enrollmentNumber || '').toLowerCase().includes(q)));
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
  res.json({
    columns: PENDING_COLUMNS,
    students: await withNames(listed.slice((page - 1) * limit, page * limit)),
    total: listed.length, page, pages: Math.ceil(listed.length / limit) || 1,
    counts, centres, from: timelineFrom(),
  });
});

// POST /api/new-inventory/pending/:id/not-needed { name, notNeeded } — a marksheet this student will not have (or back
// to pending); { rest: true } — every marksheet still pending
exports.setNotNeeded = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw fail(404, 'Student not found');
  const s = await Student.findOne({ _id: req.params.id, ...oldEnrolledFilter() }).select('name').lean();
  if (!s) throw fail(404, 'Not on the Inventory Pending List');
  const [row] = await pendingRows({ _id: s._id });
  let keys;
  if (req.body.rest === true) {
    keys = row.marksheets.filter(m => m.state === 'pending').map(m => InventoryDocument.nameKeyOf(m.name));
    if (!keys.length) throw fail(400, 'Nothing pending');
    await Student.updateOne({ _id: s._id }, { $addToSet: { inventoryNotNeeded: { $each: keys } } }, { timestamps: false });
  } else {
    const cell = row.marksheets.find(m => InventoryDocument.nameKeyOf(m.name) === InventoryDocument.nameKeyOf(req.body.name));
    if (!cell) throw fail(400, 'Not one of the marksheets on this list');
    if (cell.state === 'done') throw fail(400, `${cell.name} is already in the New Inventory`);
    const notNeeded = req.body.notNeeded !== false;
    if ((cell.state === 'not_needed') === notNeeded) throw fail(400, 'Nothing changed');
    keys = [InventoryDocument.nameKeyOf(cell.name)];
    await Student.updateOne({ _id: s._id }, notNeeded ? { $addToSet: { inventoryNotNeeded: keys[0] } } : { $pull: { inventoryNotNeeded: keys[0] } }, { timestamps: false });
  }
  exports.markPendingStale();
  const names = PENDING_COLUMNS.filter(n => keys.includes(InventoryDocument.nameKeyOf(n)));
  await audit('inventory_not_needed', 'Student', s._id, req.user, { names, notNeeded: req.body.notNeeded !== false },
    `${s.name}: ${names.join(', ')} — ${req.body.notNeeded === false ? 'back to pending' : 'not needed'} (Inventory Pending List)`);
  const [after] = await withNames(await pendingRows({ _id: s._id }));
  res.json(after);
});

// GET /api/new-inventory/students/:id — the student and every document held for them
exports.student = asyncHandler(async (req, res) => {
  const student = await loadStudent(req);
  res.json({ student, items: await itemsOf(student._id) });
});

// POST /api/new-inventory/students/:id/items { section, names: [...] (or name), packetNo?, receivedAt? (YYYY-MM-DD),
// note?, state } — one or several documents of the student, all in the same packet and received the same day:
// held in the office (state 'office', the default), already sent to the centre, or already received by it.
// One already held (or not a marksheet, on the Marksheet tab) is skipped and said why; the rest are added.
exports.addItem = asyncHandler(async (req, res) => {
  const student = await loadStudent(req);
  const section = req.body.section;
  if (!SECTIONS.includes(section)) throw fail(400, 'Choose Marksheet or Other document');
  const raw = Array.isArray(req.body.names) ? req.body.names : [req.body.name];
  const byKey = new Map();
  raw.map(n => String(n || '').trim().replace(/\s+/g, ' ')).filter(Boolean)
    .forEach(n => { if (!byKey.has(InventoryDocument.nameKeyOf(n))) byKey.set(InventoryDocument.nameKeyOf(n), n); });   // the same name twice: once
  const names = [...byKey.values()];
  if (!names.length) throw fail(400, 'Document name is required');
  if (names.length > 50) throw fail(400, 'At most 50 documents at a time');
  if (names.some(n => n.length > 120)) throw fail(400, 'Document name is too long');
  const state = req.body.state || 'office';
  if (!CENTRE_STATES.includes(state)) throw fail(400, 'Choose where the document is now');
  const packetNo = cleanPacket(req.body.packetNo);
  const receivedAt = receivedDateOf(req.body.receivedAt);
  const note = String(req.body.note || '').trim().slice(0, 300);
  // a marksheet kept in the office: received from the university, to be checked for corrections by the Inventory team
  const toCheck = section === 'Marksheet' && state === 'office';
  const logNote = ['Added to the New Inventory', packetNo && `Packet ${packetNo}`].filter(Boolean).join(' · ');

  const held = new Set((await InventoryDocument.find({ student: student._id, section, nameKey: { $in: [...byKey.keys()] } }).select('nameKey').lean()).map(i => i.nameKey));
  const added = [];
  const failed = [];
  for (const name of names) {
    if (section === 'Marksheet' && movedToOther(name)) { failed.push({ name, error: 'Not a marksheet — add it under Other document' }); continue; }
    if (held.has(InventoryDocument.nameKeyOf(name))) { failed.push({ name, error: 'Already in the inventory' }); continue; }
    try {
      const item = await InventoryDocument.create({
        student: student._id, center: student.center?._id || student.center, section, name,
        note, addedBy: req.user._id, receivedAt, ...(packetNo ? { packetNo } : {}),
        ...centreStateFields(state, req.user),
        ...(toCheck ? { correctionCheckPending: true } : {}),
        log: [{ action: toCheck ? 'Received from the university' : 'Added to the New Inventory', at: receivedAt, by: req.user._id, ...(toCheck || packetNo ? { note: toCheck ? logNote : `Packet ${packetNo}` } : {}) }],
      });
      added.push({ _id: item._id, name });
      await audit('new_inventory_added', 'Student', student._id, req.user, { section, name, state, itemId: item._id, packetNo }, `${student.name}: ${name} added to New Inventory`);
    } catch (e) {
      if (e?.code === 11000) { failed.push({ name, error: 'Already in the inventory' }); continue; }   // added at the same moment
      throw e;
    }
  }
  if (!added.length) {
    throw fail(names.length === 1 && failed[0]?.error === 'Already in the inventory' ? 409 : 400,
      names.length === 1 ? `${names[0]}: ${failed[0]?.error}` : `Nothing added — ${failed.map(f => `${f.name}: ${f.error}`).join('; ')}`);
  }
  if (toCheck && req.user.role !== 'Inventory') {
    const list = added.map(a => `"${a.name}"`).join(', ');
    await notifyRole('Inventory', { message: `Marksheet${added.length === 1 ? '' : 's'} added to the New Inventory - check ${added.length === 1 ? 'it' : 'them'} for corrections: ${list} - ${student.name}`, type: 'doc_forwarded', studentId: student._id, role: 'Inventory' });
  }
  res.status(201).json({ student, items: await itemsOf(student._id), added, failed });
});

// PATCH /api/new-inventory/items/:itemId/details { packetNo, receivedAt } — change the packet number / received date
// of a held document (e.g. one moved from the old inventory without them)
exports.updateDetails = asyncHandler(async (req, res) => {
  if (!isId(req.params.itemId)) throw fail(404, 'Document not found');
  const item = await InventoryDocument.findById(req.params.itemId);
  if (!item) throw fail(404, 'Document not found');
  const student = await loadStudent({ ...req, params: { id: String(item.student) } });
  const set = {};
  const unset = {};
  const changes = [];
  if (req.body.packetNo !== undefined) {
    const p = cleanPacket(req.body.packetNo);
    if (p !== (item.packetNo || '')) { if (p) set.packetNo = p; else unset.packetNo = 1; changes.push(p ? `Packet ${p}` : 'Packet number removed'); }
  }
  if (req.body.receivedAt !== undefined && req.body.receivedAt !== '') {
    const d = receivedDateOf(req.body.receivedAt);
    const sameDay = item.receivedAt && new Date(item.receivedAt).toISOString().slice(0, 10) === d.toISOString().slice(0, 10);
    if (!sameDay) { set.receivedAt = d; changes.push(`Received on ${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}`); }
  }
  if (!changes.length) throw fail(400, 'Nothing changed');
  await InventoryDocument.updateOne({ _id: item._id }, {
    ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}),
    $push: { log: { action: 'Details changed', at: new Date(), by: req.user._id, note: changes.join(' · ') } },
  });
  await audit('new_inventory_details', 'Student', student._id, req.user, { itemId: item._id, name: item.name, changes }, `${student.name}: ${item.name} - ${changes.join(', ')}`);
  res.json({ student, items: await itemsOf(student._id) });
});

// PATCH /api/new-inventory/items/:itemId/centre { state } — the Inventory team marks where the document is now.
// 'received': the centre has it; a request for it that was couriered (Dispatched) is marked Delivered too.
// 'office': back to held here (a mistake undone; requests are not changed).
exports.setCentreState = asyncHandler(async (req, res) => {
  const state = req.body.state;
  if (!CENTRE_STATES.includes(state)) throw fail(400, 'Choose where the document is now');
  if (!isId(req.params.itemId)) throw fail(404, 'Document not found');
  const item = await InventoryDocument.findById(req.params.itemId);
  if (!item) throw fail(404, 'Document not found');
  const student = await loadStudent({ ...req, params: { id: String(item.student) } });

  const unset = {};
  if (state === 'office') Object.assign(unset, { sentToCentreAt: 1, sentToCentreBy: 1, centreReceivedAt: 1, centreReceivedBy: 1 });
  if (state === 'sent') Object.assign(unset, { centreReceivedAt: 1, centreReceivedBy: 1 });
  const set = centreStateFields(state, req.user);
  if (state === 'sent' && item.sentToCentreAt) delete set.sentToCentreAt;   // keep the date it was first sent
  const LOG_TEXT = { office: 'Back in the office', sent: 'Sent to the centre', received: 'Received by the centre' };
  await InventoryDocument.updateOne({ _id: item._id }, {
    ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}),
    $push: { log: { action: LOG_TEXT[state], at: new Date(), by: req.user._id, note: `Marked by ${req.user.role}` } },
  });

  let delivered = 0;
  if (state === 'received') {
    const requests = await StudentDoc.find({ $or: [{ receivedIntoInventory: item._id }, { inventoryItem: item._id }], status: 'Dispatched' });
    for (const doc of requests) {
      doc.statusHistory.push({ status: 'Delivered', changedBy: req.user._id, at: new Date(), note: `Received by centre - marked by ${req.user.role} in the New Inventory` });
      doc.status = 'Delivered';
      doc.centreCorrectionOpen = false;   // a corrected copy the centre asked for: done
      await doc.save();
      delivered += 1;
      await notifyCounselors({ counselorId: doc.counselor, centerId: doc.center }, {
        message: `"${doc.name}" for ${student.name} marked received by the centre (by ${req.user.name || req.user.role})`,
        type: 'doc_delivered', documentId: doc._id,
      });
      await audit('doc_delivered', 'StudentDocument', doc._id, req.user, { via: 'new_inventory' }, `Delivered: ${doc.name}`);
    }
  }
  await audit('new_inventory_centre_state', 'Student', student._id, req.user, { itemId: item._id, name: item.name, state, delivered }, `${student.name}: ${item.name} - ${state}`);
  res.json({ student, items: await itemsOf(student._id), delivered });
});

// GET /api/new-inventory/check-pending — marksheets added straight to the New Inventory, waiting for the Inventory
// team's correction check (shown in its Correction Check tab)
// New Inventory documents waiting for their correction check that no request waits on — those are checked from the
// request (one check does both): marksheets added straight to the inventory, or ones whose request was closed
async function itemsToCheckAlone(populate = false) {
  let q = InventoryDocument.find({ correctionCheckPending: true });
  if (populate) q = q.populate('student', 'name enrollmentNumber courseName').populate('center', 'name').populate('addedBy', 'name role');
  const items = await q.sort('createdAt').lean();
  if (!items.length) return items;
  const ids = items.map(i => i._id);
  // (a request the Inventory made only to get the document corrected does not count: the item is checked here, and
  // the request with it)
  const linked = await StudentDoc.find({ status: 'Dispatch_Received', correctionCheckedAt: null, inventoryCorrection: { $ne: true }, $or: [{ inventoryItem: { $in: ids } }, { receivedIntoInventory: { $in: ids } }] })
    .select('inventoryItem receivedIntoInventory').lean();
  const busy = new Set(linked.flatMap(d => [d.inventoryItem, d.receivedIntoInventory].filter(Boolean).map(String)));
  return items.filter(i => !busy.has(String(i._id)));
}
exports.itemsToCheckAlone = itemsToCheckAlone;

exports.checkPending = asyncHandler(async (req, res) => {
  res.json({ items: await itemsToCheckAlone(true) });
});

// POST /api/new-inventory/correction-checked { ids } — the Inventory team checked them: they stay in the inventory, marked
// correction checked, until a centre requests them
exports.correctionChecked = asyncHandler(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(String))].filter(isId);
  if (!ids.length) throw fail(400, 'Select the marksheets checked');
  if (ids.length > 200) throw fail(400, 'At most 200 at a time');
  const checked = [];
  const failed = [];
  for (const id of ids) {
    const item = await InventoryDocument.findById(id).populate('student', 'name').lean();
    if (!item) { failed.push({ id, error: 'Not found' }); continue; }
    if (!item.correctionCheckPending) { failed.push({ id, name: item.name, error: 'Already checked' }); continue; }
    const now = new Date();
    await InventoryDocument.updateOne({ _id: id }, {
      $set: { correctionCheckedAt: now, correctionCheckedBy: req.user._id },
      $unset: { correctionCheckPending: 1 },
      $push: { log: { action: 'Correction checked by Inventory', at: now, by: req.user._id } },
    });
    // requests waiting on this document go on with it (one check for both places)
    await require('./document.controller').checkWaitingOn(id, req.user, `"${item.name}" in the New Inventory`);
    await audit('new_inventory_correction_checked', 'Student', item.student?._id, req.user, { itemId: id, name: item.name }, `${item.student?.name || ''}: ${item.name} correction checked`);
    checked.push(id);
  }
  res.json({ checked, failed });
});

// POST /api/new-inventory/send-for-correction { ids, note } — held documents (in the office) go back to the university for
// correction. Each becomes a request in the university's Correction Needed tab (and on the University Corrections page);
// the corrected copy is received like any other, comes back into this entry and is correction checked again.
// A document that requests are waiting on (their correction check) is sent back with those requests.
exports.sendForCorrection = asyncHandler(async (req, res) => {
  const note = String(req.body.note || '').trim().slice(0, 500);
  if (!note) throw fail(400, 'Write what needs to be corrected');
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(String))].filter(isId);
  if (!ids.length) throw fail(400, 'Select the documents to send back');
  if (ids.length > 200) throw fail(400, 'At most 200 at a time');
  const docC = require('./document.controller');
  const sent = [];
  const failed = [];
  const created = [];   // new correction requests, to tell each university once
  for (const id of ids) {
    const item = await InventoryDocument.findById(id).populate('student', 'name enrollmentNumber center counselor university').lean();
    const no = error => failed.push({ id, name: item?.name, error });
    if (!item) { no('Not found'); continue; }
    if (item.correctionSentAt) { no('Already at the university for correction'); continue; }
    if (item.sentToCentreAt || item.centreReceivedAt) { no('Not in the office (sent to the centre)'); continue; }
    const student = item.student;
    if (!student?.university) { no('The student has no university'); continue; }
    // requests waiting for this document's check: they go back together, the usual way
    const linked = await StudentDoc.find({ status: 'Dispatch_Received', correctionCheckedAt: null, $or: [{ inventoryItem: item._id }, { receivedIntoInventory: item._id }] });
    const waiting = [];
    for (const d of linked) if (await docC.awaitsCheck(d)) waiting.push(d);
    if (waiting.length) {
      const r = await docC.sendBackRequests(waiting.map(d => d._id), req.user, note);
      if (r.done.length) sent.push(id); else no(r.failed[0]?.error || 'Could not send it back');
      continue;
    }
    // any other open request for it at the university already: nothing new to ask
    const atUni = await StudentDoc.exists({ status: { $in: ['Sent_To_University', 'University_Dispatched'] }, $or: [{ inventoryItem: item._id }, { receivedIntoInventory: item._id }] });
    if (atUni) { no('A request for it is already with the university'); continue; }
    const now = new Date();
    const doc = await StudentDoc.create({
      student: student._id, center: student.center || item.center, counselor: student.counselor, university: student.university,
      name: item.name, section: item.section, origin: 'Counselor', requestType: 'Soft Copy', chargeFee: 0,
      uploadedBy: req.user._id, inventoryCorrection: true, receivedIntoInventory: item._id,
      correctionOpen: true, correctionCount: 1, correctionSentAt: now, correctionSentBy: req.user._id, correctionNote: note,
      status: 'Sent_To_University',
      statusHistory: [
        { status: 'Requested', changedBy: req.user._id, at: now, note: 'New Inventory document sent back by Inventory for correction' },
        { status: 'Sent_For_Correction', changedBy: req.user._id, at: now, note: `Sent back to the university for correction: ${note}` },
        { status: 'Sent_To_University', changedBy: req.user._id, at: now, note: 'Waiting for the corrected copy from the university' },
      ],
    });
    await InventoryDocument.updateOne({ _id: item._id }, {
      $set: { correctionSentAt: now, correctionNote: note },
      $unset: { correctionCheckPending: 1, correctionCheckedAt: 1, correctionCheckedBy: 1 },
      $push: { log: { action: 'Sent back to the university for correction', at: now, by: req.user._id, note } },
    });
    await audit('new_inventory_sent_for_correction', 'Student', student._id, req.user, { itemId: item._id, name: item.name, note, docId: doc._id },
      `${student.name}: ${item.name} sent back to the university for correction - ${note}`);
    created.push(doc);
    sent.push(id);
  }
  const byUniversity = new Map();
  created.forEach(d => { const u = String(d.university); if (!byUniversity.has(u)) byUniversity.set(u, []); byUniversity.get(u).push(d); });
  for (const [uniId, docs] of byUniversity) {
    const uniUsers = await User.find({ role: 'University', universityId: uniId, isActive: true }).select('_id').lean();
    if (!uniUsers.length) continue;
    await notify(uniUsers.map(u => u._id), {
      message: docs.length === 1 ? `Correction needed: "${docs[0].name}" - ${note}` : `Correction needed for ${docs.length} documents - ${note}`,
      type: 'doc_forwarded', role: 'University', ...(docs.length === 1 ? { documentId: docs[0]._id } : {}),
    });
  }
  res.json({ sent, failed });
});

// ── Used by the accountant's approval (document.controller) ──
// A held document of the same name and tab (Marksheet / Other) as the request, for the same student — still in
// the office (one sent to or received by the centre, or back at the university for correction, is not here to give)
exports.findDocumentInStock = (studentId, section, docName) =>
  InventoryDocument.findOne({ student: studentId, section, nameKey: InventoryDocument.nameKeyOf(docName), sentToCentreAt: null, centreReceivedAt: null, correctionSentAt: null });
