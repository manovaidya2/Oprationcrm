const mongoose = require('mongoose');

// A bank account / UPI that PhD payments are paid into. PhD keeps its own list (Admin → PhD Settings), apart from the
// regular payment accounts, so PhD money is counted and reconciled on its own — even when it is the same real account.
const phdBankSchema = new mongoose.Schema({
  label:         { type: String, required: true, trim: true },   // the name shown to centres, e.g. "PhD SBI Account"
  mode:          { type: String, enum: ['UPI', 'Bank Transfer'], required: true },
  // UPI
  upiId:         { type: String, trim: true },
  upiName:       { type: String, trim: true },
  // Bank
  bankName:      { type: String, trim: true },
  accountHolder: { type: String, trim: true },
  accountNumber: { type: String, trim: true },
  ifscCode:      { type: String, trim: true },
  branch:        { type: String, trim: true },
  isActive:      { type: Boolean, default: true },
  createdBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('PhdBank', phdBankSchema);
