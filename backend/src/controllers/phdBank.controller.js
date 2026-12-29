// PhD banks (Admin → PhD Settings): the accounts PhD payments are paid into. Their own list, apart from the regular
// payment accounts, so the PhD money is counted and reconciled separately.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdBank = require('../models/PhdBank');
const PhdScholar = require('../models/PhdScholar');
const { audit } = require('../utils/helpers');

const fail = (status, message) => Object.assign(new Error(message), { status });
const str = (v, max = 120) => String(v ?? '').trim().slice(0, max);
const TEXT = ['label', 'upiId', 'upiName', 'bankName', 'accountHolder', 'accountNumber', 'ifscCode', 'branch'];

// what Admin typed -> the bank as it is stored (only the fields of its mode are kept)
function cleanBank(body, before = {}) {
  const bank = {};
  for (const key of TEXT) bank[key] = key in body ? str(body[key]) : (before[key] || '');
  bank.mode = 'mode' in body ? body.mode : before.mode;
  if (!bank.label) throw fail(400, 'Bank name (label) required');
  if (!['UPI', 'Bank Transfer'].includes(bank.mode)) throw fail(400, 'Select UPI or Bank Transfer');
  if (bank.mode === 'UPI') {
    if (!bank.upiId) throw fail(400, 'UPI ID required');
    Object.assign(bank, { bankName: '', accountHolder: '', accountNumber: '', ifscCode: '', branch: '' });
  } else {
    if (!bank.bankName) throw fail(400, 'Bank name required');
    if (!bank.accountNumber) throw fail(400, 'Account number required');
    Object.assign(bank, { upiId: '', upiName: '' });
  }
  bank.ifscCode = bank.ifscCode.toUpperCase();
  return bank;
}
async function load(id) {
  const bank = mongoose.isValidObjectId(id) ? await PhdBank.findById(id) : null;
  if (!bank) throw fail(404, 'PhD bank not found');
  return bank;
}

// GET /api/phd/banks — the active ones (what a centre, or the PhD Coordinator, chooses from when a PhD payment is entered)
exports.list = asyncHandler(async (_req, res) => {
  res.json(await PhdBank.find({ isActive: true }).sort('label').lean());
});

// GET /api/phd/banks/all — Admin: with the switched-off ones, and how many payments each has
exports.listAll = asyncHandler(async (_req, res) => {
  const [banks, used] = await Promise.all([
    PhdBank.find().sort('label').lean(),
    // every payment paid into it: also the ones of Shodhganga and the periodic report
    PhdScholar.aggregate([
      { $project: { paid: { $concatArrays: [{ $ifNull: ['$payments', []] }, { $reduce: { input: { $ifNull: ['$reportRequests', []] }, initialValue: [], in: { $concatArrays: ['$$value', { $ifNull: ['$$this.payments', []] }] } } }] } } },
      { $unwind: '$paid' }, { $match: { 'paid.paidToAccount': { $ne: null } } }, { $group: { _id: '$paid.paidToAccount', count: { $sum: 1 } } },
    ]),
  ]);
  const counts = new Map(used.map(u => [String(u._id), u.count]));
  res.json(banks.map(b => ({ ...b, paymentCount: counts.get(String(b._id)) || 0 })));
});

// POST /api/phd/banks
exports.create = asyncHandler(async (req, res) => {
  const bank = await PhdBank.create({ ...cleanBank(req.body || {}), createdBy: req.user._id });
  await audit('phd_bank_added', 'PhdBank', bank._id, req.user, {}, `PhD bank "${bank.label}" added`);
  res.status(201).json(bank);
});

// PUT /api/phd/banks/:id — change its details, or switch it on / off ({ isActive })
exports.update = asyncHandler(async (req, res) => {
  const bank = await load(req.params.id);
  const body = req.body || {};
  const onlySwitch = Object.keys(body).every(k => k === 'isActive');
  if (!onlySwitch) Object.assign(bank, cleanBank(body, bank.toObject()));
  if ('isActive' in body) bank.isActive = body.isActive === true || body.isActive === 'true';
  await bank.save();
  await audit('phd_bank_updated', 'PhdBank', bank._id, req.user, {}, `PhD bank "${bank.label}" ${onlySwitch ? (bank.isActive ? 'switched on' : 'switched off') : 'updated'}`);
  res.json(bank);
});

// DELETE /api/phd/banks/:id — only a bank no payment was paid into (one with payments is switched off instead)
exports.remove = asyncHandler(async (req, res) => {
  const bank = await load(req.params.id);
  if (await PhdScholar.exists({ $or: [{ 'payments.paidToAccount': bank._id }, { 'reportRequests.payments.paidToAccount': bank._id }] })) {
    throw fail(400, 'Payments were paid into this bank, so it cannot be deleted. Switch it off instead.');
  }
  await PhdBank.deleteOne({ _id: bank._id });
  await audit('phd_bank_deleted', 'PhdBank', bank._id, req.user, { label: bank.label }, `PhD bank "${bank.label}" deleted`);
  res.status(204).end();
});
