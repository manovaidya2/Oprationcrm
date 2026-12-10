// ============================================================
// controllers/misc.controller.js
// Notification, Center, Counselor, Dashboard, AuditLog
// ============================================================
const asyncHandler = require('express-async-handler');
const mongoose     = require('mongoose');
const { audit, notify, notifyRole } = require('../utils/helpers');
const { removeCounselorProfile } = require('../utils/counselorRemoval');
const Notification = require('../models/Notification');
const Center       = require('../models/Center');
const Counselor    = require('../models/Counselor');
const Student      = require('../models/Student');
const Payment      = require('../models/Payment');
const StudentDoc   = require('../models/StudentDocument');
const AuditLog     = require('../models/AuditLog');
const User         = require('../models/User');
const PaymentAccount = require('../models/PaymentAccount');
const { markerHasCentre, assignTeamToNewCentre } = require('../utils/teamGroups');
const { currentMain, giveCentreToMain, makeMainCounselor } = require('../utils/mainCounselor');

// Counselor profiles that still have an active Counselor login. Deleting a user in Settings removes only
// the login, so the Counselor profile stays behind — it must not show up in pickers or centre lists.
async function activeCounselorIds() {
  return (await User.find({ role: 'Counselor', isActive: true }).distinct('counselorId')).filter(Boolean);
}

async function assertCenterAccess(req, centerId) {
  // the Accountant manages every centre like Admin (add, edit, delete, counselors, logins, documents, access lists)
  if (['Admin', 'Accountant'].includes(req.user.role)) return;
  if (req.user.role === 'Center') {
    if (String(req.user.centerId) === String(centerId)) return;
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  if (['Counselor', 'ViewerCounselor'].includes(req.user.role)) {
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const allowed = (counselor?.centers || []).some(id => String(id) === String(centerId));
    if (allowed) return;
  }
  // read-only here: the routes that change a centre do not let the Admission Marker in
  if (req.user.role === 'AdmissionMarker' && await markerHasCentre(req.user._id, centerId)) return;
  const e = new Error('Forbidden'); e.status = 403; throw e;
}

// ── NOTIFICATIONS ────────────────────────────────────────────
exports.listNotifications = asyncHandler(async (req, res) => {
  const notifs = await Notification.find({ userId: req.user._id })
    .sort('-at').limit(50);
  res.json(notifs);
});

exports.markRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, read: false }, { $set: { read: true } });
  res.json({ ok: true });
});

exports.markOneRead = asyncHandler(async (req, res) => {
  await Notification.findByIdAndUpdate(req.params.id, { read: true });
  res.json({ ok: true });
});

// ── CENTERS ──────────────────────────────────────────────────
exports.listCenters = asyncHandler(async (req, res) => {
  const { role, counselorId } = req.user;
  let filter = {};

  // Counselor and viewer counselor should only see their assigned centers.
  if (['Counselor', 'ViewerCounselor'].includes(role) && counselorId) {
    const counselor = await Counselor.findById(counselorId).select('centers').lean();
    const assignedCenterIds = counselor?.centers || [];
    filter = { _id: { $in: assignedCenterIds } };
  }
  // the Admission Marker sees only the centres assigned to them
  if (role === 'AdmissionMarker') filter = { admissionMarker: req.user._id };

  // slim=1: just what a list of centres to pick from shows — name, place and the counselors working on each
  if (req.query.slim === '1') {
    const rows = await Center.find(filter).select('name organisationName city state isActive').sort('-createdAt').lean();
    const [linked, main] = await Promise.all([
      Counselor.find({ centers: { $in: rows.map(c => c._id) }, _id: { $in: await activeCounselorIds() } }).select('name centers').lean(),
      currentMain(),
    ]);
    const mainId = String(main?.counselorId || '');
    const byCentre = new Map();
    linked.filter(co => String(co._id) !== mainId).forEach(co => (co.centers || []).forEach(id => {
      const k = String(id); if (!byCentre.has(k)) byCentre.set(k, []); byCentre.get(k).push({ _id: co._id, name: co.name });
    }));
    return res.json(rows.map(c => ({ ...c, coCounselors: byCentre.get(String(c._id)) || [] })));
  }

  const centers = await Center.find(filter)
    .populate('assignedCounselor', 'name')
    .populate('admissionMarker', 'name isActive')
    .populate('allowedUniversities', 'name shortName avatarColor isActive')
    .sort('-createdAt').lean();

  // BUG FIX: Some centers may have assignedCounselor as null (old data).
  // Do a reverse-lookup from Counselor.centers to fill in missing assignedCounselor.
  // Centres held by Admin (their counselor was deleted) stay without a main counselor on purpose
  const missingIds = centers.filter(c => !c.assignedCounselor && !c.heldByAdmin).map(c => String(c._id));
  if (missingIds.length > 0) {
    const allCounselors = await Counselor.find({ centers: { $in: missingIds } }).select('_id name centers').lean();
    // Build a map: centerId -> { _id, name }
    const centerToCounselor = {};
    for (const co of allCounselors) {
      for (const cid of (co.centers || [])) {
        centerToCounselor[String(cid)] = { _id: co._id, name: co.name };
      }
    }
    // Inject into centers and also fix the DB for future calls
    const fixes = [];
    for (const c of centers) {
      if (!c.assignedCounselor) {
        const found = centerToCounselor[String(c._id)];
        if (found) {
          c.assignedCounselor = found;
          // Persist the fix so next call won't need reverse-lookup
          fixes.push({ updateOne: { filter: { _id: c._id }, update: { $set: { assignedCounselor: found._id } } } });
        }
      }
    }
    if (fixes.length) await Center.bulkWrite(fixes, { ordered: false });
  }

  // Extra counselors (besides the main one) who also work on each centre — active logins only
  const linkedCounselors = await Counselor.find({ centers: { $in: centers.map(c => c._id) }, _id: { $in: await activeCounselorIds() } })
    .select('name centers').lean();

  const globalMainId = String((await currentMain())?.counselorId || '');
  centers.forEach(c => {
    if (!c.verificationDocs)    c.verificationDocs    = [];
    if (!c.allowedUniversities) c.allowedUniversities = [];
    // the main counselor is on every centre, so the list is the centre's other counselors; before Admin chooses a
    // main counselor in Settings, every counselor on the centre is listed
    const mainId = globalMainId;
    c.coCounselors = linkedCounselors
      .filter(co => String(co._id) !== mainId && (co.centers || []).some(id => String(id) === String(c._id)))
      .map(co => ({ _id: co._id, name: co.name }));
  });

  // Opt-in pagination — old callers without page/limit keep getting the full array
  if (req.query.page) {
    const page  = Math.max(1, parseInt(req.query.page, 10)  || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const total = centers.length;
    const start = (page - 1) * limit;
    return res.json({ centers: centers.slice(start, start + limit), total, page, pages: Math.ceil(total / limit) || 1 });
  }
  res.json(centers);
});

exports.getCenter = asyncHandler(async (req, res) => {
  const c = await Center.findById(req.params.id)
    .populate('assignedCounselor', 'name avatarColor')
    .populate('allowedUniversities', 'name shortName avatarColor isActive')
    .populate('admissionMarker', 'name')
    .lean();
  if (!c) { const e = new Error('Center not found'); e.status = 404; throw e; }
  if (req.user.role === 'Center' && String(c._id) !== String(req.user.centerId)) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  if (req.user.role === 'AdmissionMarker' && String(c.admissionMarker?._id || '') !== String(req.user._id)) {
    const e = new Error('This centre is not assigned to you'); e.status = 403; throw e;
  }
  if (['Counselor', 'ViewerCounselor'].includes(req.user.role)) {
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const allowed = (counselor?.centers || []).some(id => String(id) === String(c._id));
    if (!allowed) { const e = new Error('Forbidden'); e.status = 403; throw e; }
  }
  if (!c.verificationDocs)    c.verificationDocs    = [];
  if (!c.allowedUniversities) c.allowedUniversities = [];
  res.json(c);
});

// GET /api/centers/:id/universities  — list allowed universities for this center
exports.getCenterUniversities = asyncHandler(async (req, res) => {
  await assertCenterAccess(req, req.params.id);
  const c = await Center.findById(req.params.id)
    .populate('allowedUniversities', 'name shortName avatarColor city isActive').lean();
  if (!c) { const e = new Error('Center not found'); e.status = 404; throw e; }
  res.json(c.allowedUniversities || []);
});

// PUT /api/centers/:id/universities  — set allowed universities (replace whole list)
exports.setCenterUniversities = asyncHandler(async (req, res) => {
  await assertCenterAccess(req, req.params.id);
  const { universityIds } = req.body; // array of IDs
  if (!Array.isArray(universityIds)) { const e = new Error('universityIds array required'); e.status = 400; throw e; }
  const c = await Center.findByIdAndUpdate(
    req.params.id,
    { allowedUniversities: universityIds },
    { new: true }
  ).populate('allowedUniversities', 'name shortName avatarColor city isActive');
  if (!c) { const e = new Error('Center not found'); e.status = 404; throw e; }
  res.json(c.allowedUniversities);
});

// GET /api/centers/:id/payment-accounts  — list allowed payment accounts for this center
exports.getCenterPaymentAccounts = asyncHandler(async (req, res) => {
  await assertCenterAccess(req, req.params.id);
  const c = await Center.findById(req.params.id)
    .populate('allowedPaymentAccounts').lean();
  if (!c) { const e = new Error('Center not found'); e.status = 404; throw e; }
  res.json(c.allowedPaymentAccounts || []);
});

// PUT /api/centers/:id/payment-accounts  — set allowed payment accounts (replace whole list)
exports.setCenterPaymentAccounts = asyncHandler(async (req, res) => {
  await assertCenterAccess(req, req.params.id);
  const { accountIds } = req.body; // array of IDs
  if (!Array.isArray(accountIds)) { const e = new Error('accountIds array required'); e.status = 400; throw e; }
  const c = await Center.findByIdAndUpdate(
    req.params.id,
    { allowedPaymentAccounts: accountIds },
    { new: true }
  ).populate('allowedPaymentAccounts');
  if (!c) { const e = new Error('Center not found'); e.status = 404; throw e; }
  res.json(c.allowedPaymentAccounts);
});

exports.createCenter = asyncHandler(async (req, res) => {
  const body = { ...req.body };
  // Parse array fields sent as JSON strings
  if (typeof body.programInterest === 'string') { try { body.programInterest = JSON.parse(body.programInterest); } catch { body.programInterest = []; } }
  if (typeof body.streams === 'string')         { try { body.streams         = JSON.parse(body.streams);         } catch { body.streams = []; } }

  // an Admission Marker or a Viewer Counselor may name a counselor for the centre (the main counselor gets every
  // centre anyway); a Viewer Counselor may also name its Admission Marker
  let chosenCounselor = null, chosenMarker = null;
  if (['AdmissionMarker', 'ViewerCounselor'].includes(req.user.role)) {
    if (req.user.role === 'AdmissionMarker') ['allowedUniversities', 'paymentAccounts', 'verificationDocs'].forEach(k => delete body[k]);
    const id = String(body.counselorId || body.mainCounselorId || '');
    if (id) {
      chosenCounselor = mongoose.isValidObjectId(id) && (await activeCounselorIds()).some(x => String(x) === id)
        ? await Counselor.findOne({ _id: id, isActive: { $ne: false } }).select('name').lean() : null;
      if (!chosenCounselor) { const e = new Error('Counselor not found'); e.status = 400; throw e; }
    }
  }
  if (req.user.role === 'ViewerCounselor' && body.markerId) {
    chosenMarker = mongoose.isValidObjectId(String(body.markerId)) ? await User.findOne({ _id: body.markerId, role: 'AdmissionMarker', isActive: true }).select('name').lean() : null;
    if (!chosenMarker) { const e = new Error('Admission Marker not found'); e.status = 400; throw e; }
  }
  ['markerId', 'mainCounselorId', 'counselorId', 'admissionMarker', 'assignedCounselor', 'heldByAdmin'].forEach(k => delete body[k]);   // set below

  const center = await Center.create(body);

  // who works on it: the main counselor (every centre), the counselor / viewer who added it, the counselor the marker named
  const main = await giveCentreToMain(center._id);
  if (['Counselor', 'ViewerCounselor'].includes(req.user.role) && req.user.counselorId) {
    await Counselor.updateOne({ _id: req.user.counselorId }, { $addToSet: { centers: center._id } });
  }
  if (chosenCounselor) await Counselor.updateOne({ _id: chosenCounselor._id }, { $addToSet: { centers: center._id } });
  const ownCounselorId = req.user.role === 'Counselor' ? req.user.counselorId : chosenCounselor?._id;
  // no main counselor chosen in Settings yet: the centre's own counselor files its students (as before)
  if (!main && ownCounselorId) await Center.updateOne({ _id: center._id }, { assignedCounselor: ownCounselorId });
  // an Admission Marker who adds a centre works on it
  if (req.user.role === 'AdmissionMarker') {
    await Center.updateOne({ _id: center._id }, { admissionMarker: req.user._id });
    const message = `New centre "${center.name}" (${center.city || ''}) added by ${req.user.name || 'the Admission Marker'}${chosenCounselor ? ` — counselor: ${chosenCounselor.name}` : ''}`;
    const tell = await User.find({ counselorId: { $in: [chosenCounselor?._id, main?.counselorId].filter(Boolean) }, role: 'Counselor', isActive: true }).select('_id').lean();
    if (tell.length) await notify(tell.map(u => u._id), { message, type: 'general' });
    await notifyRole('Admin', { message, type: 'general', role: 'Admin' });
    await audit('center_created', 'Center', center._id, req.user, { counselor: chosenCounselor?.name || null }, message);
  }

  // what a Viewer Counselor chose: the marker goes on the centre, and both are told
  if (req.user.role === 'ViewerCounselor' && (chosenCounselor || chosenMarker)) {
    if (chosenMarker) await Center.updateOne({ _id: center._id }, { admissionMarker: chosenMarker._id });
    const message = `New centre "${center.name}" (${center.city || ''}) added by ${req.user.name || 'the Viewer Counselor'}${chosenCounselor ? ` — counselor: ${chosenCounselor.name}` : ''}${chosenMarker ? ` — admission marker: ${chosenMarker.name}` : ''}`;
    const logins = chosenCounselor ? await User.find({ counselorId: chosenCounselor._id, role: 'Counselor', isActive: true }).select('_id').lean() : [];
    const tell = [...logins.map(u => u._id), ...(chosenMarker ? [chosenMarker._id] : [])];
    if (tell.length) await notify(tell, { message, type: 'general' });
    await audit('center_created', 'Center', center._id, req.user, { counselor: chosenCounselor?.name || null, admissionMarker: chosenMarker?.name || null }, message);
  }

  // Handle verification docs upload
  if (req.files && req.files.length > 0) {
    const docNames = body.docNames ? (typeof body.docNames === 'string' ? JSON.parse(body.docNames) : body.docNames) : [];
    const docs = req.files.map((file, i) => ({
      name:      docNames[i] || file.originalname,
      fileUrl:   `/uploads/${file.filename}`,
      fileName:  file.originalname,
      sizeKb:    Math.round(file.size / 1024),
    }));
    await Center.findByIdAndUpdate(center._id, { $push: { verificationDocs: { $each: docs } } });
  }

  // the creator's team group: its counselors / Viewer Counselor / Admission Marker get the centre too
  const team = await assignTeamToNewCentre(center, req.user, ownCounselorId, { keepMarker: !!chosenMarker });
  if (!main && !ownCounselorId && team?.counselorIds?.length) {
    await Center.updateOne({ _id: center._id }, { assignedCounselor: team.counselorIds[0] });
  }
  if (team) delete team.counselorIds;

  const saved = await Center.findById(center._id).populate('assignedCounselor', 'name').populate('admissionMarker', 'name').lean();
  res.status(201).json({ ...saved, autoAssigned: team });
});

// PUT /api/centers/:id/admission-marker  { userId } — Admin: the Admission Marker who adds this centre's admissions
// ('' removes it). One marker per centre; the old one stops seeing the centre.
exports.assignAdmissionMarker = asyncHandler(async (req, res) => {
  const center = await Center.findById(req.params.id).select('name city admissionMarker').lean();
  if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }
  if (req.user.role === 'ViewerCounselor') await assertCenterAccess(req, center._id);   // their own centres only
  const id = String(req.body.userId || '');
  let marker = null;
  if (id) {
    marker = mongoose.isValidObjectId(id) ? await User.findOne({ _id: id, role: 'AdmissionMarker', isActive: true }).select('name').lean() : null;
    if (!marker) { const e = new Error('Admission Marker not found'); e.status = 404; throw e; }
  }
  const beforeId = String(center.admissionMarker || '');
  if (beforeId === String(marker?._id || '')) { const e = new Error('Nothing changed'); e.status = 400; throw e; }

  await Center.updateOne({ _id: center._id }, marker ? { $set: { admissionMarker: marker._id } } : { $unset: { admissionMarker: 1 } });
  const where = `${center.name}${center.city ? ` (${center.city})` : ''}`;
  if (marker) {
    await notify(marker._id, { message: `${req.user.name || 'Admin'} assigned you centre ${where} — you can add its admissions now.`, type: 'general' });
  }
  if (beforeId && beforeId !== String(marker?._id || '')) {
    await notify(beforeId, { message: `Centre ${where} is no longer assigned to you${marker ? ` (now with ${marker.name})` : ''}.`, type: 'general' });
  }
  const before = beforeId ? await User.findById(beforeId).select('name').lean() : null;
  await audit('center_admission_marker', 'Center', center._id, req.user, { from: before?.name || null, to: marker?.name || null },
    marker ? `Admission Marker of ${center.name}: ${marker.name}${before ? ` (was ${before.name})` : ''}` : `Admission Marker removed from ${center.name} (was ${before?.name || '—'})`);
  res.json({ ok: true, centerId: center._id, admissionMarker: marker ? { _id: marker._id, name: marker.name } : null });
});

exports.updateCenter = asyncHandler(async (req, res) => {
  await assertCenterAccess(req, req.params.id);
  const body = { ...req.body };
  if (typeof body.programInterest === 'string') { try { body.programInterest = JSON.parse(body.programInterest); } catch { body.programInterest = []; } }
  if (typeof body.streams === 'string')         { try { body.streams         = JSON.parse(body.streams);         } catch { body.streams = []; } }

  // Don't overwrite verificationDocs via normal update
  delete body.verificationDocs;

  const c = await Center.findByIdAndUpdate(req.params.id, body, { new: true }).populate('assignedCounselor', 'name');
  if (!c) { const e = new Error('Center not found'); e.status = 404; throw e; }
  res.json(c);
});

// POST /api/centers/:id/docs  — upload verification doc
exports.uploadCenterDoc = asyncHandler(async (req, res) => {
  await assertCenterAccess(req, req.params.id);
  const center = await Center.findById(req.params.id);
  if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }

  if (!req.file) { const e = new Error('No file uploaded'); e.status = 400; throw e; }
  const doc = {
    name:      req.body.name || req.file.originalname,
    fileUrl:   `/uploads/${req.file.filename}`,
    fileName:  req.file.originalname,
    sizeKb:    Math.round(req.file.size / 1024),
  };
  center.verificationDocs.push(doc);
  await center.save();
  res.json(center.verificationDocs);
});

// DELETE /api/centers/:id/docs/:docId  — remove a verification doc
exports.deleteCenterDoc = asyncHandler(async (req, res) => {
  await assertCenterAccess(req, req.params.id);
  const center = await Center.findById(req.params.id);
  if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }
  center.verificationDocs = center.verificationDocs.filter(d => String(d._id) !== req.params.docId);
  await center.save();
  res.json(center.verificationDocs);
});

exports.deleteCenter = asyncHandler(async (req, res) => {
  const center = await Center.findByIdAndDelete(req.params.id);
  // Admin and the Accountant can delete a centre: keep a record of who did it
  if (center) await audit('center_deleted', 'Center', center._id, req.user, { name: center.name, city: center.city || '' },
    `Centre "${center.name}"${center.city ? ` (${center.city})` : ''} deleted by ${req.user.name || req.user.role}`);
  res.status(204).end();
});

// ── COUNSELORS ───────────────────────────────────────────────
// Counselors that can be picked: an active Counselor login (viewer counselors and deleted logins are left out)
exports.listCounselors = asyncHandler(async (_req, res) => {
  const list = await Counselor.find({ _id: { $in: await activeCounselorIds() }, isActive: { $ne: false } })
    .populate('centers', 'name city').sort('-createdAt').lean();
  // the main counselor (Settings) is on every centre already — pickers leave them out
  const mainId = String((await currentMain())?.counselorId || '');
  res.json(list.map(c => ({ ...c, isMain: String(c._id) === mainId })));
});

exports.getCounselor = asyncHandler(async (req, res) => {
  const c = await Counselor.findById(req.params.id).populate('centers', 'name city');
  if (!c) { const e = new Error('Counselor not found'); e.status = 404; throw e; }
  res.json(c);
});

exports.createCounselor = asyncHandler(async (req, res) => {
  res.status(201).json(await Counselor.create(req.body));
});

exports.updateCounselor = asyncHandler(async (req, res) => {
  const c = await Counselor.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!c) { const e = new Error('Counselor not found'); e.status = 404; throw e; }
  res.json(c);
});

exports.deleteCounselor = asyncHandler(async (req, res) => {
  const { centresToAdmin } = await removeCounselorProfile(req.params.id);
  await audit('counselor_deleted', 'Counselor', req.params.id, req.user, { centresToAdmin }, `Counselor profile deleted`);
  res.status(204).end();
});

// POST /api/counselors/:id/centers — make this counselor the MAIN counselor of a centre.
// Extra counselors on the centre keep their access; only the previous main counselor is removed.
exports.addCenterToCounselor = asyncHandler(async (req, res) => {
  const { centerId } = req.body;
  if (!centerId) { const e = new Error('centerId required'); e.status = 400; throw e; }
  const center = await Center.findById(centerId).select('assignedCounselor').lean();
  if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }
  const previousMain = center.assignedCounselor ? String(center.assignedCounselor) : '';
  if (await currentMain()) {
    const e = new Error('The main counselor is chosen in Settings and works on every centre. Add other counselors from the centre\'s Counselors list.'); e.status = 400; throw e;
  }

  if (req.user.role === 'ViewerCounselor') {
    const viewer = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const allowed = (viewer?.centers || []).some(id => String(id) === String(centerId));
    if (!allowed) { const e = new Error('You can assign counselor only for your viewer centers'); e.status = 403; throw e; }
  }

  // A counselor can only claim a centre that has no main counselor yet (e.g. one they just created).
  // Adding a helper counselor goes through POST /centers/:id/counselors instead.
  if (req.user.role === 'Counselor') {
    const self = String(req.params.id) === String(req.user.counselorId || '');
    if (!self || (previousMain && previousMain !== String(req.params.id))) {
      const e = new Error('Only Admin can change the main counselor of a centre'); e.status = 403; throw e;
    }
  }

  if (previousMain && previousMain !== String(req.params.id)) {
    await Counselor.updateOne({ _id: previousMain }, { $pull: { centers: center._id } });
  }

  // Add center to the new counselor
  const c = await Counselor.findByIdAndUpdate(
    req.params.id,
    { $addToSet: { centers: centerId } },
    { new: true }
  ).populate('centers', 'name city');
  if (!c) { const e = new Error('Counselor not found'); e.status = 404; throw e; }

  // Update Center.assignedCounselor (a centre held by Admin gets its counselor back)
  await Center.findByIdAndUpdate(centerId, { assignedCounselor: req.params.id, heldByAdmin: false });
  await Student.updateMany({ center: centerId }, { $set: { counselor: req.params.id } });
  await StudentDoc.updateMany({ center: centerId }, { $set: { counselor: req.params.id } });

  res.json(c);
});

// PUT /api/auth/users/:id/main-counselor — Admin makes this Counselor login the one main counselor
exports.makeMainCounselor = asyncHandler(async (req, res) => {
  res.json(await makeMainCounselor(req.params.id, req.user));
});

// ── CENTRE COUNSELORS ────────────────────────────────────────
// A centre can have several counselors. The main one is Center.assignedCounselor (students are filed
// under them); every counselor whose Counselor.centers holds the centre can work on it and its students.
async function centerCounselorList(center) {
  const activeIds = (await activeCounselorIds()).map(String);
  const mainId = String(center.assignedCounselor || '');
  const globalMainId = String((await currentMain())?.counselorId || '');
  // Active counselors on the centre, plus the main one even if their login was removed (so Admin sees it)
  const rows = await Counselor.find({ centers: center._id, _id: { $in: mainId ? [...activeIds, mainId] : activeIds } })
    .select('name email phone avatarColor isActive').sort('name').lean();
  return rows
    .filter(c => String(c._id) !== globalMainId)   // the main counselor (Settings) is on every centre — not listed
    .map(c => ({ ...c, isPrimary: String(c._id) === mainId, hasLogin: activeIds.includes(String(c._id)) }))
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
}

async function loadCenterForCounselors(req) {
  await assertCenterAccess(req, req.params.id);
  const center = await Center.findById(req.params.id).select('name assignedCounselor').lean();
  if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }
  return center;
}

// GET /api/centers/:id/counselors
exports.getCenterCounselors = asyncHandler(async (req, res) => {
  const center = await loadCenterForCounselors(req);
  res.json(await centerCounselorList(center));
});

// POST /api/centers/:id/counselors  { counselorId } — add another counselor to the centre
exports.addCenterCounselor = asyncHandler(async (req, res) => {
  const center = await loadCenterForCounselors(req);
  const { counselorId } = req.body;
  if (!counselorId || !mongoose.isValidObjectId(counselorId)) { const e = new Error('counselorId required'); e.status = 400; throw e; }

  const [counselor, login] = await Promise.all([
    Counselor.findById(counselorId).select('name isActive centers').lean(),
    User.findOne({ counselorId, role: 'Counselor', isActive: true }).select('_id').lean(),
  ]);
  if (!counselor || counselor.isActive === false) { const e = new Error('Counselor not found'); e.status = 404; throw e; }
  if (!login) { const e = new Error(`${counselor.name} has no active counselor login`); e.status = 400; throw e; }
  if ((counselor.centers || []).some(id => String(id) === String(center._id))) {
    const e = new Error(`${counselor.name} already works on this centre`); e.status = 409; throw e;
  }

  await Counselor.updateOne({ _id: counselor._id }, { $addToSet: { centers: center._id } });
  await audit('center_counselor_added', 'Center', center._id, req.user, { counselorId: counselor._id }, `${counselor.name} added to ${center.name}`);
  await notify(login._id, {
    message: `${req.user.name} added you to centre ${center.name}. You can now work on its students.`,
    role: 'Counselor',
  });
  res.status(201).json(await centerCounselorList(center));
});

// DELETE /api/centers/:id/counselors/:counselorId — remove an extra counselor (not the main one)
exports.removeCenterCounselor = asyncHandler(async (req, res) => {
  const center = await loadCenterForCounselors(req);
  const { counselorId } = req.params;
  if (String(center.assignedCounselor || '') === String(counselorId)) {
    const e = new Error('The main counselor works on every centre — change the main counselor in Settings.'); e.status = 400; throw e;
  }
  const counselor = mongoose.isValidObjectId(counselorId)
    ? await Counselor.findOne({ _id: counselorId, centers: center._id }).select('name').lean()
    : null;
  if (!counselor) { const e = new Error('This counselor is not on this centre'); e.status = 404; throw e; }
  if (await User.exists({ counselorId: counselor._id, role: 'ViewerCounselor' })) {
    const e = new Error('Viewer counselors are managed from the Viewer Counselor setting'); e.status = 400; throw e;
  }

  await Counselor.updateOne({ _id: counselor._id }, { $pull: { centers: center._id } });
  await audit('center_counselor_removed', 'Center', center._id, req.user, { counselorId: counselor._id }, `${counselor.name} removed from ${center.name}`);
  const login = await User.findOne({ counselorId: counselor._id, role: 'Counselor', isActive: true }).select('_id').lean();
  if (login && String(login._id) !== String(req.user._id)) {
    await notify(login._id, { message: `${req.user.name} removed you from centre ${center.name}.`, role: 'Counselor' });
  }
  res.json(await centerCounselorList(center));
});

// ── DASHBOARD ─────────────────────────────────────────────────
exports.assignViewerCounselor = asyncHandler(async (req, res) => {
  const { counselorId } = req.body;
  const center = await Center.findById(req.params.id);
  if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }

  const viewerCounselorIds = await User.find({
    role: 'ViewerCounselor',
    counselorId: { $exists: true, $ne: null },
  }).distinct('counselorId');

  await Counselor.updateMany(
    { _id: { $in: viewerCounselorIds.filter(Boolean) }, centers: center._id },
    { $pull: { centers: center._id } }
  );

  if (!counselorId) {
    return res.json({ ok: true, centerId: center._id, viewerCounselor: null });
  }

  const viewerUser = await User.findOne({
    role: 'ViewerCounselor',
    counselorId,
    isActive: true,
  }).populate({ path: 'counselorId', populate: { path: 'centers', select: 'name city' } });
  if (!viewerUser) { const e = new Error('Viewer counselor not found'); e.status = 404; throw e; }

  const viewerCounselor = await Counselor.findByIdAndUpdate(
    counselorId,
    { $addToSet: { centers: center._id } },
    { new: true }
  ).populate('centers', 'name city');

  viewerUser.counselorId = viewerCounselor;
  res.json({ ok: true, centerId: center._id, viewerCounselor: viewerUser });
});

// counted in the Bank Book: verified, or not needing verification (an old payment without a status too)
const COUNTED_TX = { $in: [{ $ifNull: ['$transactions.verificationStatus', 'not_required'] }, ['verified', 'not_required']] };
const DASH_TZ = 'Asia/Kolkata';   // a payment's month is its month in India

exports.dashboardStats = asyncHandler(async (req, res) => {
  const role = req.user.role;

  if (role === 'Center') {
    const centerId = req.user.centerId;
    const [students, payments] = await Promise.all([
      Student.find({ center: centerId }).lean(),
      Payment.find({ center: centerId }).lean(),
    ]);
    const statusCounts = students.reduce((acc, s) => { acc[s.applicationStatus] = (acc[s.applicationStatus] || 0) + 1; return acc; }, {});
    const totalFees  = payments.reduce((s, p) => s + (p.netFee || 0), 0);
    const totalPaid  = payments.reduce((s, p) => s + (p.paidAmount || 0), 0);
    return res.json({ totalStudents: students.length, statusCounts, totalFees, totalPaid, totalDue: totalFees - totalPaid });
  }

  if (role === 'Accountant') {
    const [pending, docs] = await Promise.all([
      Student.countDocuments({ applicationStatus: { $in: ['Submitted', 'Counselor_Approved', 'Accountant_Pending'] } }),
      StudentDoc.countDocuments({ status: { $in: ['Forwarded', 'Fee_Pending', 'Payment_Submitted'] } }),
    ]);
    return res.json({ pendingAdmissions: pending, pendingDocFees: docs });
  }

  if (role === 'University') {
    const uniId = req.user.universityId;
    const studentFilter = uniId ? { university: uniId } : {};
    const docFilter     = uniId ? { university: uniId } : {};
    const [pending, enrolled, pendingDocs] = await Promise.all([
      Student.countDocuments({ ...studentFilter, applicationStatus: 'Sent_To_University' }),
      Student.countDocuments({ ...studentFilter, applicationStatus: 'Enrolled' }),
      StudentDoc.countDocuments({ ...docFilter, status: { $in: ['Fee_Approved', 'Sent_To_University'] } }),
    ]);
    return res.json({ pendingEnrollment: pending, enrolled, pendingDocs });
  }

  if (role === 'Dispatch') {
    const docs = await StudentDoc.countDocuments({ status: { $in: ['Sent_To_University', 'Dispatch_Received', 'Scanned', 'Payment_Verified'] } });
    return res.json({ pendingDocuments: docs });
  }

  // Admin / Counselor
  let filter = {};
  if (['Counselor', 'ViewerCounselor'].includes(role)) {
    const counselorDoc = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const linkedCenterIds = counselorDoc?.centers || [];
    filter = linkedCenterIds.length > 0
      ? { $or: [{ counselor: req.user.counselorId }, { center: { $in: linkedCenterIds } }] }
      : { counselor: req.user.counselorId };
  }
  const [studentCount, centerCount, counselorCount] = await Promise.all([
    Student.countDocuments(filter),
    Center.countDocuments(),
    Counselor.countDocuments(),
  ]);
  const statusBreakdown = await Student.aggregate([
    { $match: filter },
    { $group: { _id: '$applicationStatus', count: { $sum: 1 } } },
  ]);
  let paymentMatch = {};
  if (filter.counselor || filter.$or) {
    const studentIds = await Student.find(filter).select('_id').lean();
    paymentMatch = { student: { $in: studentIds.map(s => s._id) } };
  }
  // the database adds the fees up (the payments are not loaded)
  const [feeSum] = await Payment.aggregate([
    { $match: paymentMatch },
    { $group: { _id: null, netFee: { $sum: { $ifNull: ['$netFee', 0] } }, paidAmount: { $sum: { $ifNull: ['$paidAmount', 0] } } } },
  ]);
  const totalFees = feeSum?.netFee || 0;
  const totalPaid = feeSum?.paidAmount || 0;

  // Per-center student + fees breakdown, money by month and by account (Admin only) — all added up by the database
  let centersBreakdown = [];
  if (role === 'Admin') {
    const pendingStatuses = ['Submitted','Changes_Requested','Counselor_Approved','Accountant_Pending','Accountant_Rejected','Sent_To_University'];
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    const until = new Date(now.getFullYear(), now.getMonth() + 1, 1);   // (a date typed wrong, e.g. a 5-digit year, stays out — it has no month here)
    const [centreFees, monthly, accountTx, accountDocs, allAccounts, perCentre] = await Promise.all([
      Payment.aggregate([{ $group: { _id: '$center', netFee: { $sum: { $ifNull: ['$netFee', 0] } }, paidAmount: { $sum: { $ifNull: ['$paidAmount', 0] } } } }]),
      // verified payments by the month they were paid (last 12 months)
      Payment.aggregate([
        { $match: { transactions: { $elemMatch: { verificationStatus: 'verified', paidAt: { $gte: since, $lt: until } } } } },
        { $unwind: '$transactions' },
        { $match: { 'transactions.verificationStatus': 'verified', 'transactions.paidAt': { $gte: since, $lt: until } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$transactions.paidAt', timezone: DASH_TZ } }, amount: { $sum: { $ifNull: ['$transactions.amount', 0] } } } },
      ]),
      // by account: verified (or not needing it) fee payments, as the Payment Desk Bank Book counts them …
      Payment.aggregate([
        { $match: { transactions: { $elemMatch: { paidToAccount: { $ne: null } } } } },   // ($elemMatch: on an array, $ne alone would drop a payment with any transaction unassigned)
        { $unwind: '$transactions' },
        { $match: { 'transactions.paidToAccount': { $ne: null }, $expr: COUNTED_TX } },
        { $group: { _id: '$transactions.paidToAccount', total: { $sum: { $ifNull: ['$transactions.amount', 0] } }, count: { $sum: 1 } } },
      ]),
      // … and verified document payments
      StudentDoc.aggregate([
        { $match: { 'payments.verified': true } },
        { $unwind: '$payments' },
        { $match: { 'payments.verified': true, 'payments.paidToAccount': { $ne: null } } },
        { $group: { _id: '$payments.paidToAccount', total: { $sum: { $ifNull: ['$payments.amount', 0] } }, count: { $sum: 1 } } },
      ]),
      PaymentAccount.find().lean(),
      Student.aggregate([
        { $group: {
            _id: '$center',
            total:    { $sum: 1 },
            enrolled: { $sum: { $cond: [{ $eq: ['$applicationStatus', 'Enrolled'] }, 1, 0] } },
            pending:  { $sum: { $cond: [{ $in: ['$applicationStatus', pendingStatuses] }, 1, 0] } },
            draft:    { $sum: { $cond: [{ $eq: ['$applicationStatus', 'Draft'] }, 1, 0] } },
            rejected: { $sum: { $cond: [{ $eq: ['$applicationStatus', 'Rejected'] }, 1, 0] } },
        }},
        { $lookup: { from: 'centers', localField: '_id', foreignField: '_id', as: 'centerData' } },
        { $addFields: { centerInfo: { $arrayElemAt: ['$centerData', 0] } } },
        { $project: {
            centerName: { $ifNull: ['$centerInfo.name', 'Unknown Center'] },
            city:       { $ifNull: ['$centerInfo.city', ''] },
            total: 1, enrolled: 1, pending: 1, draft: 1, rejected: 1,
        }},
        { $sort: { total: -1 } },
      ]),
    ]);

    // Build last 12 months array
    const monthlyMap = Object.fromEntries(monthly.map(m => [m._id, m.amount]));
    const monthlyFees = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyFees.push({ key, label: d.toLocaleString('en-IN', { month: 'short', year: 'numeric' }), amount: monthlyMap[key] || 0 });
    }

    // Attach fee data to each center
    const feesOf = new Map(centreFees.map(c => [String(c._id || ''), c]));
    centersBreakdown = perCentre.map(c => {
      const fees = feesOf.get(String(c._id)) || { netFee: 0, paidAmount: 0 };
      return { ...c, totalFees: fees.netFee, totalPaid: fees.paidAmount, totalDue: fees.netFee - fees.paidAmount };
    });

    // Bank/Account wise breakdown — ALL accounts, with the counted payments' totals (they agree with the Bank Book)
    const bankWiseMap = {};
    allAccounts.forEach(a => {
      bankWiseMap[String(a._id)] = {
        id: String(a._id), label: a.label, mode: a.mode, upiId: a.upiId || '', upiName: a.upiName || '', bankName: a.bankName || '',
        accountNumber: a.accountNumber || '', accountHolder: a.accountHolder || '', ifscCode: a.ifscCode || '', branch: a.branch || '',
        total: 0, count: 0,
      };
    });
    [...accountTx, ...accountDocs].forEach(r => {
      const acc = bankWiseMap[String(r._id)];
      if (!acc) return;   // an account no longer in the list
      acc.total += r.total; acc.count += r.count;
    });
    const bankWiseBreakdown = Object.values(bankWiseMap).sort((a, b) => b.total - a.total);

    // (each account's payments are loaded when its window opens: GET /dashboard/account-transactions)
    return res.json({ studentCount, centerCount, counselorCount, statusBreakdown, totalFees, totalPaid, totalDue: totalFees - totalPaid, centersBreakdown, monthlyFees, bankWiseBreakdown });
  }

  res.json({ studentCount, centerCount, counselorCount, statusBreakdown, totalFees, totalPaid, totalDue: totalFees - totalPaid, centersBreakdown });
});

// GET /dashboard/account-transactions?accountId= — every payment received in one account (the Dashboard's account window
// and its CSV): fee payments counted as the Bank Book counts them, verified document payments, centres' advance deposits
exports.accountTransactions = asyncHandler(async (req, res) => {
  if (req.user.role !== 'Admin') { const e = new Error('Forbidden'); e.status = 403; throw e; }
  if (!mongoose.isValidObjectId(req.query.accountId)) { const e = new Error('Choose an account'); e.status = 400; throw e; }
  const acc = new mongoose.Types.ObjectId(String(req.query.accountId));
  const CentreAdvance = require('../models/CentreAdvance');
  const [fees, docs, advances] = await Promise.all([
    Payment.aggregate([
      { $match: { 'transactions.paidToAccount': acc } },
      { $unwind: '$transactions' },
      { $match: { 'transactions.paidToAccount': acc, 'transactions.source': { $ne: 'Centre Advance' }, $expr: COUNTED_TX } },
      { $project: { _id: 0, student: 1, tx: '$transactions' } },
    ]),
    StudentDoc.aggregate([
      { $match: { 'payments.paidToAccount': acc } },
      { $unwind: '$payments' },
      { $match: { 'payments.verified': true, 'payments.paidToAccount': acc } },
      { $project: { _id: 0, student: 1, name: 1, tx: '$payments' } },
    ]),
    CentreAdvance.find({ kind: 'Deposit', status: 'Active', account: acc }).populate('center', 'name organisationName').lean(),
  ]);
  const ids = list => [...new Set(list.filter(Boolean).map(String))];
  const [students, users] = await Promise.all([
    Student.find({ _id: { $in: ids([...fees, ...docs].map(r => r.student)) } }).select('name').lean(),
    User.find({ _id: { $in: ids([...fees, ...docs].map(r => r.tx.verifiedBy)) } }).select('name').lean(),
  ]);
  const nameOf = new Map(students.map(s => [String(s._id), s.name]));
  const userOf = new Map(users.map(u => [String(u._id), u.name]));
  const row = (studentName, t) => ({
    studentName, amount: t.amount || 0, mode: t.mode || '', utrRef: t.utrRef || '', upiId: t.upiId || '', bankName: t.bankName || '',
    accountHolder: t.accountHolder || '', accountNumber: t.accountNumber || '', paidAt: t.paidAt || null, verifiedAt: t.verifiedAt || null,
    verifiedBy: t.verifiedBy ? { name: userOf.get(String(t.verifiedBy)) || '' } : null,
  });
  res.json([
    ...fees.map(r => row(nameOf.get(String(r.student)) || '', r.tx)),
    ...docs.map(r => row(`${nameOf.get(String(r.student)) || ''} · ${r.name}`, r.tx)),
    ...advances.map(a => row(`${a.center?.name || a.center?.organisationName || 'Centre'} · Advance`, { amount: a.amount, mode: a.mode, utrRef: a.utrRef, paidAt: a.date })),
  ]);
});

// ── AUDIT LOG ─────────────────────────────────────────────────
exports.listAudit = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.entityId) filter.entityId = req.query.entityId;
  if (req.query.entity)   filter.entity   = req.query.entity;
  if (req.query.role)     filter.role     = req.query.role;
  if (req.query.action)   filter.action   = { $regex: req.query.action, $options: 'i' };

  // Date range filter
  if (req.query.from || req.query.to) {
    filter.at = {};
    if (req.query.from) filter.at.$gte = new Date(req.query.from);
    if (req.query.to)   filter.at.$lte = new Date(new Date(req.query.to).setHours(23,59,59,999));
  }

  // Search in message
  if (req.query.search) {
    filter.message = { $regex: req.query.search, $options: 'i' };
  }

  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(100, parseInt(req.query.limit) || 50);
  const skip  = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('performedBy', 'name role email')
      .sort('-at')
      .skip(skip)
      .limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  res.json({ logs, total, page, pages: Math.ceil(total / limit) });
});

// ── Accountant History — combined feed from Student.statusHistory + Document approvals ──
// Building this feed requires scanning students/documents' embedded history arrays.
// We compute it once and cache briefly so subsequent pages of the SAME view are instant
// (no repeated full-collection scan per page request).
let _acctHistoryCache = { data: null, at: 0 };
const ACCT_HISTORY_TTL_MS = 60 * 1000; // 1 minute
let _acctHistoryBuilding = false;

exports.accountantHistory = asyncHandler(async (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page, 10)  || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
  const force = req.query.refresh === '1';

  const now = Date.now();
  // The history is built from every student and document (seconds of work on real data). Nobody waits for that any
  // more: the list the server has is sent at once, and when it is over a minute old a fresh one is built behind it.
  const rebuild = async () => {
    const ACTION_CONFIG = {
      Sent_To_University:  { label: 'Sent to University',        badge: 'bg-purple-100 text-purple-700',  icon: '🎓' },
      University_Rejected: { label: 'Rejected by University',    badge: 'bg-orange-100 text-orange-700',  icon: '🏫' },
      Accountant_Rejected: { label: 'Forwarded to Counselor',    badge: 'bg-red-100 text-red-700',        icon: '↩' },
      Accountant_Pending:  { label: 'Kept Pending',              badge: 'bg-amber-100 text-amber-700',    icon: '⏳' },
      Counselor_Approved:  { label: 'Received from Counselor',   badge: 'bg-indigo-100 text-indigo-700',  icon: '📥' },
      Enrolled:            { label: 'Enrolled by University',    badge: 'bg-emerald-100 text-emerald-700',icon: '✅' },
      Rejected:            { label: 'Rejected → Center',         badge: 'bg-red-100 text-red-700',        icon: '✗' },
      Changes_Requested:   { label: 'Changes Requested → Center',badge: 'bg-amber-100 text-amber-700',    icon: '✏' },
      Submitted:           { label: 'Submitted by Center',       badge: 'bg-blue-100 text-blue-700',      icon: '📤' },
    };
    const ACCOUNTANT_RELEVANT = new Set([
      'Sent_To_University', 'University_Rejected', 'Accountant_Rejected',
      'Accountant_Pending', 'Counselor_Approved',  'Enrolled',
      'Rejected', 'Changes_Requested',
    ]);

    const [allS, allD] = await Promise.all([
      Student.find({})
        .select('name center courseName university universityName enrollmentNumber statusHistory applicationStatus updatedAt rejectionReason changesRequested')
        .populate('center', 'name')
        .lean(),
      StudentDoc.find({ origin: { $nin: ['Inventory', 'Counselor'] } })
        .select('name student center type chargeFee totalPaid status statusHistory payments updatedAt')
        .populate('student', 'name')
        .populate('center', 'name')
        .lean(),
    ]);

    const hist = [];

    allS.forEach(s => {
      const entries = s.statusHistory || [];
      if (entries.length === 0) {
        if (ACCOUNTANT_RELEVANT.has(s.applicationStatus)) {
          hist.push({
            id: `${s._id}-fallback`, type: 'student_action',
            actionStatus: s.applicationStatus,
            actionConfig: ACTION_CONFIG[s.applicationStatus] || { label: s.applicationStatus.replace(/_/g,' '), badge: 'bg-slate-100 text-slate-700', icon: '•' },
            studentId: s._id, studentName: s.name, centerName: s.center?.name,
            courseName: s.courseName, universityName: s.university?.name || s.universityName,
            enrollmentNumber: s.enrollmentNumber, note: s.rejectionReason || s.changesRequested || '',
            doneBy: '—', doneByRole: '', at: s.updatedAt, _sortKey: new Date(s.updatedAt || 0),
          });
        }
        return;
      }
      entries.forEach((entry, idx) => {
        if (!ACCOUNTANT_RELEVANT.has(entry.status)) return;
        hist.push({
          id: `${s._id}-sh-${idx}`, type: 'student_action',
          actionStatus: entry.status,
          actionConfig: ACTION_CONFIG[entry.status] || { label: entry.status.replace(/_/g,' '), badge: 'bg-slate-100 text-slate-700', icon: '•' },
          studentId: s._id, studentName: s.name, centerName: s.center?.name,
          courseName: s.courseName, universityName: s.university?.name || s.universityName,
          enrollmentNumber: s.enrollmentNumber, note: entry.note || '',
          doneBy: entry.changedBy?.name || entry.role || '—', doneByRole: entry.role || '',
          at: entry.at, _sortKey: new Date(entry.at || 0),
        });
      });
    });

    allD.filter(d => ['Fee_Approved','Sent_To_University','Dispatched','Delivered','Payment_Verified'].includes(d.status)).forEach(d => {
      const approvalEntry = (d.statusHistory||[]).slice().reverse().find(h => h.status === 'Fee_Approved');
      hist.push({
        id: d._id, type: 'doc_fee',
        entityName: d.name, studentName: d.student?.name, centerName: d.center?.name,
        chargeFee: d.chargeFee, totalPaid: d.totalPaid, docType: d.type,
        verifiedBy: approvalEntry?.changedBy?.name || 'Accountant',
        verifiedAt: approvalEntry?.at || d.updatedAt,
        verificationNote: approvalEntry?.note || '', status: d.status,
        _sortKey: new Date(approvalEntry?.at || d.updatedAt),
      });
    });

    allD.filter(d => d.status === 'Payment_Verified').forEach(d => {
      (d.payments||[]).filter(p => p.verified).forEach(p => {
        hist.push({
          id: `${d._id}-${p._id}`, type: 'doc_payment',
          entityName: d.name, studentName: d.student?.name, docName: d.name,
          amount: p.amount, mode: p.mode, utrRef: p.utrRef, upiId: p.upiId,
          bankName: p.bankName, accountHolder: p.accountHolder, accountNumber: p.accountNumber, ifscCode: p.ifscCode,
          paidAt: p.paidAt, verifiedBy: p.verifiedBy?.name || 'Accountant',
          verifiedAt: p.verifiedAt || d.updatedAt, verificationNote: '',
          _sortKey: new Date(p.verifiedAt || d.updatedAt),
        });
      });
    });

    hist.sort((a, b) => b._sortKey - a._sortKey);
    _acctHistoryCache = { data: hist, at: Date.now() };
  };
  if (force || !_acctHistoryCache.data) await rebuild();
  else if ((now - _acctHistoryCache.at) > ACCT_HISTORY_TTL_MS && !_acctHistoryBuilding) {
    _acctHistoryBuilding = true;
    rebuild().catch(e => console.warn('accountant history rebuild failed:', e.message)).finally(() => { _acctHistoryBuilding = false; });
  }

  let all = _acctHistoryCache.data;
  if (req.query.search) {
    const q = req.query.search.toLowerCase();
    all = all.filter(h =>
      h.studentName?.toLowerCase().includes(q) ||
      h.centerName?.toLowerCase().includes(q) ||
      h.entityName?.toLowerCase().includes(q) ||
      h.enrollmentNumber?.toLowerCase().includes(q) ||
      h.universityName?.toLowerCase().includes(q) ||
      h.note?.toLowerCase().includes(q) ||
      h.utrRef?.toLowerCase().includes(q) ||
      h.actionConfig?.label?.toLowerCase().includes(q)
    );
  }
  const total = all.length;
  const start = (page - 1) * limit;
  res.json({ history: all.slice(start, start + limit), total, page, pages: Math.ceil(total / limit) || 1 });
});
// GET /api/centers/:id/students - students with their stage breakdown
exports.getCenterStudents = asyncHandler(async (req, res) => {
  if (req.user.role === 'Center' && String(req.params.id) !== String(req.user.centerId)) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  if (['Counselor', 'ViewerCounselor'].includes(req.user.role)) {
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const allowed = (counselor?.centers || []).some(id => String(id) === String(req.params.id));
    if (!allowed) { const e = new Error('Forbidden'); e.status = 403; throw e; }
  }
  if (req.user.role === 'AdmissionMarker' && !(await markerHasCentre(req.user._id, req.params.id))) {
    const e = new Error('This centre is not assigned to you'); e.status = 403; throw e;
  }
  const students = await Student.find({ center: req.params.id })
    .populate('counselor', 'name avatarColor')
    .populate('createdBy', 'name role')
    .populate('lastUpdatedBy', 'name role')
    .populate('statusHistory.changedBy', 'name role')
    .sort('-createdAt')
    .lean();
  res.json(students);
});
