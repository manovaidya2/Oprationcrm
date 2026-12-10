const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema({
  // Core info — locked after enrollment number assigned
  name:         { type: String, required: true, trim: true },
  fatherName:   { type: String, trim: true, uppercase: true },
  motherName:   { type: String, trim: true, uppercase: true },
  dob:          { type: Date },
  gender:       { type: String, enum: ['Male', 'Female', 'Other', ''], trim: true },
  phone:        { type: String, trim: true },
  email:        { type: String, trim: true, lowercase: true },
  address:      { type: String, trim: true, uppercase: true },
  aadharNumber: { type: String, trim: true, uppercase: true },

  // Enrollment
  enrollmentNumber: { type: String, trim: true },
  enrollmentNumberChecked: { type: Boolean, default: false },
  enrollmentNumberCheckedAt: { type: Date },
  enrollmentNumberCheckedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  coreLocked:       { type: Boolean, default: false }, // locked after enrollment

  // Academic
  courseName:   { type: String, trim: true, uppercase: true },
  courseYear:   { type: String, trim: true, uppercase: true },
  universityName: { type: String, trim: true },  // denormalized display name
  // 10th details
  tenth_percent:{ type: String, trim: true, uppercase: true },
  tenth_year:   { type: String, trim: true, uppercase: true },
  tenth_board:  { type: String, trim: true, uppercase: true },
  // 12th details
  twelfth_percent:{ type: String, trim: true, uppercase: true },
  twelfth_year:   { type: String, trim: true, uppercase: true },
  twelfth_board:  { type: String, trim: true, uppercase: true },
  // Age
  age:          { type: String, trim: true },

  // Relationships
  center:     { type: mongoose.Schema.Types.ObjectId, ref: 'Center', required: true },
  // Empty only while the centre is held by Admin (its counselor was deleted)
  counselor:  { type: mongoose.Schema.Types.ObjectId, ref: 'Counselor' },
  // University this student is applying to — set at submit time
  university: { type: mongoose.Schema.Types.ObjectId, ref: 'University' },

  // Application status in the admission flow
  applicationStatus: {
    type: String,
    enum: [
      'Draft',              // center filling details
      'Submitted',          // center submitted to counselor
      'Changes_Requested',  // counselor asked center to update
      'Counselor_Approved', // counselor forwarded to accountant
      'Rejected',           // rejected at any stage
      'Accountant_Pending', // accountant reviewing fees
      'Accountant_Approved',// accountant approved → sent to university
      'Sent_To_University', // forwarded to university
      'University_Rejected',// university rejected → back to accountant
      'Accountant_Rejected',// accountant rejected (fee issue) → back to counselor
      'Enrolled',           // university assigned enrollment number
      'Cancelled',          // cancelled by Admin, or automatically when the fee was not paid in time
    ],
    default: 'Draft',
  },

  // Auto-cancel: course fee not fully paid in time (utils/admissionTimeline.js).
  // A counselor can restore it with the late payment; it then gets a short grace period to complete the fee.
  autoCancelled:      { type: Boolean, default: false },
  cancelledAt:        { type: Date },
  statusBeforeCancel: { type: String },
  reasonBeforeCancel: { type: String, trim: true },
  restoredAt:         { type: Date },
  // Cancel list: an old unpaid admission past day 50 (not cancelled automatically) that a counselor marked to be
  // cancelled, with why. Admin cancels it from the list (it then works like an auto-cancel: restorable when paid).
  cancelListedAt:   { type: Date },
  cancelListedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  cancelListReason: { type: String, trim: true },
  restoredBy:         { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  restoreCount:       { type: Number, default: 0 },
  // Confirmed (by counselor / accountant / admin) that the admission was also cancelled at the university.
  // Permanent: such an admission can no longer be restored.
  universityCancelled:   { type: Boolean, default: false },
  universityCancelledAt: { type: Date },
  universityCancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  universityCancelNote:  { type: String, trim: true },
  // the date it reached the Accountants' "Cancel These Admissions" tab when they were told, so they are told once
  uniCancelNotifiedFor:  { type: Date },
  // Inventory Pending List: the marksheets this student will not have (name keys, e.g. Year Four of a 3-year course)
  inventoryNotNeeded: { type: [String], default: undefined },

  // Notes for rejection / changes
  rejectionReason:    { type: String, trim: true },
  changesRequested:   { type: String, trim: true },
  rejectedVia:        { type: String, enum: ['university', 'accountant', ''], default: '' }, // tracks rejection source for history

  // Amount settlement after rejection or cancellation
  settlementRequested:              { type: Boolean, default: false },  // center requested → counselor notified
  settlementRequestedAt:            { type: Date },
  settlementForwardedToAccountant:  { type: Boolean, default: false },  // counselor forwarded → accountant notified
  settlementForwardedAt:            { type: Date },
  settlementForwardedBy:            { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  amountSettled:                    { type: Boolean, default: false },
  amountSettledAt:                  { type: Date },
  amountSettledBy:                  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

  // Documents attached at submission time (Aadhaar, 10th marksheet etc.)
  submissionDocs: [{
    name:    { type: String, trim: true },  // e.g. "Aadhaar Card"
    fileUrl: { type: String },
    sizeKb:  { type: Number, default: 0 },
    _id:     false,
  }],

  // Who created / last updated
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedAt: { type: Date },

  // Full status history — every action appended here
  statusHistory: [{
    status:    { type: String, required: true },
    note:      { type: String, default: '' },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    role:      { type: String, default: '' },
    at:        { type: Date, default: Date.now },
    _id:       false,
  }],
}, { timestamps: true });

// the lists: a centre's / counselor's students newest first, the queues by status
studentSchema.index({ center: 1, createdAt: -1 });
studentSchema.index({ counselor: 1, createdAt: -1 });
studentSchema.index({ applicationStatus: 1, createdAt: -1 });
studentSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Student', studentSchema);
