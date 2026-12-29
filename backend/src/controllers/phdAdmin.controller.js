// Admin's PhD pages (read only): the PhD dashboard and every PhD payment. PhD is counted here on its own —
// nothing of the regular admissions is in these numbers, and nothing here is in the regular dashboard.
// A centre's draft is not counted (it is the centre's own until submitted); only its number is shown.
const asyncHandler = require('express-async-handler');
const PhdScholar = require('../models/PhdScholar');
const PhdBank = require('../models/PhdBank');
const { phdFees, phdWorkStage } = require('../utils/phdWork');
const { phdPaymentPlace } = require('../utils/phdPayments');

const NO_BANK = 'none';   // payments that name no PhD bank (should not happen: a PhD bank is required)

// ── GET /api/phd/dashboard ──
exports.dashboard = asyncHandler(async (_req, res) => {
  const [scholars, drafts, banks] = await Promise.all([
    PhdScholar.find({ status: { $ne: 'Draft' } })
      .select('name subject status center submittedAt createdAt admissionFee phdWork.selected phdWork.fee payments.amount payments.status payments.purpose payments.paidToAccount payments.paidToAccountLabel reportRequests.payments')
      .populate('center', 'name city')
      .sort({ submittedAt: -1, createdAt: -1 })
      .lean(),
    PhdScholar.countDocuments({ status: 'Draft' }),
    PhdBank.find().select('label mode isActive').sort('label').lean(),
  ]);

  const byStatus = {};
  const money = { total: 0, verified: 0, pending: 0, due: 0 };
  const bankRows = new Map(banks.map(b => [String(b._id), { _id: b._id, label: b.label, mode: b.mode, isActive: b.isActive, verified: 0, pending: 0, count: 0 }]));
  const centreRows = new Map();
  let withPhdWork = 0;

  for (const s of scholars) {
    byStatus[s.status] = (byStatus[s.status] || 0) + 1;
    const fees = phdFees(s);
    const cancelled = s.status === 'Cancelled';
    // money that came in is counted whatever happened to the admission; fee and balance only for admissions still on
    money.verified += fees.verified;
    money.pending += fees.pending;
    if (!cancelled) { money.total += fees.total; money.due += fees.due; if (s.phdWork?.selected) withPhdWork += 1; }

    const centreId = String(s.center?._id || NO_BANK);
    if (!centreRows.has(centreId)) centreRows.set(centreId, { _id: s.center?._id || null, name: s.center?.name || 'Centre not found', city: s.center?.city || '', admissions: 0, total: 0, verified: 0, pending: 0, due: 0 });
    const c = centreRows.get(centreId);
    c.admissions += 1; c.verified += fees.verified; c.pending += fees.pending;
    if (!cancelled) { c.total += fees.total; c.due += fees.due; }

    // the banks have all the money: also of Shodhganga and the periodic report (utils/phdReports.js)
    for (const p of [...(s.payments || []), ...(s.reportRequests || []).flatMap(r => r.payments || [])]) {
      if (p.status === 'rejected') continue;
      const bankId = String(p.paidToAccount || NO_BANK);
      if (!bankRows.has(bankId)) bankRows.set(bankId, { _id: p.paidToAccount || null, label: p.paidToAccountLabel || 'No bank named', mode: '', isActive: false, verified: 0, pending: 0, count: 0 });
      const b = bankRows.get(bankId);
      b.count += 1;
      if (p.status === 'verified') b.verified += Number(p.amount) || 0; else b.pending += Number(p.amount) || 0;
    }
  }

  res.json({
    admissions: { total: scholars.length, drafts, withPhdWork, byStatus },
    money,
    banks: [...bankRows.values()],
    centres: [...centreRows.values()].sort((a, b) => b.admissions - a.admissions || a.name.localeCompare(b.name)),
    recent: scholars.slice(0, 8).map(s => ({ _id: s._id, name: s.name, subject: s.subject, status: s.status, submittedAt: s.submittedAt, center: s.center, fees: phdFees(s) })),
  });
});

// ── GET /api/phd/payments — every PhD payment, newest first (Admin, the PhD Coordinator) ──
// The PhD Accountant gets the ones that were sent to him. place: whose turn a payment is (utils/phdPayments.js).
// purpose 'report' (utils/phdReports.js): only for Admin; the other two have them on their page of those requests.
exports.payments = asyncHandler(async (req, res) => {
  const his = req.user.role === 'PhdAccountant';
  const scholars = await PhdScholar.find({ status: { $ne: 'Draft' }, $or: [{ 'payments.0': { $exists: true } }, { 'reportRequests.0': { $exists: true } }] })
    .select('name phone status center payments reportRequests phdWork.selected phdWork.status phdWork.orcidId phdWork.tf.sentAt')
    .populate('center', 'name city')
    .populate('payments.recordedBy', 'name role')
    .populate('payments.verifiedBy', 'name role')
    .populate('reportRequests.payments.recordedBy reportRequests.payments.verifiedBy', 'name role')
    .lean();
  const rows = [];
  for (const s of scholars) {
    const reports = req.user.role === 'Admin' ? (s.reportRequests || []).flatMap(r => r.payments || []) : [];
    for (const p of [...(s.payments || []), ...reports]) {
      const place = p.purpose === 'report' ? 'accountant' : phdPaymentPlace(p, s);
      if (his && p.status === 'pending' && place !== 'accountant') continue;
      rows.push({
        _id: p._id, purpose: ['work', 'report'].includes(p.purpose) ? p.purpose : 'admission', amount: p.amount, mode: p.mode, utrRef: p.utrRef, note: p.note, paidAt: p.paidAt, createdAt: p.createdAt,
        paidToAccount: p.paidToAccount || null, paidToAccountLabel: p.paidToAccountLabel || '', paymentScreenshot: p.paymentScreenshot || '',
        bankName: p.bankName || '', accountHolder: p.accountHolder || '', accountNumber: p.accountNumber || '', ifscCode: p.ifscCode || '',
        verifiedAt: p.verifiedAt || null, verifiedBy: p.verifiedBy ? { name: p.verifiedBy.name } : null,
        status: p.status, place, sentAt: p.sentAt || null, statusNote: p.statusNote || '', recordedBy: p.recordedBy ? { name: p.recordedBy.name, role: p.recordedBy.role } : null,
        scholar: { _id: s._id, name: s.name, phone: s.phone, status: s.status, workStage: phdWorkStage(s.phdWork) },
        center: s.center ? { _id: s.center._id, name: s.center.name, city: s.center.city } : null,
      });
    }
  }
  rows.sort((a, b) => new Date(b.paidAt || b.createdAt) - new Date(a.paidAt || a.createdAt));
  res.json(rows);
});
