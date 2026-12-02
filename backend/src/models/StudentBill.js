const mongoose = require('mongoose');

// A bill of what a student still owes (course fee + document charges), made by the counselor from the
// Admission Timeline. It is a snapshot: the amounts as they were when it was made. Only payments that are
// verified (or needed no verification) count as paid — payments still waiting for verification are left out,
// unless the counselor ticked one to count it as paid on this bill (marked verified: false here).
// A bill can be attached to a payment query for the centre's Viewer Counselor.
const paymentLineSchema = new mongoose.Schema({
  amount:     { type: Number, default: 0 },
  mode:       { type: String, trim: true },
  utrRef:     { type: String, trim: true },
  paidAt:     { type: Date },
  verifiedAt: { type: Date },
  verified:   { type: Boolean, default: true },   // false: still waiting for verification, counted as paid on this bill
}, { _id: false });

const documentLineSchema = new mongoose.Schema({
  name:        { type: String, trim: true },
  requestType: { type: String, trim: true },
  chargeFee:   { type: Number, default: 0 },
  paid:        { type: Number, default: 0 },
  due:         { type: Number, default: 0 },
  unverifiedIncluded: { type: Number, default: 0 },   // part of paid still waiting for verification
}, { _id: false });

const studentBillSchema = new mongoose.Schema({
  billNo:  { type: String, required: true, unique: true },   // BL-2026-0001
  year:    { type: Number, required: true },
  seq:     { type: Number, required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  center:  { type: mongoose.Schema.Types.ObjectId, ref: 'Center' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  note:    { type: String, trim: true, maxlength: 500 },

  // who it is for, as it was when the bill was made
  studentInfo: {
    name: String, enrollmentNumber: String, courseName: String, courseYear: String, phone: String,
    fatherName: String, universityName: String, counselorName: String,
  },
  centerInfo: { name: String, organisationName: String, city: String, state: String },

  course: {
    totalFee: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    netFee:   { type: Number, default: 0 },
    paid:     { type: Number, default: 0 },
    due:      { type: Number, default: 0 },
    payments: [paymentLineSchema],
  },
  documents: [documentLineSchema],
  docTotal: { type: Number, default: 0 },
  docPaid:  { type: Number, default: 0 },
  docDue:   { type: Number, default: 0 },
  grandTotal: { type: Number, default: 0 },
  grandPaid:  { type: Number, default: 0 },
  grandDue:   { type: Number, default: 0 },
  // payments still waiting for verification that the counselor counted as paid on this bill
  unverifiedIncluded: { type: Number, default: 0 },

  query: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentQuery' },   // the payment query it was sent with
}, { timestamps: true });

studentBillSchema.index({ student: 1, createdAt: -1 });
studentBillSchema.index({ year: 1, seq: -1 });

module.exports = mongoose.model('StudentBill', studentBillSchema);
