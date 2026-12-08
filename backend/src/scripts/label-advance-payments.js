// Fees already adjusted from a centre advance were saved as "Bank Transfer" with UTR "ADVANCE". This relabels them as
// "Adjusted from advance" (no UTR / account, and without the automatic "Paid from centre advance" note; a typed note
// stays). Amounts, balances and statuses are not touched.
//   node src/scripts/label-advance-payments.js           -> only lists what would change
//   node src/scripts/label-advance-payments.js --apply   -> changes them (take a backup first on live data)
require('dotenv').config();
const mongoose = require('mongoose');

const MODE = 'Adjusted from advance';
const txFilter = { source: 'Centre Advance', mode: { $ne: MODE } };

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
  const db = mongoose.connection.db;
  const payments = db.collection('payments'), settlements = db.collection('centersettlements');
  const rows = await payments.aggregate([
    { $unwind: '$transactions' }, { $match: { 'transactions.source': 'Centre Advance', 'transactions.mode': { $ne: MODE } } },
    { $lookup: { from: 'students', localField: 'student', foreignField: '_id', as: 's' } },
    { $project: { name: { $first: '$s.name' }, amount: '$transactions.amount', mode: '$transactions.mode', ref: '$transactions.utrRef', paidAt: '$transactions.paidAt' } },
  ]).toArray();
  const settled = await settlements.countDocuments({ fundedFromAdvance: true, mode: { $ne: MODE } });
  rows.forEach(r => console.log(`  ${r.name || '(deleted student)'}  ₹${r.amount}  ${r.paidAt?.toISOString().slice(0, 10) || ''}  now: ${r.mode} / ${r.ref || '-'}`));
  console.log(`Fee payments to relabel: ${rows.length}   Settlements to relabel: ${settled}`);

  if (!process.argv.includes('--apply')) console.log('Nothing was changed. Run again with --apply to relabel them.');
  else {
    const a = await payments.updateMany({ transactions: { $elemMatch: txFilter } },
      { $set: { 'transactions.$[t].mode': MODE, 'transactions.$[t].utrRef': '', 'transactions.$[t].paidToAccountLabel': '' } },
      { arrayFilters: [{ 't.source': 'Centre Advance', 't.mode': { $ne: MODE } }] });
    const b = await settlements.updateMany({ fundedFromAdvance: true, mode: { $ne: MODE } }, { $set: { mode: MODE, utrRef: '', paidToAccountLabel: '' } });
    // drop the automatic note, keeping whatever was typed after it
    for (const p of await payments.find({ 'transactions.note': /^Paid from centre advance/ }).toArray()) {
      for (const t of p.transactions) {
        if (t.source !== 'Centre Advance' || !/^Paid from centre advance/.test(t.note || '')) continue;
        await payments.updateOne({ _id: p._id, 'transactions._id': t._id }, { $set: { 'transactions.$.note': t.note.replace(/^Paid from centre advance( - )?/, '') } });
      }
    }
    console.log(`Changed ${a.modifiedCount} fee record(s) and ${b.modifiedCount} settlement(s).`);
  }
  await mongoose.disconnect();
})().catch(e => { console.error(e.message); process.exit(1); });
