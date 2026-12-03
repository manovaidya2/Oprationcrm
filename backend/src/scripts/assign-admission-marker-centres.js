// One-time, with team groups: an Admission Marker now works only on the centres assigned to them
// (Center.admissionMarker). Before this, the one Admission Marker worked on every centre — so this gives every centre
// that has no Admission Marker yet to them, and their work does not stop. Admin can move centres afterwards
// (Centres → Counselors → Admission Marker). Centres that already have one are left as they are; running it again
// changes nothing.
//
//   node src/scripts/assign-admission-marker-centres.js                         -> list only
//   node src/scripts/assign-admission-marker-centres.js --apply                 -> when there is exactly one active Admission Marker
//   node src/scripts/assign-admission-marker-centres.js --marker=<email> --apply -> to that Admission Marker
require('dotenv').config();
const mongoose = require('mongoose');
const Center = require('../models/Center');
const User = require('../models/User');
const { audit } = require('../utils/helpers');

async function assignAdmissionMarkerCentres({ apply = false, markerEmail = '', log = console.log } = {}) {
  const markers = await User.find({ role: 'AdmissionMarker' }).select('name email isActive').sort('name').lean();
  for (const m of markers) {
    const count = await Center.countDocuments({ admissionMarker: m._id });
    log(`Admission Marker: ${m.name} <${m.email}>${m.isActive === false ? ' (inactive)' : ''} — ${count} centre(s) assigned`);
  }
  const free = await Center.find({ admissionMarker: null }).select('name city').sort('name').lean();
  log(`${free.length} centre(s) without an Admission Marker${free.length ? `: ${free.slice(0, 15).map(c => `${c.name}${c.city ? ` (${c.city})` : ''}`).join(', ')}${free.length > 15 ? ` … and ${free.length - 15} more` : ''}` : ''}`);
  if (!free.length) { log('Nothing to do.'); return { assigned: 0 }; }

  const active = markers.filter(m => m.isActive !== false);
  let target = null;
  if (markerEmail) {
    target = active.find(m => m.email === markerEmail.toLowerCase().trim());
    if (!target) { log(`No active Admission Marker with the email ${markerEmail}. Nothing was changed.`); return { assigned: 0 }; }
  } else if (active.length === 1) {
    target = active[0];
  } else {
    log(active.length
      ? `There are ${active.length} active Admission Markers — choose one with --marker=<email>. Nothing was changed.`
      : 'There is no active Admission Marker. Nothing was changed.');
    return { assigned: 0 };
  }

  if (!apply) {
    log(`Would give these ${free.length} centre(s) to ${target.name}. Nothing was changed. Run with --apply to do it.`);
    return { assigned: 0, wouldAssign: free.length, to: target.name };
  }
  const { modifiedCount } = await Center.updateMany({ _id: { $in: free.map(c => c._id) }, admissionMarker: null },
    { $set: { admissionMarker: target._id } }, { timestamps: false });
  log(`${modifiedCount} centre(s) given to ${target.name}.`);
  await audit('admission_marker_centres_assigned', 'User', target._id, { role: 'System' }, { centres: modifiedCount },
    `${modifiedCount} centre(s) without an Admission Marker given to ${target.name}`);
  return { assigned: modifiedCount, to: target.name };
}

module.exports = { assignAdmissionMarkerCentres };

if (require.main === module) {
  const connectDB = require('../config/db');
  const markerArg = process.argv.find(a => a.startsWith('--marker='));
  connectDB()
    .then(() => assignAdmissionMarkerCentres({ apply: process.argv.includes('--apply'), markerEmail: markerArg ? markerArg.slice('--marker='.length) : '' }))
    .catch(e => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
