const mongoose = require('mongoose');

// A counselor asks the Viewer Counselor(s) of a student's centre to get the course fee from the centre
// (raised from the counselor's Marksheet Requests page). It stays Open, with updates from either side,
// until it is closed with a confirmation (and a note).
const updateSchema = new mongoose.Schema({
  by:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  at:   { type: Date, default: Date.now },
  text: { type: String, trim: true, maxlength: 1000 },
  bill: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentBill' },   // a bill attached with this update
  centreBill: { type: mongoose.Schema.Types.ObjectId, ref: 'CentreBill' },
  requery: { type: Boolean },   // the counselor asked again (a re-query)
  eta: { type: Boolean },       // the Viewer Counselor set / changed the expected settle date
}, { _id: true });

// kind 'student': about one student (from the Admission Timeline / Request Marksheets) — one open query per student.
// kind 'centre': about many students of a centre, with a centre bill (from Centre Billing) — one open query per centre.
// A newer bill is attached to the open query instead of raising another.
const paymentQuerySchema = new mongoose.Schema({
  kind:     { type: String, enum: ['student', 'centre'], default: 'student' },
  student:  { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: function () { return this.kind !== 'centre'; } },
  center:   { type: mongoose.Schema.Types.ObjectId, ref: 'Center', required: true },
  raisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  message:  { type: String, trim: true, maxlength: 1000 },
  // the course fee when it was raised
  feeAtRaise: {
    netFee:     { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    dueAmount:  { type: Number, default: 0 },
  },
  // the bill sent with it (made from the Admission Timeline); a newer bill attached later replaces it here
  bill:      { type: mongoose.Schema.Types.ObjectId, ref: 'StudentBill' },
  centreBill: { type: mongoose.Schema.Types.ObjectId, ref: 'CentreBill' },   // kind 'centre': the centre bill sent with it (the newest attached)
  status:   { type: String, enum: ['Open', 'Closed'], default: 'Open' },
  // re-query: the counselor asked again — the query moves to the Viewer Counselor's Re-query tab (the most
  // important) until it is closed; a closed one asked again is opened again
  requeryCount: { type: Number, default: 0 },
  requeriedAt:  { type: Date },
  requeriedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  requeryNote:  { type: String, trim: true, maxlength: 500 },
  // the Viewer Counselor's estimate: by when they will get it settled (optional; the counselor sees it)
  etaAt:    { type: Date },
  etaNote:  { type: String, trim: true, maxlength: 300 },
  etaBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  etaSetAt: { type: Date },
  updates:   [updateSchema],
  closedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  closedAt:  { type: Date },
  closeNote: { type: String, trim: true, maxlength: 1000 },
}, { timestamps: true });

paymentQuerySchema.index({ center: 1, status: 1, createdAt: -1 });
paymentQuerySchema.index({ student: 1, status: 1 });
paymentQuerySchema.index({ center: 1, kind: 1, status: 1 });

module.exports = mongoose.model('PaymentQuery', paymentQuerySchema);
