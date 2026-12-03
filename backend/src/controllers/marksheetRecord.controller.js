const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Student = require('../models/Student');
const StudentDoc = require('../models/StudentDocument');
const InventoryDocument = require('../models/InventoryDocument');
const Center = require('../models/Center');
const University = require('../models/University');
const User = require('../models/User');
const { audit, notify } = require('../utils/helpers');

// Request Marksheet Record (Inventory): every student with their marksheets as a sheet — what is in the New
// Inventory, what is requested from the university, what is missing. The Inventory team ticks missing marksheets
// (any students) and requests them from the university in one go. These are direct requests (origin 'Counselor',
// the same as a counselor's): the university sends them, the Inventory team marks them received and checks them
// for corrections on the Marksheet Requests page, and they end in the New Inventory.

const isId = v => mongoose.isValidObjectId(v);
const fail = (status, message) => { const e = new Error(message); e.status = status; return e; };
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const keyOf = InventoryDocument.nameKeyOf;
const cleanName = n => String(n || '').trim().replace(/\s+/g, ' ').slice(0, 120);

// a request that is with the university (or on its way back)
const AT_UNIVERSITY = ['Sent_To_University', 'University_Dispatched'];
// a counselor's (or the accountant-approved centre's) marksheet request waiting for the Inventory to send it
const WITH_INVENTORY = ['With_Inventory'];
// a centre's request still with the counselor / accountant (not yet with the Inventory)
const CENTRE_PENDING = ['Requested', 'Changes_Requested', 'Forwarded', 'Fee_Pending', 'Fee_Approved'];
const OPEN = [...AT_UNIVERSITY, ...WITH_INVENTORY, ...CENTRE_PENDING];
const { sectionOf, movedToOther } = require('../utils/docSection');

const placeOf = i => (i.correctionSentAt ? 'correction' : i.centreReceivedAt ? 'received' : i.sentToCentreAt ? 'sent' : i.correctionCheckPending ? 'check' : 'office');
const firstAt = (s, status) => {
  const times = (s.statusHistory || []).filter(h => h.status === status && h.at).map(h => new Date(h.at).getTime());
  return times.length ? new Date(Math.min(...times)) : null;
};

// "2026-11-01" → start / end of that day
function dayRange(from, to) {
  const ymd = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : '');
  const f = ymd(from); const t = ymd(to);
  if (!f && !t) return null;
  const range = {};
  if (f) range.$gte = new Date(`${f}T00:00:00`);
  if (t) range.$lte = new Date(`${t}T23:59:59.999`);
  return range;
}

// GET /marksheet-record?search=&centerId=&universityId=&enrolledFrom=&enrolledTo=&submittedFrom=&submittedTo=&show=all|enrolled|requested&page=&limit=
exports.list = asyncHandler(async (req, res) => {
  const q = req.query;
  const and = [];
  const search = String(q.search || '').trim().slice(0, 60);
  if (search) and.push({ $or: [{ name: new RegExp(esc(search), 'i') }, { enrollmentNumber: new RegExp(esc(search), 'i') }, { phone: new RegExp(esc(search), 'i') }] });
  if (isId(q.centerId)) and.push({ center: q.centerId });
  if (isId(q.universityId)) and.push({ university: q.universityId });
  const enrolled = dayRange(q.enrolledFrom, q.enrolledTo);
  if (enrolled) and.push({ statusHistory: { $elemMatch: { status: 'Enrolled', at: enrolled } } });
  const submitted = dayRange(q.submittedFrom, q.submittedTo);
  if (submitted) and.push({ statusHistory: { $elemMatch: { status: 'Submitted', at: submitted } } });
  const show = ['enrolled', 'requested'].includes(q.show) ? q.show : 'all';
  if (show !== 'all') and.push({ enrollmentNumber: { $nin: [null, ''] } });
  if (show === 'requested') {
    const ids = await StudentDoc.distinct('student', { status: { $in: [...AT_UNIVERSITY, ...WITH_INVENTORY] }, origin: { $ne: 'Added' } });
    and.push({ _id: { $in: ids } });
  }
  const filter = and.length ? { $and: and } : {};

  const limit = Math.min(200, Math.max(10, Number(q.limit) || 50));
  const page = Math.max(1, Number(q.page) || 1);
  const total = await Student.countDocuments(filter);
  const students = await Student.find(filter).select('name enrollmentNumber phone courseName courseYear applicationStatus center university statusHistory')
    .populate('center', 'name').populate('university', 'name shortName')
    .sort('name').skip((page - 1) * limit).limit(limit).lean();

  const ids = students.map(s => s._id);
  const [items, requests, centres, universities] = await Promise.all([
    InventoryDocument.find({ student: { $in: ids }, section: 'Marksheet' }).select('student name nameKey receivedAt createdAt correctionCheckPending correctionSentAt sentToCentreAt centreReceivedAt').lean(),
    StudentDoc.find({ student: { $in: ids }, status: { $in: OPEN }, origin: { $ne: 'Added' } })
      .select('student name section origin status urgent createdAt statusHistory.status statusHistory.at').lean(),
    Center.find({}).select('name').sort('name').lean(),
    University.find({}).select('name shortName').sort('name').lean(),
  ]);
  const group = list => list.reduce((m, x) => { const k = String(x.student); (m[k] = m[k] || []).push(x); return m; }, {});
  const itemsBy = group(items);
  const reqBy = group(requests.filter(d => sectionOf(d.section, d.name) === 'Marksheet'));
  const sentAt = d => [...(d.statusHistory || [])].reverse().find(h => h.status === 'Sent_To_University')?.at || d.createdAt;

  res.json({
    page, limit, total, pages: Math.max(1, Math.ceil(total / limit)),
    options: { centres, universities },
    students: students.map(s => ({
      _id: s._id, name: s.name, enrollmentNumber: s.enrollmentNumber || '', phone: s.phone || '',
      courseName: s.courseName || '', courseYear: s.courseYear || '', applicationStatus: s.applicationStatus || '',
      center: s.center ? { _id: s.center._id, name: s.center.name } : null,
      university: s.university ? { _id: s.university._id, name: s.university.shortName || s.university.name } : null,
      enrolledAt: firstAt(s, 'Enrolled'), submittedAt: firstAt(s, 'Submitted'),
      canRequest: !!String(s.enrollmentNumber || '').trim() && !!s.university,
      items: (itemsBy[String(s._id)] || []).map(i => ({ _id: i._id, name: i.name, key: i.nameKey, place: placeOf(i), at: i.receivedAt || i.createdAt })),
      requests: (reqBy[String(s._id)] || []).map(d => ({
        _id: d._id, name: d.name, key: keyOf(d.name), status: d.status, origin: d.origin, urgent: !!d.urgent,
        stage: AT_UNIVERSITY.includes(d.status) ? 'university' : WITH_INVENTORY.includes(d.status) ? 'inventory' : 'centre',
        at: AT_UNIVERSITY.includes(d.status) ? sentAt(d) : d.createdAt,
      })),
    })),
  });
});

// POST /marksheet-record/request { items: [{ studentId, name }] } — request the ticked marksheets from the university.
// A marksheet a counselor already asked the Inventory for (With_Inventory) is sent on as it is; others become new
// direct requests. Held, already requested, or still waiting with the centre's counselor / accountant: not requested.
exports.request = asyncHandler(async (req, res) => {
  const raw = Array.isArray(req.body.items) ? req.body.items : [];
  if (!raw.length) throw fail(400, 'Tick the marksheets to request');
  if (raw.length > 300) throw fail(400, 'At most 300 marksheets at a time');
  const byStudent = new Map();
  raw.forEach(x => {
    const name = cleanName(x?.name);
    if (!isId(x?.studentId) || !name) return;
    const sid = String(x.studentId);
    if (!byStudent.has(sid)) byStudent.set(sid, new Map());
    if (!byStudent.get(sid).has(keyOf(name))) byStudent.get(sid).set(keyOf(name), name);   // the same marksheet ticked twice: once, as first written
  });
  if (!byStudent.size) throw fail(400, 'Tick the marksheets to request');

  const students = await Student.find({ _id: { $in: [...byStudent.keys()] } }).select('name enrollmentNumber center counselor university').lean();
  const studentOf = new Map(students.map(s => [String(s._id), s]));
  const ids = students.map(s => s._id);
  const [held, open] = await Promise.all([
    InventoryDocument.find({ student: { $in: ids }, section: 'Marksheet' }).select('student nameKey correctionSentAt').lean(),
    StudentDoc.find({ student: { $in: ids }, status: { $in: OPEN }, origin: { $ne: 'Added' } }),
  ]);
  const heldOf = new Map(held.map(i => [`${i.student}|${i.nameKey}`, i]));
  const openOf = new Map();
  open.forEach(d => { const k = `${d.student}|${keyOf(d.name)}`; if (!openOf.has(k)) openOf.set(k, []); openOf.get(k).push(d); });

  const requested = [];
  const failed = [];
  const asked = [];   // the requests now with the university
  const now = new Date();
  for (const [sid, names] of byStudent) {
    const s = studentOf.get(sid);
    for (const [key, name] of names) {
      const no = error => failed.push({ studentId: sid, student: s?.name || '', name, error });
      if (!s) { no('Student not found'); continue; }
      if (movedToOther(name)) { no('Not a marksheet — an Other document: the centre requests it from the Other Documents tab'); continue; }
      if (!String(s.enrollmentNumber || '').trim()) { no('No enrollment number yet'); continue; }
      if (!s.university) { no('The student has no university'); continue; }
      const item = heldOf.get(`${sid}|${key}`);
      if (item) { no(item.correctionSentAt ? 'At the university for correction' : 'Already in the New Inventory'); continue; }
      const existing = openOf.get(`${sid}|${key}`) || [];
      if (existing.some(d => AT_UNIVERSITY.includes(d.status))) { no('Already requested from the university'); continue; }
      if (existing.some(d => CENTRE_PENDING.includes(d.status))) { no("The centre's request is still with the counselor / accountant"); continue; }
      const waiting = existing.find(d => WITH_INVENTORY.includes(d.status));
      if (waiting) {   // the counselor's request for it: send that one
        waiting.statusHistory.push({ status: 'Sent_To_University', changedBy: req.user._id, at: now, note: 'Requested from the university by Inventory (Request Marksheet Record)' });
        waiting.status = 'Sent_To_University';
        await waiting.save();
        asked.push(waiting);
        requested.push({ studentId: sid, student: s.name, name: waiting.name, docId: waiting._id, existing: true });
        continue;
      }
      const doc = await StudentDoc.create({
        student: s._id, center: s.center, counselor: s.counselor, university: s.university,
        name, section: 'Marksheet', origin: 'Counselor', requestType: 'Soft Copy', chargeFee: 0,
        uploadedBy: req.user._id, status: 'Sent_To_University',
        statusHistory: [
          { status: 'Requested', changedBy: req.user._id, at: now, note: 'Requested by Inventory (Request Marksheet Record)' },
          { status: 'Sent_To_University', changedBy: req.user._id, at: now, note: 'Requested from the university by Inventory' },
        ],
      });
      asked.push(doc);
      requested.push({ studentId: sid, student: s.name, name, docId: doc._id });
    }
  }

  // tell each university what was asked; a counselor whose request was sent on hears about it
  const byUniversity = new Map();
  asked.forEach(d => { const u = String(d.university); if (!byUniversity.has(u)) byUniversity.set(u, []); byUniversity.get(u).push(d); });
  for (const [uniId, docs] of byUniversity) {
    const uniUsers = await User.find({ role: 'University', universityId: uniId, isActive: true }).select('_id').lean();
    if (!uniUsers.length) continue;
    await notify(uniUsers.map(u => u._id), docs.length === 1
      ? { message: `Marksheet requested: "${docs[0].name}"`, type: 'doc_forwarded', documentId: docs[0]._id, studentId: docs[0].student, role: 'University' }
      : { message: `${docs.length} marksheets requested`, type: 'doc_forwarded', role: 'University' });
  }
  for (const d of asked.filter(x => x.uploadedBy && String(x.uploadedBy) !== String(req.user._id))) {
    await notify(d.uploadedBy, { message: `Inventory requested "${d.name}" from the university`, type: 'doc_forwarded', documentId: d._id, studentId: d.student });
  }
  if (requested.length) {
    await audit('marksheet_record_requested', 'StudentDocument', asked[0]._id, req.user, { count: requested.length, students: byStudent.size },
      `Requested from the university (Request Marksheet Record): ${requested.length} marksheet${requested.length === 1 ? '' : 's'}`);
  }
  res.status(requested.length ? 201 : 400).json({ requested, failed, ...(requested.length ? {} : { error: failed.map(f => `${f.student} — ${f.name}: ${f.error}`).join('; ') }) });
});
