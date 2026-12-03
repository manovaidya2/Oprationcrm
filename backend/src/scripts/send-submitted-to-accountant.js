// One-time, with admissions now going straight to the accountant (no counselor review): the admissions still waiting
// for the counselor's review ('Submitted') are the accountant's now — their Admissions tab already lists them. This
// sends each one's first fee payment along: the payments made before it was submitted, still marked for the counselor,
// go to the accountant (pending_accountant), as a new submission does. It is written in the student's history and the
// accountants are told once. A payment added after the submission stays with the counselor (the usual way).
// Statuses are not changed. Running it again changes nothing.
//
//   node src/scripts/send-submitted-to-accountant.js           -> list only
//   node src/scripts/send-submitted-to-accountant.js --apply   -> send them
require('dotenv').config();
const mongoose = require('mongoose');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
require('../models/Center');
const { audit, notifyRole } = require('../utils/helpers');

const day = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—');
const money = n => `₹${Number(n || 0).toLocaleString('en-IN')}`;

async function sendSubmittedToAccountant({ apply = false, log = console.log } = {}) {
  const students = await Student.find({ applicationStatus: 'Submitted' }).select('name center statusHistory').populate('center', 'name').sort('createdAt').lean();
  const SYSTEM = { role: 'System' };
  let moved = 0;
  const names = [];
  for (const s of students) {
    const submittedAt = [...(s.statusHistory || [])].reverse().find(h => h.status === 'Submitted')?.at || null;
    const payment = await Payment.findOne({ student: s._id });
    const first = (payment?.transactions || []).filter(tx => (tx.type || 'Fee') === 'Fee' && !tx.documentRef && tx.verificationStatus === 'pending_counselor'
      && (!submittedAt || new Date(tx.createdAt || tx.paidAt || 0) <= new Date(submittedAt)));
    log(`${s.name} | ${s.center?.name || '-'} | submitted ${day(submittedAt)} | ${first.length
      ? `${first.length} first payment${first.length > 1 ? 's' : ''} (${money(first.reduce((a, t) => a + Number(t.amount || 0), 0))}) ${apply ? 'sent' : 'to send'} to the accountant`
      : 'no first payment waiting with the counselor'}`);
    if (!apply || !first.length) continue;
    first.forEach(tx => { tx.verificationStatus = 'pending_accountant'; });
    await payment.save();
    moved += first.length;
    names.push(s.name);
    const note = `${first.length} fee payment${first.length > 1 ? 's' : ''} sent to the accountant with the admission (admissions now go straight to the accountant)`;
    await Student.updateOne({ _id: s._id }, { $push: { statusHistory: { status: 'Fee_Payment_Forwarded', note, role: 'System', at: new Date() } } }, { timestamps: false });
    await audit('fee_payment_forwarded_with_admission', 'Payment', payment._id, SYSTEM, { count: first.length }, note);
  }
  log(`${students.length} admission(s) waiting for the counselor's review are with the accountant now (their Admissions tab)`
    + `${apply ? `; ${moved} first payment(s) sent along` : ''}.`);
  // the accountants are told about the ones sent now (a second run sends nothing, so tells nothing)
  if (apply && names.length) {
    const list = names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
    await notifyRole('Accountant', {
      message: `${names.length} admission${names.length === 1 ? '' : 's'} that waited for the counselor's review ${names.length === 1 ? 'is' : 'are'} now with you, with ${names.length === 1 ? 'its' : 'their'} first payment: ${list}. See Fee Verification → Admissions.`,
      type: 'student_submitted', role: 'Accountant',
    });
  }
  if (!apply) log('Nothing was changed. Run with --apply to send them.');
  return { admissions: students.length, moved };
}

module.exports = { sendSubmittedToAccountant };

if (require.main === module) {
  const connectDB = require('../config/db');
  connectDB()
    .then(() => sendSubmittedToAccountant({ apply: process.argv.includes('--apply') }))
    .catch(e => { console.error(e); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}
