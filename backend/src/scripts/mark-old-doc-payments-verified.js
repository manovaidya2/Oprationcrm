// One-time: older document payments the accountant already verified (or approved), but the system of that time only
// changed the document's status — the payment itself was never marked verified. They show as "not verified" (Bank
// Reconciliation → Old records, the Payment Desk's Day Book) although the accountant dealt with them.
// For each such payment: the first "Payment_Verified" (else "Fee_Approved") step in the document's history, made by the
// Accountant or Admin at or after the payment, marks it verified — by that person, at that time. Documents still waiting
// with the counselor / accountant / centre are not touched (they are verified in the usual way). A payment with no such
// step after it is only listed. Running it again changes nothing more.
//
//   node src/scripts/mark-old-doc-payments-verified.js           -> list only
//   node src/scripts/mark-old-doc-payments-verified.js --apply   -> mark them verified
require('dotenv').config();
const mongoose = require('mongoose');
const StudentDoc = require('../models/StudentDocument');
const User = require('../models/User');
require('../models/Student');
require('../models/Center');
const { audit } = require('../utils/helpers');

// still in someone's queue: left alone
const WAITING = ['Requested', 'Changes_Requested', 'Correction_Requested', 'Forwarded', 'Fee_Pending', 'Payment_Submitted', 'Correction_Forwarded', 'Center_Notified', 'Fee_Rejected'];
const ACTORS = ['Accountant', 'Admin'];
const SLACK_MS = 12 * 60 * 60 * 1000;   // a payment date typed as a day (no time) may read a little after the step
const when = d => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');

async function markOldDocPaymentsVerified({ apply = false, log = console.log } = {}) {
  const docs = await StudentDoc.find({ payments: { $elemMatch: { verified: { $ne: true } } }, status: { $nin: WAITING } })
    .populate('student', 'name enrollmentNumber').populate('center', 'name').sort('createdAt');
  const actorIds = new Map((await User.find({ role: { $in: ACTORS } }).select('name role').lean()).map(u => [String(u._id), u]));
  const out = { marked: 0, amount: 0, left: 0, documents: 0 };
  for (const doc of docs) {
    const steps = (doc.statusHistory || []).filter(h => ['Payment_Verified', 'Fee_Approved'].includes(h.status) && h.changedBy && actorIds.has(String(h.changedBy)));
    const todo = [];
    for (const p of doc.payments.filter(x => !x.verified)) {
      const paid = new Date(p.paidAt || 0).getTime();
      const after = s => new Date(s.at).getTime() >= paid - SLACK_MS;
      const step = steps.find(s => s.status === 'Payment_Verified' && after(s)) || steps.find(s => s.status === 'Fee_Approved' && after(s));
      const who = `${doc.student?.name || '-'} (${doc.student?.enrollmentNumber || '-'}) | ${doc.center?.name || '-'} | "${doc.name}" now ${doc.status} | ₹${p.amount} paid ${when(p.paidAt)} | UTR ${p.utrRef || '-'}`;
      if (!step) { out.left += 1; log(`  LEFT    ${who} — no accountant step after this payment`); continue; }
      const by = actorIds.get(String(step.changedBy));
      log(`  ${apply ? 'MARKED ' : 'TO MARK'} ${who} — ${step.status} by ${by.name} on ${when(step.at)}`);
      todo.push({ p, step });
    }
    if (!todo.length) continue;
    out.documents += 1;
    for (const { p, step } of todo) { out.marked += 1; out.amount += Number(p.amount) || 0; }
    if (apply) {
      // only the payment's own fields: the document's status, history and dates stay as they are
      const set = {}, arrayFilters = [];
      todo.forEach(({ p, step }, i) => {
        set[`payments.$[p${i}].verified`] = true;
        set[`payments.$[p${i}].verifiedBy`] = step.changedBy;
        set[`payments.$[p${i}].verifiedAt`] = step.at;
        arrayFilters.push({ [`p${i}._id`]: p._id });
      });
      await StudentDoc.collection.updateOne({ _id: doc._id }, { $set: set }, { arrayFilters });
      await audit('old_doc_payment_marked_verified', 'StudentDocument', doc._id, { role: 'System' },
        { payments: todo.map(({ p, step }) => ({ id: p._id, amount: p.amount, step: step.status, by: step.changedBy, at: step.at })), script: true },
        `Older payment${todo.length > 1 ? 's' : ''} of "${doc.name}" marked verified (the accountant had already ${todo[0].step.status === 'Fee_Approved' ? 'approved' : 'verified'} it)`);
    }
  }
  out.amount = Math.round(out.amount * 100) / 100;
  log(`\n${apply ? 'Marked' : 'Would mark'} ${out.marked} payment(s) (₹${out.amount}) on ${out.documents} document(s); left as they are: ${out.left}`);
  return out;
}
module.exports = { markOldDocPaymentsVerified };

if (require.main === module) {
  (async () => {
    const apply = process.argv.includes('--apply');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log(apply ? 'APPLY — marking older document payments verified\n' : 'LIST ONLY — nothing is changed (add --apply to mark them)\n');
    await markOldDocPaymentsVerified({ apply });
    await mongoose.disconnect();
  })().catch(e => { console.error(e); process.exit(1); });
}
