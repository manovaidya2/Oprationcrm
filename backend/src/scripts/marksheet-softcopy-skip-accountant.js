// One-time, with a centre's marksheet soft copy request no longer going to the accountant (the counselor's approval does
// what the accountant did): the ones already waiting for the accountant go on as if the counselor had approved them now.
//  - 'Forwarded' (the counselor approved it, the accountant has not acted yet): approved — its payments verified, then
//    on to Inventory (in the New Inventory: check / scan; not held: Inventory asks the university), as the accountant's
//    approval did. Inventory hears.
//  - 'Payment_Submitted' that the counselor forwarded for verification: the payment verified, to Dispatch.
//  - 'Fee_Pending' (the accountant marked the fees not cleared): left with the accountant to finish, only listed.
// Hard copies and other documents are not touched. Running it again changes nothing more.
//
//   node src/scripts/marksheet-softcopy-skip-accountant.js           -> list only
//   node src/scripts/marksheet-softcopy-skip-accountant.js --apply   -> move them on
require('dotenv').config();
const mongoose = require('mongoose');
const StudentDoc = require('../models/StudentDocument');
require('../models/Student');
require('../models/Center');
require('../models/University');
const { audit } = require('../utils/helpers');
const { skipsAccountant, approveRequest, paymentVerified } = require('../controllers/document.controller');

const COUNSELOR_PAYMENT_FORWARD_NOTE = 'Counselor reviewed - forwarded to accountant for verification';
const day = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—');
const lastAt = (doc, status) => [...(doc.statusHistory || [])].reverse().find(h => h.status === status)?.at;

async function marksheetSoftCopySkipAccountant({ apply = false, log = console.log } = {}) {
  const SYSTEM = { role: 'System' };
  // (a payment the counselor has not forwarded is still with the counselor: their approval now verifies it — not listed)
  const forwardedToAccountant = doc => doc.status !== 'Payment_Submitted'
    || [...(doc.statusHistory || [])].reverse().find(h => h.status === 'Payment_Submitted')?.note === COUNSELOR_PAYMENT_FORWARD_NOTE;
  const docs = (await StudentDoc.find({ status: { $in: ['Forwarded', 'Fee_Pending', 'Payment_Submitted'] }, origin: { $nin: ['Inventory', 'Added', 'Counselor'] } })
    .populate('student', 'name enrollmentNumber').populate('center', 'name').sort('createdAt'))
    .filter(doc => skipsAccountant(doc) && forwardedToAccountant(doc));
  const out = { approved: 0, verified: 0, left: 0 };
  for (const doc of docs) {
    const who = `${doc.student?.name || '-'} (${doc.student?.enrollmentNumber || '-'}) | ${doc.center?.name || '-'} | ${doc.name}`;
    const forwardedPayment = doc.status === 'Payment_Submitted';
    if (doc.status === 'Forwarded') {
      if (apply) {
        const inStock = await approveRequest(doc, SYSTEM, 'Approved - marksheet soft copy, no accountant step (the counselor had approved it)');
        await audit('doc_approved_by_counselor', 'StudentDocument', doc._id, SYSTEM, { status: doc.status, inventoryItem: inStock?._id, script: true }, 'Marksheet soft copy moved on without the accountant');
      }
      out.approved += 1;
      log(`${who} | sent to the accountant ${day(lastAt(doc, 'Forwarded'))} | ${apply ? `approved -> ${doc.status.replace(/_/g, ' ')}` : 'to approve (on to Inventory)'}`);
    } else if (forwardedPayment) {
      if (apply) {
        await paymentVerified(doc, SYSTEM, 'Payment verified - marksheet soft copy, no accountant step (the counselor had checked it)');
        await doc.save();
        await audit('doc_payment_verified', 'StudentDocument', doc._id, SYSTEM, { approved: true, script: true }, 'Marksheet soft copy payment moved on without the accountant');
      }
      out.verified += 1;
      log(`${who} | payment with the accountant | ${apply ? 'verified -> to Dispatch' : 'payment to verify (to Dispatch)'}`);
    } else {
      out.left += 1;
      log(`${who} | the accountant marked the fees not cleared | left with the accountant`);
    }
  }
  log(`${docs.length} marksheet soft copy request(s) at the accountant's steps: ${out.approved} ${apply ? 'approved' : 'to approve'}, ${out.verified} payment(s) ${apply ? 'verified' : 'to verify'}, ${out.left} left as they are.`);
  if (!apply) log('Nothing was changed. Run with --apply to move them on.');
  return out;
}

module.exports = { marksheetSoftCopySkipAccountant };

if (require.main === module) {
  const connectDB = require('../config/db');
  connectDB()
    .then(() => marksheetSoftCopySkipAccountant({ apply: process.argv.includes('--apply') }))
    .catch(e => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
