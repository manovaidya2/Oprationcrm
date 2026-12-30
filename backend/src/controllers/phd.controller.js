// PhD admissions — the centre's side: the Application Form, the Entrance Exam Form, the fee / Research Work / documents, submit to
// the PhD Coordinator, later payments, and a Research Work applied for after the admission.
// A separate flow from the regular admissions: its own collection (PhdScholar) and its own routes (/api/phd/…).
const asyncHandler = require('express-async-handler');
const fs = require('fs');
const { phdSchedule } = require('../utils/phdSessions');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const Center = require('../models/Center');
const Counselor = require('../models/Counselor');
const University = require('../models/University');
const PhdBank = require('../models/PhdBank');
const { audit } = require('../utils/helpers');
const { markerHasCentre, notYourCentre } = require('../utils/teamGroups');
const { cleanPhdWork, phdFees, phdWorkStage, phdWorkCameBack } = require('../utils/phdWork');
const { phdItemRequestsView } = require('../utils/phdItemRequests');
const { notifyRole } = require('../utils/helpers');
const { phdItemLists } = require('../utils/phdItems');
const { cleanApplicationForm, cleanEntranceForm, syncForms, phdFormsState, phdFormsProblem } = require('../utils/phdForms');
const { PHD_ROLES } = require('../utils/phdRoles');
const { entranceResultView } = require('../utils/phdEntranceResult');
const { centreWork, forCentre } = require('../utils/phdCentreView');
const { phdTimelines } = require('../utils/phdTimeline');
const { phdPastCoordinator, phdPaymentPlace } = require('../utils/phdPayments');
const { phdReportView } = require('../utils/phdReports');

const fail = (status, message) => Object.assign(new Error(message), { status });
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const rupees = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };

const CENTRE_EDITABLE = ['Draft', 'Changes_Requested'];   // while the form is with the centre
const TEXT_FIELDS = ['name', 'fatherName', 'motherName', 'category', 'aadharNumber', 'phone', 'email', 'address', 'city', 'state', 'pinCode', 'subject', 'session'];
const DOCUMENTS_NAME = 'All documents (single PDF)';
const IMAGES = { photo: 'photograph', studentSignature: 'signature of the student', guardianSignature: 'signature of father / guardian' };
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// ── uploads ──────────────────────────────────────────────────
// multer has already written the files when a request turns out to be wrong: take them away again
function dropUploads(req) {
  const files = [...(Array.isArray(req.files) ? req.files : []), ...(req.file ? [req.file] : [])];
  files.forEach(f => fs.unlink(f.path, () => {}));
}
const withUploads = fn => asyncHandler(async (req, res, next) => {
  try { await fn(req, res, next); } catch (e) { dropUploads(req); throw e; }
});
function filesOf(req) {
  const map = new Map();
  (Array.isArray(req.files) ? req.files : []).forEach(f => map.set(f.fieldname, f));
  if (req.file) map.set(req.file.fieldname, req.file);
  return map;
}
// a form with files sends everything else as one JSON field, "data"
function readData(req) {
  const raw = req.body?.data;
  if (typeof raw === 'string') { try { return JSON.parse(raw) || {}; } catch { throw fail(400, 'Could not read the form'); } }
  return req.body && typeof req.body === 'object' ? req.body : {};
}

// ── who may work in a centre's PhD section ───────────────────
// The centre itself, and the logins that can open that centre's panel (its counselors, its Admission Marker); Admin.
async function assertCentre(req, centerId) {
  const { role } = req.user;
  if (!centerId || !mongoose.isValidObjectId(String(centerId))) throw fail(400, 'Centre required');
  if (role === 'Admin') return;
  if (PHD_ROLES.includes(role)) return;   // the PhD team: every centre (the routes decide what each of them may do)
  if (role === 'Center') {
    if (String(centerId) === String(req.user.centerId)) return;
    throw fail(403, 'Forbidden');
  }
  if (role === 'Counselor') {
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    if ((counselor?.centers || []).some(id => String(id) === String(centerId))) return;
    throw fail(403, 'This centre is not assigned to you');
  }
  if (role === 'AdmissionMarker') {
    if (await markerHasCentre(req.user._id, centerId)) return;
    throw notYourCentre();
  }
  throw fail(403, 'Forbidden');
}
const centreOfRequest = req => (req.user.role === 'Center' ? req.user.centerId : (req.query.centerId || undefined));

async function loadScholar(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'PhD scholar not found');
  const scholar = await PhdScholar.findById(req.params.id);
  if (!scholar) throw fail(404, 'PhD scholar not found');
  await assertCentre(req, scholar.center);
  return scholar;
}

// ── the form ─────────────────────────────────────────────────
function applyDetails(scholar, d) {
  for (const key of TEXT_FIELDS) if (key in d) scholar[key] = str(d[key], key === 'address' ? 300 : 120);
  if ('gender' in d) scholar.gender = ['Male', 'Female', 'Other'].includes(d.gender) ? d.gender : '';
  if ('studyMode' in d) scholar.studyMode = ['Full-time', 'Part-time'].includes(d.studyMode) ? d.studyMode : '';
  if ('dob' in d) {
    const dob = d.dob ? new Date(d.dob) : null;
    scholar.dob = dob && !Number.isNaN(dob.getTime()) ? dob : undefined;
  }
  if ('admissionFee' in d) scholar.admissionFee = rupees(d.admissionFee);
  if ('applicationForm' in d) scholar.applicationForm = cleanApplicationForm(d.applicationForm);
  if ('entranceForm' in d) scholar.entranceForm = { ...cleanEntranceForm(d.entranceForm), faculty: scholar.entranceForm?.faculty };   // the faculty is the coordinator's
}

// the photograph and the two signatures: images, each in its own field; a new one takes the place of the old one
function applyImages(scholar, files) {
  for (const [field, name] of Object.entries(IMAGES)) {
    const file = files.get(field);
    if (!file) continue;
    if (!/\.(jpe?g|png|webp)$/i.test(file.originalname || '')) throw fail(400, `Upload the ${name} as an image (JPG or PNG)`);
    if (file.size > MAX_IMAGE_BYTES) throw fail(400, `The ${name} must be 5 MB or less`);
    scholar[field] = `/uploads/${file.filename}`;
  }
}

async function applyUniversity(scholar, d) {
  if (!('universityId' in d)) return;
  if (!d.universityId) { scholar.university = undefined; scholar.universityName = ''; return; }
  if (String(scholar.university || '') === String(d.universityId)) return;
  const uni = mongoose.isValidObjectId(d.universityId) ? await University.findById(d.universityId).select('name isActive').lean() : null;
  if (!uni) throw fail(404, 'University not found');
  if (uni.isActive === false) throw fail(400, 'This university is inactive and cannot be selected');
  scholar.university = uni._id;
  scholar.universityName = uni.name;
}

// The Research Work's document: optional, one file (a PDF or a photo)
function workDocumentOf(file) {
  if (!file) return null;
  if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.originalname || '')) throw fail(400, 'Research Work: upload a PDF or a photo (JPG, PNG) as the document');
  return { fileUrl: `/uploads/${file.filename}`, fileName: str(file.originalname, 160), sizeKb: Math.round(file.size / 1024), uploadedAt: new Date() };
}

function applyPhdWorkOfForm(scholar, d, files, user, strict) {
  if (!('phdWork' in d)) {
    if (strict) cleanPhdWork(scholar.phdWork, { strict: true });   // what is saved must be complete to submit
    return;
  }
  const clean = cleanPhdWork(d.phdWork, { strict });
  const before = scholar.phdWork || {};
  if (!clean.selected && (scholar.payments || []).some(p => p.purpose === 'work' && p.status !== 'rejected')) {
    throw fail(400, 'A payment is entered for the Research Work, so it cannot be taken off');
  }
  const keep = clean.selected && before.selected;   // it was already asked for: the first date stays
  if (keep && before.tf?.sentAt && !clean.orcidId) clean.orcidId = before.orcidId || '';   // with the TF Panel: its iD can be corrected, not emptied
  // a new file takes the place of the saved one; d.phdWork.removeDocument takes the saved one off
  const old = keep && before.document?.fileUrl && d.phdWork?.removeDocument !== true
    ? { fileUrl: before.document.fileUrl, fileName: before.document.fileName, sizeKb: before.document.sizeKb, uploadedAt: before.document.uploadedAt } : undefined;
  const document = clean.selected ? workDocumentOf(files.get('workDocument')) || old : undefined;
  scholar.phdWork = {
    ...clean,
    document,
    appliedWith: clean.selected ? (keep && before.appliedWith ? before.appliedWith : 'admission') : '',
    appliedAt:   clean.selected ? (keep && before.appliedAt ? before.appliedAt : new Date()) : undefined,
    appliedBy:   clean.selected ? (keep && before.appliedBy ? before.appliedBy : user._id) : undefined,
    // (one that came back to the coordinator for its ORCID iD does not go on by itself when the centre fills it here)
    status:      clean.selected && keep ? (phdWorkCameBack(before) ? 'Requested' : before.status || '') : '',
    sentBackReason: clean.selected && keep ? (before.sentBackReason || '') : '',
    forwardedAt: clean.selected && keep ? before.forwardedAt : undefined,
    forwardedBy: clean.selected && keep ? before.forwardedBy : undefined,
    // (without its ORCID iD the request is with the coordinator again, not with the TF Panel)
    tf: keep && clean.orcidId && before.tf?.sentAt ? scholar.toObject().phdWork.tf : undefined,   // all that was done on it since stays
  };
  if (!clean.selected) scholar.set('workTimeline', undefined);   // no Research Work any more: its timeline goes too
}

// The scholar's documents: ONE PDF holding all of them (as in the regular admission form). A new PDF takes the place of
// the old one; d.removeDocuments takes it off.
function applyDocuments(scholar, d, files) {
  const file = files.get('documentsPdf');
  if (file) {
    const isPdf = file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname || '');
    if (!isPdf) throw fail(400, 'Please upload a PDF file only for the documents');
    scholar.documents = [{ name: DOCUMENTS_NAME, fileUrl: `/uploads/${file.filename}`, fileName: str(file.originalname, 160), sizeKb: Math.round(file.size / 1024), uploadedAt: new Date() }];
  } else if (d.removeDocuments === true) {
    scholar.documents = [];
  }
}

// a payment as it was typed, with its screenshot → as it is saved
// purpose: 'admission' (the admission fee), 'work' (the Research Work charge) or 'report' (utils/phdReports.js)
async function cleanPayment(scholar, p, file, user, purpose) {
  const amount = rupees(p?.amount);
  if (!amount) throw fail(400, 'Payment: enter the amount');
  if (!['UPI', 'Bank Transfer'].includes(p.mode)) throw fail(400, 'Payment: choose the payment mode');
  const utrRef = str(p.utrRef, 60);
  if (!utrRef) throw fail(400, 'Payment: enter the UTR / reference number');
  if (!file) throw fail(400, 'Payment: upload the payment screenshot');
  const entered = [...(scholar.payments || []), ...(scholar.reportRequests || []).flatMap(r => r.payments || [])];
  if (entered.some(x => x.status !== 'rejected' && str(x.utrRef).toUpperCase() === utrRef.toUpperCase())) {
    throw fail(400, 'This UTR / reference number is already entered for this scholar');
  }
  // PhD money goes into the PhD banks only (their own list), so it is reconciled apart from the regular payments.
  // Every payment names its PhD bank: one without a bank could not be reconciled.
  if (!p.paidToAccount) {
    throw fail(400, (await PhdBank.exists({ isActive: true }))
      ? 'Payment: choose the PhD bank it was paid to'
      : 'No PhD bank is set up yet. Ask Admin to add one in PhD Settings, then add the payment.');
  }
  const account = mongoose.isValidObjectId(p.paidToAccount) ? await PhdBank.findOne({ _id: p.paidToAccount, isActive: true }).select('label').lean() : null;
  if (!account) throw fail(400, 'Payment: choose one of the PhD banks');
  const paidAt = p.paidAt ? new Date(p.paidAt) : new Date();
  return {
    amount,
    mode: p.mode,
    utrRef,
    bankName: str(p.bankName, 80),
    accountHolder: str(p.accountHolder, 80),
    accountNumber: str(p.accountNumber, 40),
    ifscCode: str(p.ifscCode, 20),
    paidToAccount: account._id,
    paidToAccountLabel: account.label,
    paymentScreenshot: `/uploads/${file.filename}`,
    note: str(p.note, 300),
    paidAt: Number.isNaN(paidAt.getTime()) ? new Date() : paidAt,
    recordedBy: user._id,
    purpose,
    status: 'pending',
  };
}
exports.cleanPayment = cleanPayment;
async function addPaymentTo(scholar, p, file, user, purpose = 'admission') {
  const payment = await cleanPayment(scholar, p, file, user, purpose);
  scholar.payments.push(payment);
  return payment.amount;
}

// everything the form carries; `strict` when it is being submitted
async function fillFromForm(scholar, d, files, user, strict) {
  const schedule = phdSchedule(d.session);
  if (d.session && d.session !== scholar.session && !schedule) throw fail(400, 'Select a listed PhD session');
  applyDetails(scholar, d);
  if (schedule) scholar.session = schedule.session;
  await applyUniversity(scholar, d);
  applyPhdWorkOfForm(scholar, d, files, user, strict);
  applyDocuments(scholar, d, files);
  applyImages(scholar, files);
  syncForms(scholar);
  if (d.payment && rupees(d.payment.amount)) await addPaymentTo(scholar, d.payment, files.get('paymentScreenshot'), user);
  // the Research Work's own payment, entered in the form ({ workPayment } with the file "workPaymentScreenshot")
  if (d.workPayment && rupees(d.workPayment.amount)) {
    if (!scholar.phdWork?.selected) throw fail(400, 'Research Work is not applied for this scholar');
    await addPaymentTo(scholar, d.workPayment, files.get('workPaymentScreenshot'), user, 'work');
  }
  scholar.lastUpdatedBy = user._id;
  scholar.lastUpdatedAt = new Date();
}

function pushHistory(scholar, user, note, status = scholar.status) {
  scholar.statusHistory.push({ status, note, changedBy: user._id, role: user.role, at: new Date() });
}

// A Research Work request always comes with a payment of its charge (one that is not rejected)
const NO_WORK_PAYMENT = 'Research Work: add its payment';
const hasWorkPayment = scholar => (scholar.payments || []).some(p => p.purpose === 'work' && p.status !== 'rejected');

// It goes to the PhD Coordinator only when both forms are complete, the fee is entered and the documents PDF is uploaded
// (and, when Research Work is applied for, its payment is entered).
function markSubmitted(scholar, user) {
  if (!phdSchedule(scholar.session)) throw fail(400, 'Select a listed PhD session');
  const problem = phdFormsProblem(scholar);
  if (problem) throw fail(400, problem);
  cleanPhdWork(scholar.phdWork, { strict: true });
  if (scholar.phdWork?.selected && !hasWorkPayment(scholar)) throw fail(400, NO_WORK_PAYMENT);
  // a Research Work request that was sent back goes to the coordinator again with the form
  if (scholar.phdWork?.status === 'Changes_Requested') { scholar.phdWork.status = 'Requested'; scholar.phdWork.sentBackReason = ''; }
  const again = scholar.status === 'Changes_Requested';
  scholar.status = 'Submitted';
  if (!scholar.submittedAt) scholar.submittedAt = new Date();
  scholar.changesRequested = '';
  pushHistory(scholar, user, again ? 'Corrected and sent again to the PhD Coordinator' : 'Submitted to the PhD Coordinator');
}

// what the pages get: the scholar with its fee figures
function view(scholar) {
  const obj = typeof scholar.toObject === 'function' ? scholar.toObject() : scholar;
  const payments = (obj.payments || []).map(p => ({ ...p, place: phdPaymentPlace(p, obj) }));   // whose turn each payment is
  const lists = phdItemLists(obj), entranceResult = entranceResultView(obj);
  return { ...obj, payments, reportRequests: (obj.reportRequests || []).map(phdReportView).reverse(), fees: phdFees(obj), workStage: phdWorkStage(obj.phdWork), ...phdTimelines(obj), ...lists, forms: phdFormsState(obj), entranceResult, coordinatorRequests: phdItemRequestsView(obj, lists.deliverables, entranceResult) };
}
// the PhD Coordinators are told when a centre sends them something
const tellCoordinators = message => notifyRole('PhdCoordinator', { message, type: 'general' });
const tellSubmitted = scholar => tellCoordinators(`PhD admission of ${scholar.name} is ${/sent again/.test(scholar.statusHistory.at(-1)?.note || '') ? 'corrected and sent again' : 'submitted'} by the centre${scholar.phdWork?.selected ? ', with Research Work' : ''}. Open PhD Admissions to check it.`);
const fullScholar = id => PhdScholar.findById(id)
  .populate('center', 'name city state')
  .populate('university', 'name shortName')
  .populate('createdBy', 'name role')
  .populate('payments.recordedBy', 'name role')
  .populate('payments.verifiedBy', 'name role')
  .populate('coordinatorCheck.by', 'name role')
  .populate('accountantCheck.by', 'name role')
  .populate('phdWork.tf.sentBy', 'name role')
  .populate('reportRequests.payments.recordedBy reportRequests.payments.verifiedBy', 'name role')
  .populate('demands.doneBy deliverables.doneBy', 'name role')
  .populate('entranceResult.savedBy', 'name role')
  .populate('statusHistory.changedBy', 'name role');
// the fields of the two forms only (not the fee, the session or the documents): for the PhD Accountant's corrections
const FORM_KEYS = [...TEXT_FIELDS.filter(k => !['session', 'city', 'state'].includes(k)), 'gender', 'dob', 'applicationForm', 'entranceForm'];
function applyForms(scholar, d, files) {
  applyDetails(scholar, Object.fromEntries(FORM_KEYS.filter(k => k in d).map(k => [k, d[k]])));
  const faculty = str(d.entranceForm?.faculty, 120);
  if (faculty) scholar.set('entranceForm.faculty', faculty);
  applyImages(scholar, files);
  syncForms(scholar);
}
// used by the PhD team's controllers too
exports.applyForms = applyForms;
exports.withUploads = withUploads;
exports.readData = readData;
exports.filesOf = filesOf;
exports.view = view;
exports.fullScholar = fullScholar;

// ── GET /api/phd/scholars?centerId= — a centre's PhD scholars, newest first ──
exports.list = asyncHandler(async (req, res) => {
  const centerId = centreOfRequest(req);
  await assertCentre(req, centerId);
  const rows = await PhdScholar.find({ center: centerId })
    .select('name phone fatherName subject universityName session status changesRequested enrollmentNumber admissionFee phdWork payments.amount payments.status payments.purpose createdAt submittedAt')
    .sort({ createdAt: -1 })
    .lean();
  res.json(rows.map(row => {
    const { payments, ...rest } = row;   // the list needs the totals, not each payment
    return { ...rest, fees: phdFees(row), ...centreWork(row.phdWork, phdWorkStage(row.phdWork)) };
  }));
});

// ── GET /api/phd/admissions — the PhD team's list: the PhD admissions of every centre (drafts are not in it) ──
exports.listAll = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find({ status: { $ne: 'Draft' } })
    .select('name phone subject universityName session status changesRequested enrollmentNumber admissionFee phdWork payments.amount payments.status payments.purpose center timeline.startDate createdAt submittedAt statusHistory.status statusHistory.at')
    .populate('center', 'name city state')
    .sort({ submittedAt: -1, createdAt: -1 })
    .lean();
  res.json(rows.map(row => {
    const { payments, statusHistory, ...rest } = row;
    // when it last came to the coordinator, and whether that was after a correction
    const sent = (statusHistory || []).filter(h => h.status === 'Submitted');
    return { ...rest, fees: phdFees(row), workStage: phdWorkStage(row.phdWork), sentAt: sent.at(-1)?.at || row.submittedAt, sentAgain: sent.length > 1 };
  }));
});

// ── GET /api/phd/scholars/count?centerId= — how many (the number on the centre panel's PhD switch) ──
exports.count = asyncHandler(async (req, res) => {
  const centerId = centreOfRequest(req);
  await assertCentre(req, centerId);
  res.json({ count: await PhdScholar.countDocuments({ center: centerId }) });
});

// ── GET /api/phd/scholars/:id ──
exports.get = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  // a draft is the centre's own until it is submitted
  if (PHD_ROLES.includes(req.user.role) && scholar.status === 'Draft') throw fail(404, 'PhD scholar not found');
  res.json(forCentre(view(await fullScholar(req.params.id)), req.user));
});

// ── POST /api/phd/scholars — a new PhD admission: saved as a draft, or submitted at once ({ submit: true }) ──
exports.create = withUploads(async (req, res) => {
  const d = readData(req);
  const centerId = req.user.role === 'Center' ? req.user.centerId : d.centerId;
  await assertCentre(req, centerId);
  if (!(await Center.exists({ _id: centerId }))) throw fail(404, 'Centre not found');

  const scholar = new PhdScholar({ center: centerId, createdBy: req.user._id, status: 'Draft', name: str(d.name, 120) || undefined });
  if (!scholar.name) throw fail(400, 'Scholar name required');
  await fillFromForm(scholar, d, filesOf(req), req.user, !!d.submit);
  if (d.submit) markSubmitted(scholar, req.user);
  else pushHistory(scholar, req.user, 'Draft saved');
  await scholar.save();

  await audit(d.submit ? 'phd_scholar_submitted' : 'phd_scholar_created', 'PhdScholar', scholar._id, req.user, {},
    d.submit ? `PhD scholar ${scholar.name} submitted to the PhD Coordinator` : `PhD scholar ${scholar.name} saved as a draft`);
  if (d.submit) await tellSubmitted(scholar);
  res.status(201).json(forCentre(view(await fullScholar(scholar._id)), req.user));
});

// ── PUT /api/phd/scholars/:id — the centre changes the form while it is a draft or was sent back for correction ──
exports.update = withUploads(async (req, res) => {
  const scholar = await loadScholar(req);
  if (!CENTRE_EDITABLE.includes(scholar.status)) throw fail(400, 'This admission is with the PhD team now and cannot be changed');
  const d = readData(req);
  await fillFromForm(scholar, d, filesOf(req), req.user, !!d.submit);
  if (!scholar.name) throw fail(400, 'Scholar name required');
  if (d.submit) markSubmitted(scholar, req.user);
  await scholar.save();

  await audit(d.submit ? 'phd_scholar_submitted' : 'phd_scholar_updated', 'PhdScholar', scholar._id, req.user, {},
    d.submit ? `PhD scholar ${scholar.name} submitted to the PhD Coordinator` : `PhD scholar ${scholar.name} updated`);
  if (d.submit) await tellSubmitted(scholar);
  res.json(forCentre(view(await fullScholar(scholar._id)), req.user));
});

// ── POST /api/phd/scholars/:id/submit — send a saved draft (or a corrected form) to the PhD Coordinator ──
exports.submit = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (!CENTRE_EDITABLE.includes(scholar.status)) throw fail(400, 'This admission is already submitted');
  markSubmitted(scholar, req.user);
  scholar.lastUpdatedBy = req.user._id;
  scholar.lastUpdatedAt = new Date();
  await scholar.save();
  await audit('phd_scholar_submitted', 'PhdScholar', scholar._id, req.user, {}, `PhD scholar ${scholar.name} submitted to the PhD Coordinator`);
  await tellSubmitted(scholar);
  res.json(forCentre(view(await fullScholar(scholar._id)), req.user));
});

// ── DELETE /api/phd/scholars/:id { name } — only a draft. Admin deletes any admission, at any stage and for good (everything of it
// goes: forms, payments, timelines, requests, history); for one that is not a draft the student's name has to be sent with it ──
exports.remove = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status !== 'Draft' && req.user.role === 'Admin') {
    const same = v => String(v ?? '').trim().toLowerCase();
    if (same(scholar.name) && same(req.body?.name) !== same(scholar.name)) throw fail(400, 'Type the name of the student to delete this admission');
    await PhdScholar.deleteOne({ _id: scholar._id });
    const paid = (scholar.payments || []).filter(p => p.status === 'verified').reduce((n, p) => n + (p.amount || 0), 0);
    await audit('phd_scholar_deleted_by_admin', 'PhdScholar', scholar._id, req.user,
      { name: scholar.name, status: scholar.status, center: scholar.center, enrollmentNumber: scholar.enrollmentNumber || '', payments: (scholar.payments || []).length, verifiedAmount: paid },
      `PhD admission of "${scholar.name}" (${scholar.status}) deleted for good by Admin`);
    return res.status(204).end();
  }
  if (scholar.status !== 'Draft') throw fail(400, 'Only a draft can be deleted');
  await PhdScholar.deleteOne({ _id: scholar._id });
  await audit('phd_scholar_deleted', 'PhdScholar', scholar._id, req.user, { name: scholar.name }, `PhD draft "${scholar.name}" deleted`);
  res.status(204).end();
});

// a new payment comes to the PhD Coordinator, who sends it to the PhD Accountant (not while the form is with the centre)
async function tellCoordinatorOfPayment(scholar, payment) {
  if (phdPaymentPlace(payment, scholar) !== 'coordinator') return;
  const work = payment.purpose === 'work';
  await tellCoordinators(`A ${work ? 'Research Work' : 'PhD'} payment of ₹${payment.amount.toLocaleString('en-IN')} is entered for ${scholar.name} by the centre. Open ${work ? 'Research Work Payments' : 'Fees Submitted by Centre'} to send it for verification.`);
}

// ── POST /api/phd/scholars/:id/payments — a payment entered by the centre: the PhD Coordinator sends it to the PhD Accountant ──
exports.addPayment = withUploads(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status === 'Cancelled') throw fail(400, 'This admission is cancelled. No payment can be added.');
  const d = readData(req);
  // { purpose: 'work' }: a payment of the Research Work charge, kept apart from the admission fee
  const forWork = d.purpose === 'work';
  if (forWork && !scholar.phdWork?.selected) throw fail(400, 'Research Work is not applied for this scholar');
  const amount = await addPaymentTo(scholar, d, filesOf(req).get('paymentScreenshot'), req.user, forWork ? 'work' : 'admission');
  const payment = scholar.payments.at(-1);
  if (phdPastCoordinator(payment, scholar)) payment.withCoordinator = true;   // it did not go on with the admission: the coordinator sends it
  await scholar.save();
  await audit('phd_payment_added', 'PhdScholar', scholar._id, req.user, { amount, purpose: forWork ? 'work' : 'admission' }, `${forWork ? 'Research Work payment' : 'PhD payment'} ₹${amount} entered for ${scholar.name}`);
  await tellCoordinatorOfPayment(scholar, payment);
  res.status(201).json(forCentre(view(await fullScholar(scholar._id)), req.user));
});

// ── DELETE /api/phd/scholars/:id/payments/:payId — a payment entered by mistake, before the form goes to the team ──
exports.removePayment = asyncHandler(async (req, res) => {
  const scholar = await loadScholar(req);
  const payment = mongoose.isValidObjectId(req.params.payId) ? scholar.payments.id(req.params.payId) : null;
  if (!payment) throw fail(404, 'Payment not found');
  if (!CENTRE_EDITABLE.includes(scholar.status)) throw fail(400, 'This admission is with the PhD team now: its payments cannot be removed');
  if (payment.status !== 'pending') throw fail(400, 'A checked payment cannot be removed');
  if (payment.sentAt) throw fail(400, 'This payment is being checked: it cannot be removed');
  const amount = payment.amount;
  payment.deleteOne();
  await scholar.save();
  await audit('phd_payment_removed', 'PhdScholar', scholar._id, req.user, { amount }, `PhD payment ₹${amount} removed for ${scholar.name}`);
  res.json(forCentre(view(await fullScholar(scholar._id)), req.user));
});

// ── POST /api/phd/scholars/:id/phd-work/resend — the PhD Coordinator sent the Research Work request back: the centre
// corrects it ({ fee, orcidId, removeDocument }, file "workDocument") and sends it again. More money is added before
// this as a payment (POST …/payments { purpose: 'work' }). ──
exports.resendPhdWork = withUploads(async (req, res) => {
  const scholar = await loadScholar(req);
  if (scholar.status === 'Cancelled') throw fail(400, 'This admission is cancelled');
  if (phdWorkStage(scholar.phdWork) !== 'back') throw fail(400, 'This Research Work request is not sent back to you');
  const d = readData(req);
  const before = scholar.phdWork;
  const clean = cleanPhdWork({ ...d, selected: true }, { strict: true });
  const file = workDocumentOf(filesOf(req).get('workDocument'));
  if (file) scholar.phdWork.document = file;
  else if (d.removeDocument === true) scholar.phdWork.document = undefined;
  if (!hasWorkPayment(scholar)) throw fail(400, NO_WORK_PAYMENT);
  const changed = before.fee !== clean.fee ? ` (charge ₹${before.fee} to ₹${clean.fee})` : '';
  scholar.phdWork.fee = clean.fee;
  scholar.phdWork.orcidId = clean.orcidId;
  scholar.phdWork.status = 'Requested';
  scholar.phdWork.sentBackReason = '';
  scholar.lastUpdatedBy = req.user._id;
  scholar.lastUpdatedAt = new Date();
  pushHistory(scholar, req.user, `Research Work corrected and sent again to the PhD Coordinator${changed}`);
  await scholar.save();
  await audit('phd_work_resent', 'PhdScholar', scholar._id, req.user, { fee: clean.fee }, `Research Work of ${scholar.name} corrected and sent again`);
  await tellCoordinators(`Research Work of ${scholar.name} is corrected and sent again by the centre. Open Research Work to check it.`);
  res.json(forCentre(view(await fullScholar(scholar._id)), req.user));
});

// ── POST /api/phd/scholars/:id/phd-work — Research Work applied for after the admission (once per scholar) ──
// The charge and a payment of it are needed: { payment } with the file "paymentScreenshot" comes with the request and
// waits for the PhD team's check. Optional: the ORCID iD and one document (file "workDocument").
exports.applyPhdWork = withUploads(async (req, res) => {
  const scholar = await loadScholar(req);
  if (CENTRE_EDITABLE.includes(scholar.status)) throw fail(400, 'This admission is not submitted yet: add the Research Work in its form');
  if (scholar.status === 'Cancelled') throw fail(400, 'This admission is cancelled');
  if (scholar.phdWork?.selected) throw fail(400, 'Research Work is already applied for this scholar');
  const d = readData(req);
  const clean = cleanPhdWork({ ...d, selected: true }, { strict: true });
  const document = workDocumentOf(filesOf(req).get('workDocument')) || undefined;
  if (!d.payment) throw fail(400, NO_WORK_PAYMENT);
  const paid = await addPaymentTo(scholar, d.payment, filesOf(req).get('paymentScreenshot'), req.user, 'work');
  scholar.phdWork = { ...clean, document, appliedWith: 'later', appliedAt: new Date(), appliedBy: req.user._id, status: 'Requested' };
  scholar.lastUpdatedBy = req.user._id;
  scholar.lastUpdatedAt = new Date();
  pushHistory(scholar, req.user, `Research Work applied for (charge ₹${clean.fee}${paid ? `, payment of ₹${paid} entered` : ''})`);
  await scholar.save();
  await audit('phd_work_applied', 'PhdScholar', scholar._id, req.user, { fee: clean.fee, orcidId: clean.orcidId, document: !!document, payment: paid }, `Research Work applied for ${scholar.name}`);
  await tellCoordinators(`Research Work is applied for ${scholar.name} by the centre${clean.orcidId ? '' : ', without an ORCID iD'}. Open Research Work to ${clean.orcidId ? 'check it' : 'fill it and check the request'}.`);
  res.status(201).json(forCentre(view(await fullScholar(scholar._id)), req.user));
});
