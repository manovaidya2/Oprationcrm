const mongoose = require('mongoose');

// A bill to a centre for many of its students at once (course fee + document charges still due), made by the
// counselor from Centre Billing. It is a snapshot: the amounts as they were when it was made. Only payments that are
// verified (or needed no verification) count as paid, unless the counselor ticked one still waiting for verification
// to count it as paid on this bill. The printed bill is plain: what is paid (each payment, when) and what is due —
// nothing about verification (that stays in the CRM).
// A bill can be sent to the centre's Viewer Counselor with a payment query (one open query per centre; a newer
// bill is attached to the same query).
const studentLineSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  name: String, enrollmentNumber: String, courseName: String, courseYear: String,
  feeSet:  { type: Boolean, default: true },   // false: the course fee is not set yet
  netFee:  { type: Number, default: 0 },
  feePaid: { type: Number, default: 0 },
  feeDue:  { type: Number, default: 0 },
  docTotal: { type: Number, default: 0 },
  docPaid:  { type: Number, default: 0 },
  docDue:   { type: Number, default: 0 },
  grandTotal: { type: Number, default: 0 },
  grandPaid:  { type: Number, default: 0 },
  grandDue:   { type: Number, default: 0 },
  unverifiedIncluded: { type: Number, default: 0 },   // waiting for verification, counted as paid on this bill
  pending:            { type: Number, default: 0 },   // waiting for verification, not counted
}, { _id: false });

// a payment counted as paid on the bill (printed on it: who, what for, when, how much). verified: false — still
// waiting for verification, counted because the counselor ticked it (kept for the record, not printed)
const paidLineSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  studentName: String,
  forWhat: String,          // 'Course fee' or the document's name
  amount:  { type: Number, default: 0 },
  mode:    String,
  utrRef:  String,
  paidAt:  Date,
  verified: { type: Boolean, default: true },
}, { _id: false });

// a payment still waiting for verification when the bill was made (kept for the record, not printed)
const waitingLineSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  studentName: String,
  forWhat: String,          // 'Course fee' or the document's name
  amount:  { type: Number, default: 0 },
  mode:    String,
  utrRef:  String,
  paidAt:  Date,
  counted: { type: Boolean, default: false },   // true: counted as paid on this bill
}, { _id: false });

const centreBillSchema = new mongoose.Schema({
  billNo: { type: String, required: true, unique: true },   // CB-2026-0001
  year:   { type: Number, required: true },
  seq:    { type: Number, required: true },
  center: { type: mongoose.Schema.Types.ObjectId, ref: 'Center', required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  note:   { type: String, trim: true, maxlength: 500 },
  period: { type: String, trim: true, maxlength: 200 },   // the filter on Centre Billing when it was made, e.g. "Added in CRM: 2026-11"
  centerInfo: { name: String, organisationName: String, city: String, state: String },

  students: [studentLineSchema],
  payments: [paidLineSchema],
  waiting:  [waitingLineSchema],
  studentCount: { type: Number, default: 0 },
  netFee:  { type: Number, default: 0 },
  feePaid: { type: Number, default: 0 },
  feeDue:  { type: Number, default: 0 },
  docTotal: { type: Number, default: 0 },
  docPaid:  { type: Number, default: 0 },
  docDue:   { type: Number, default: 0 },
  grandTotal: { type: Number, default: 0 },
  grandPaid:  { type: Number, default: 0 },
  grandDue:   { type: Number, default: 0 },
  unverifiedIncluded: { type: Number, default: 0 },
  pending:            { type: Number, default: 0 },

  query: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentQuery' },   // the payment query it was sent with
}, { timestamps: true });

centreBillSchema.index({ center: 1, createdAt: -1 });
centreBillSchema.index({ year: 1, seq: -1 });

module.exports = mongoose.model('CentreBill', centreBillSchema);
