// One-time: Duplicate Marksheet and the transcripts (Simple / WES Transcript) are Other documents now, not marksheets
// (see utils/docSection.js). This moves what is already saved on the Marksheet tab under those names to the Other tab:
//  - New Inventory entries — only the tab changes: where the document is (office / sent / received), its dates, scans
//    and history stay as they are
//  - requests (and student-page documents) saved with the Marksheet tab — only the tab changes: status, history,
//    payments and charge stay as they are
// Requests without a saved tab already go by their name. Nothing is deleted, and running it again changes nothing.
// Run it after move-old-inventory.js (or before — the order does not matter now that both use the same rule).
//
//   node src/scripts/move-docs-to-other-tab.js           -> list only
//   node src/scripts/move-docs-to-other-tab.js --apply   -> move them
require('dotenv').config();
const mongoose = require('mongoose');
const StudentDoc = require('../models/StudentDocument');
const InventoryDocument = require('../models/InventoryDocument');
const { audit } = require('../utils/helpers');
const { movedToOther } = require('../utils/docSection');

const whoOf = s => (s ? `${s.name || 'Student'}${s.enrollmentNumber ? ` (${s.enrollmentNumber})` : ''}` : 'Student');
const placeOf = e => (e.centreReceivedAt ? 'received by the centre' : e.sentToCentreAt ? 'sent to the centre' : e.correctionSentAt ? 'at the university for correction' : 'in the office');

async function moveDocsToOtherTab({ apply = false, log = console.log } = {}) {
  const totals = { entries: 0, requests: 0, leftAsIs: 0 };

  // New Inventory entries
  const entries = (await InventoryDocument.find({ section: 'Marksheet' }).populate('student', 'name enrollmentNumber').lean())
    .filter(e => movedToOther(e.name));
  for (const e of entries) {
    const studentId = e.student?._id || e.student;
    const clash = await InventoryDocument.exists({ student: studentId, section: 'Other', nameKey: e.nameKey });
    if (clash) {
      totals.leftAsIs += 1;
      log(`Left as it is (the student has "${e.name}" under Other too — check by hand): ${whoOf(e.student)}`);
      continue;
    }
    totals.entries += 1;
    log(`${apply ? 'Moved' : 'Would move'} New Inventory entry: ${whoOf(e.student)} | ${e.name} | ${placeOf(e)}`);
    if (apply) await InventoryDocument.updateOne({ _id: e._id }, { $set: { section: 'Other' } }, { timestamps: false });
  }

  // requests / documents saved with the Marksheet tab
  const docs = (await StudentDoc.find({ section: 'Marksheet' }).select('name status origin student').populate('student', 'name enrollmentNumber').lean())
    .filter(d => movedToOther(d.name));
  for (const d of docs) {
    totals.requests += 1;
    log(`${apply ? 'Moved' : 'Would move'} request: ${whoOf(d.student)} | ${d.name} | status ${d.status} (unchanged)`);
  }
  if (apply && docs.length) {
    await StudentDoc.updateMany({ _id: { $in: docs.map(d => d._id) } }, { $set: { section: 'Other' } }, { timestamps: false });
  }

  log(`${totals.entries} New Inventory entr${totals.entries === 1 ? 'y' : 'ies'} and ${totals.requests} request(s) ${apply ? 'moved' : 'to move'} to the Other tab`
    + `${totals.leftAsIs ? `; ${totals.leftAsIs} left as it is (also under Other)` : ''}. Statuses are not changed.`);
  if (apply) await audit('docs_moved_to_other_tab', 'InventoryDocument', null, { role: 'System' }, totals, 'Duplicate Marksheet / transcripts moved to the Other tab');
  else log('Nothing was changed. Run with --apply to move them.');
  return totals;
}

module.exports = { moveDocsToOtherTab };

if (require.main === module) {
  const connectDB = require('../config/db');
  connectDB()
    .then(() => moveDocsToOtherTab({ apply: process.argv.includes('--apply') }))
    .catch(e => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
