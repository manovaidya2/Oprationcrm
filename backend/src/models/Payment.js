const mongoose = require('mongoose');

// Individual transaction entry
const transactionSchema = new mongoose.Schema({
  amount:      { type: Number, required: true, min: 0 },
  mode:        { type: String, enum: ['UPI', 'Bank Transfer', 'Adjusted from advance'], default: 'UPI' },
  // UPI fields
  upiId:       { type: String, trim: true },
  utrRef:      { type: String, trim: true },   // UTR for both UPI and Bank Transfer
  // Bank Transfer fields
  bankName:    { type: String, trim: true },
  accountHolder:{ type: String, trim: true },
  accountNumber:{ type: String, trim: true },  
  ifscCode:    { type: String, trim: true },
  paymentScreenshot: { type: String, trim: true }, // file URL
  note:        { type: String, trim: true },
  paidAt:      { type: Date, default: Date.now },
  recordedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedAt: { type: Date },
  type:        { type: String, enum: ['Fee', 'Document'], default: 'Fee' },
  // If type=Document, link to which document
  documentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentDocument' },
  installmentRef: { type: mongoose.Schema.Types.ObjectId },
  // Verification flow for Fee payments added by Center
  verificationStatus: {
    type: String,
    enum: ['not_required', 'pending_counselor', 'pending_accountant', 'verified', 'rejected', 'adjusted'],
    default: 'not_required',
  },
  verificationNote: { type: String, trim: true },
  // 'adjusted' = the student was rejected by the university; this payment was settled inside a centre settlement instead of being verified
  adjustedIn:         { type: mongoose.Schema.Types.ObjectId, ref: 'CenterSettlement' },
  statusBeforeAdjust: { type: String },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verifiedAt: { type: Date },
  // Which counselor forwarded (or rejected) this payment at the counselor step — a centre can have several
  counselorReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  counselorReviewedAt: { type: Date },
  // Which company account was payment made to
  paidToAccount:     { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentAccount' },
  paidToAccountLabel:{ type: String, trim: true }, // denormalized label for quick display
  source:            { type: String, enum: ['Manual', 'Center Monthly Settlement', 'Center Bulk Receipt', 'Centre Advance'], default: 'Manual' },
  // Legacy: 'Center Bulk Receipt' / feeReceipt were written by a removed bulk-settlement screen. Kept so old rows still load and save.
  feeReceipt:        { type: mongoose.Schema.Types.ObjectId },
  centerSettlement:  { type: mongoose.Schema.Types.ObjectId, ref: 'CenterSettlement' },
  settlementMonth:   { type: String, trim: true },
}, { timestamps: true });

const installmentSchema = new mongoose.Schema({
  installmentNumber: { type: Number, required: true, min: 1 },
  paymentDate:       { type: Date },
  amount:            { type: Number, default: 0, min: 0 },
  reasonOrRequirement: { type: String, trim: true },
  paidAmount:        { type: Number, default: 0 },
  status:            { type: String, enum: ['Pending', 'Partially_Paid', 'Paid', 'Overdue'], default: 'Pending' },
  paidAt:            { type: Date },
}, { timestamps: true });

const paymentSchema = new mongoose.Schema({
  student:  { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, unique: true },
  center:   { type: mongoose.Schema.Types.ObjectId, ref: 'Center',  required: true },

  // Fee structure
  totalFee:   { type: Number, default: 0 },
  discount:   { type: Number, default: 0 },
  netFee:     { type: Number, default: 0 },  // auto = totalFee - discount
  paidAmount: { type: Number, default: 0 },  // auto = sum of verified/not-required Fee transactions
  dueAmount:  { type: Number, default: 0 },  // auto = netFee - paidAmount

  // All transactions (fee + document)
  transactions: [transactionSchema],

  // Planned fee installments for payment follow-up.
  installments: [installmentSchema],

  // Coordinator timeline for remaining balance on old or already-submitted students.
  dueTimeline: [installmentSchema],
  dueTimelineBasePaidAmount: { type: Number, default: 0 },

  notes: { type: String, trim: true },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedAt: { type: Date },
}, { timestamps: true });

// Recompute running totals on every save
paymentSchema.pre('save', function (next) {
  this.netFee     = Math.max(0, (this.totalFee || 0) - (this.discount || 0));
  this.paidAmount = this.transactions
    .filter(t => t.type === 'Fee' && ['verified', 'not_required'].includes(t.verificationStatus || 'not_required'))
    .reduce((s, t) => s + (t.amount || 0), 0);
  this.dueAmount  = Math.max(0, this.netFee - this.paidAmount);
  let remainingPaid = this.paidAmount || 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const ordered = [...(this.installments || [])].sort((a, b) => {
    const byDate = new Date(a.paymentDate || 0) - new Date(b.paymentDate || 0);
    return byDate || (a.installmentNumber || 0) - (b.installmentNumber || 0);
  });
  ordered.forEach(inst => {
    const amount = Number(inst.amount || 0);
    const applied = amount > 0 ? Math.min(amount, remainingPaid) : 0;
    inst.paidAmount = applied;
    if (amount > 0) remainingPaid = Math.max(0, remainingPaid - applied);
    const dueDate = inst.paymentDate ? new Date(inst.paymentDate) : null;
    if (dueDate) dueDate.setHours(0, 0, 0, 0);
    if (amount > 0 && applied >= amount) {
      inst.status = 'Paid';
      if (!inst.paidAt) inst.paidAt = new Date();
    } else if (amount > 0 && applied > 0) {
      inst.status = 'Partially_Paid';
      inst.paidAt = undefined;
    } else if (dueDate && dueDate < today) {
      inst.status = 'Overdue';
      inst.paidAt = undefined;
    } else {
      inst.status = 'Pending';
      inst.paidAt = undefined;
    }
  });

  let remainingTimelinePaid = Math.max(0, (this.paidAmount || 0) - (this.dueTimelineBasePaidAmount || 0));
  const timelineRows = [...(this.dueTimeline || [])].sort((a, b) => {
    const byDate = new Date(a.paymentDate || 0) - new Date(b.paymentDate || 0);
    return byDate || (a.installmentNumber || 0) - (b.installmentNumber || 0);
  });
  timelineRows.forEach(inst => {
    const amount = Number(inst.amount || 0);
    const applied = amount > 0 ? Math.min(amount, remainingTimelinePaid) : 0;
    inst.paidAmount = applied;
    if (amount > 0) remainingTimelinePaid = Math.max(0, remainingTimelinePaid - applied);
    const dueDate = inst.paymentDate ? new Date(inst.paymentDate) : null;
    if (dueDate) dueDate.setHours(0, 0, 0, 0);
    if (amount > 0 && applied >= amount) {
      inst.status = 'Paid';
      if (!inst.paidAt) inst.paidAt = new Date();
    } else if (amount > 0 && applied > 0) {
      inst.status = 'Partially_Paid';
      inst.paidAt = undefined;
    } else if (dueDate && dueDate < today) {
      inst.status = 'Overdue';
      inst.paidAt = undefined;
    } else {
      inst.status = 'Pending';
      inst.paidAt = undefined;
    }
  });
  next();
});

paymentSchema.index({ center: 1 });
// the accountant's and counselor's queues: payments still waiting
paymentSchema.index({ 'transactions.verificationStatus': 1 });
// "is this UTR already used?" — the same UTR in any letter case
paymentSchema.index({ 'transactions.utrRef': 1 }, { collation: { locale: 'en', strength: 2 } });

// A fully paid admission does not stay cancelled for late payment: it comes back by itself, e.g. when the accountant
// verifies the payment that completes the fee (utils/restorePaidAdmission.js). A failure here never fails the save.
paymentSchema.post('save', async function (doc) {
  if (doc.$locals?.skipAutoRestore || !(doc.netFee > 0) || doc.paidAmount < doc.netFee) return;
  try {
    await require('../utils/restorePaidAdmission').restoreFullyPaidAdmission(doc.student?._id || doc.student);
  } catch (e) { console.error('Restore of a fully paid admission failed:', e.message); }
});

module.exports = mongoose.model('Payment', paymentSchema);
