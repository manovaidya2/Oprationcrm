// The university's side of a PhD admission. What the PhD Accountant approved comes to the university's own login
// (User.universityId): it sees the scholar's details, both forms and the documents, exports them, and gives the
// enrollment number, which makes the scholar Enrolled. Only the university gives or corrects that number.
// It sees nothing of the money, the centre or the PhD team's work.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const User = require('../models/User');
const { audit, notify, notifyRole } = require('../utils/helpers');
const { phdFormsState } = require('../utils/phdForms');
const { centreText } = require('../utils/phdCentreView');

const fail = (status, message) => Object.assign(new Error(message), { status });
const UNIVERSITY_STATUSES = ['Sent_To_University', 'Enrolled'];
const FIELDS = 'name fatherName motherName dob gender category aadharNumber phone email address city state pinCode photo studentSignature guardianSignature '
  + 'applicationForm entranceForm qualifications university universityName subject session registrationMode enrollmentNumber status documents accountantCheck.at enrollment';

function universityView(s) {
  const { accountantCheck, documents, enrollment, ...rest } = s;
  return {
    ...rest, enrollment: enrollment && { by: enrollment.by, at: enrollment.at, correctedAt: enrollment.correctedAt }, sentAt: accountantCheck?.at || null, forms: phdFormsState(s),
    documents: (documents || []).map(d => ({ _id: d._id, name: d.name, fileUrl: d.fileUrl, fileName: d.fileName, sizeKb: d.sizeKb })),
  };
}
const mine = req => {
  if (!req.user.universityId) throw fail(403, 'This login is not linked to a university');
  return { university: req.user.universityId, status: { $in: UNIVERSITY_STATUSES } };
};
const load = (req, id) => PhdScholar.findOne({ _id: id, ...mine(req) }).select(`${FIELDS} center`).populate('enrollment.by', 'name').lean();

// ── GET /api/phd/university — the PhD admissions sent to this university, the newest sent first ──
exports.list = asyncHandler(async (req, res) => {
  const rows = await PhdScholar.find(mine(req)).select(FIELDS).populate('enrollment.by', 'name').sort({ 'accountantCheck.at': -1, _id: -1 }).lean();
  res.json(rows.map(universityView));
});

// as typed -> as saved; the university's own number, in its own format
function readNumber(value) {
  const number = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!number) throw fail(400, 'Write the enrollment number');
  if (number.length < 3 || number.length > 40 || !/^[A-Za-z0-9][A-Za-z0-9 ./_-]*$/.test(number)) throw fail(400, 'An enrollment number has 3 to 40 letters, digits and / - . only');
  return number;
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── POST /api/phd/university/:id/enrollment { enrollmentNumber } — give the number (Enrolled), or correct it later ──
exports.enroll = asyncHandler(async (req, res) => {
  const scholar = mongoose.isValidObjectId(req.params.id) ? await load(req, req.params.id) : null;
  if (!scholar) throw fail(404, 'PhD admission not found');
  const number = readNumber(req.body?.enrollmentNumber);
  const before = scholar.enrollmentNumber || '';
  const first = scholar.status === 'Sent_To_University';
  if (!first && number === before) return res.json(universityView(scholar));
  const other = await PhdScholar.findOne({ _id: { $ne: scholar._id }, university: scholar.university, enrollmentNumber: new RegExp(`^${esc(number)}$`, 'i') }).select('name').lean();
  if (other) throw fail(400, `This enrollment number is already given to ${other.name}`);

  const now = new Date();
  const note = first ? `Enrolled. Enrollment number: ${number}` : `Enrollment number corrected: ${before} to ${number}`;
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, status: scholar.status, enrollmentNumber: first ? { $in: [null, '', before] } : before },
    { $set: { status: 'Enrolled', enrollmentNumber: number, 'enrollment.by': req.user._id, 'enrollment.at': first ? now : (scholar.enrollment?.at || now), ...(first ? {} : { 'enrollment.correctedAt': now }),
      'enrollment.seenBy': [] },   // every PhD Coordinator gets the popup (again, when the number is corrected)
      $push: { statusHistory: { status: 'Enrolled', note, changedBy: req.user._id, role: req.user.role, at: now } } },
  );
  if (!saved.modifiedCount) throw fail(409, 'This admission was changed just now. Refresh and try again.');
  await audit(first ? 'phd_enrolled' : 'phd_enrollment_corrected', 'PhdScholar', scholar._id, req.user, { from: before, to: number },
    first ? `PhD scholar ${scholar.name} enrolled by the university: ${number}` : `Enrollment number of PhD scholar ${scholar.name} corrected by the university: ${before} to ${number}`);

  const message = first ? `PhD scholar ${scholar.name} is enrolled. Enrollment number: ${number}` : `The enrollment number of PhD scholar ${scholar.name} is corrected: ${number} (it was ${before})`;
  const centre = await User.find({ role: 'Center', centerId: scholar.center, isActive: true }).select('_id').lean();
  if (centre.length) await notify(centre.map(u => u._id), { message: centreText(message), type: 'general', role: 'Center' });
  await notifyRole(['PhdCoordinator', 'PhdAccountant', 'PhdInventory'], { message: `${message}, given by the university.`, type: 'general' });
  res.json(universityView(await load(req, scholar._id)));
});
