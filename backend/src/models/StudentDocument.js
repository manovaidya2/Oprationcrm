const mongoose = require('mongoose');

const docPaymentSchema = new mongoose.Schema({
  amount:     { type: Number, required: true },
  mode:         { type: String, enum: ['UPI', 'Bank Transfer'], default: 'UPI' },
  // UPI fields
  upiId:        { type: String, trim: true },
  utrRef:       { type: String, trim: true },
  // Bank Transfer fields
  bankName:     { type: String, trim: true },
  accountHolder:{ type: String, trim: true },
  accountNumber:{ type: String, trim: true },
  ifscCode:     { type: String, trim: true },
  note:         { type: String, trim: true },
  paidAt:       { type: Date, default: Date.now },
  recordedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedAt: { type: Date },
  verified:     { type: Boolean, default: false },
  verifiedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verifiedAt: { type: Date },
  paidToAccount:      { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentAccount' },
  paidToAccountLabel: { type: String, trim: true },
  paymentScreenshot:  { type: String, trim: true },
  // one payment (one UTR) for several documents requested together, split by charge: the same group id on each part
  paymentGroup:       { type: String, trim: true },
  groupTotal:         { type: Number },
  groupCount:         { type: Number },
}, { _id: true, timestamps: true });

const historyEntrySchema = new mongoose.Schema({
  status:    { type: String, required: true },
  note:      { type: String },
  changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  at:        { type: Date, default: Date.now },
}, { _id: false });

const courierSchema = new mongoose.Schema({
  company:       { type: String, trim: true },
  trackingNo:    { type: String, trim: true },
  dispatchDate:  { type: Date },
  documentsDesc: { type: String, trim: true },
  sentBy:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  sentAt:        { type: Date, default: Date.now },
}, { _id: false });

const coordinatorFollowupSchema = new mongoose.Schema({
  contactWith:         { type: String, enum: ['Center', 'Dispatch'], default: 'Center' },
  note:                { type: String, trim: true },
  outcome:             { type: String, trim: true },
  expectedPaymentDate: { type: Date },
  contactedAt:         { type: Date, default: Date.now },
  contactedBy:         { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { _id: true });

const studentDocSchema = new mongoose.Schema({
  student:    { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  center:     { type: mongoose.Schema.Types.ObjectId, ref: 'Center',  required: true },
  counselor:  { type: mongoose.Schema.Types.ObjectId, ref: 'Counselor' },   // empty while the centre is held by Admin
  university: { type: mongoose.Schema.Types.ObjectId, ref: 'University' }, // isolated per university

  // Document info
  name:      { type: String, required: true, trim: true },  // e.g. "Migration Certificate Sem1"
  type:      { type: String, trim: true },                  // Identity, Academic, Other
  note:      { type: String, trim: true },
  // 'Counselor': a counselor's marksheet request straight to the Inventory team (no centre, accountant or payment);
  // it lives on the Inventory's Marksheet Requests page and ends in the New Inventory (In_Inventory)
  origin:    { type: String, enum: ['Request', 'Inventory', 'Added', 'Counselor'], default: 'Request' },
  // origin 'Added' only: which student-page tab it belongs to, and whether the centre may see it
  category:        { type: String, enum: ['Other', 'Marksheet'], default: 'Other' },
  visibleToCenter: { type: Boolean, default: false },
  sharedAt:        { type: Date },
  sharedBy:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  requestType: { type: String, enum: ['Soft Copy', 'Hard Copy'], default: 'Soft Copy' },
  // origin 'Request' only: the centre Documents tab it was raised from (Marksheet / Other Documents).
  // Requests made before these tabs existed have none and are placed by their name.
  section:     { type: String, enum: ['Marksheet', 'Other'] },
  // Other Documents request the counselor marked urgent (and who / when); unmarking sets it back to normal
  urgent:         { type: Boolean, default: false },
  urgentMarkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  urgentMarkedAt: { type: Date },
  // Other Documents request answered from the New Inventory when the accountant approved it (not asked of the university)
  inventoryItem:      { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryDocument' },
  inventoryMatchedAt: { type: Date },
  // answered from a New Inventory document still waiting for its correction check: Dispatch checks it first
  inventoryCheckPending: { type: Boolean, default: false },
  // Dispatch marked the document received from the university (the date it arrived, who marked it) and
  // the New Inventory entry it went into. The university portal lists it as Sent from then on.
  receivedFromUniversityAt: { type: Date },
  receivedFromUniversityBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  receivedIntoInventory:    { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryDocument' },
  // Dispatch checks a document from the university for corrections: checked (then a soft copy goes to the scan,
  // a hard copy to dispatch), or sent back to the university for correction — open until the corrected copy is checked
  correctionCheckedAt: { type: Date },
  correctionCheckedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  correctionOpen:      { type: Boolean, default: false },
  correctionCount:     { type: Number, default: 0 },
  correctionSentAt:    { type: Date },
  correctionSentBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  correctionNote:      { type: String, trim: true },
  // a request made by the Inventory team to get a New Inventory document corrected (it was not asked for by anyone):
  // the held copy went back to the university; the corrected copy comes back into the New Inventory
  inventoryCorrection: { type: Boolean },
  // The centre needs a correction in the couriered document ("Need correction"): counselor -> accountant -> university,
  // then the usual way (Inventory receives and checks the corrected copy, Dispatch couriers it). Open until the centre
  // has the corrected copy (Delivered again).
  centreCorrectionOpen:  { type: Boolean, default: false },
  centreCorrectionNote:  { type: String, trim: true },
  centreCorrectionAt:    { type: Date },
  centreCorrectionBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  centreCorrectionFrom:  { type: String },   // 'Dispatched' | 'Delivered': where it was when the centre asked
  centreCorrectionCount: { type: Number, default: 0 },
  // status 'Closed': the stage it was closed at (Reopen puts it back there), when, by whom and why
  closedFromStatus: { type: String },
  closedAt:         { type: Date },
  closedBy:         { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  closedReason:     { type: String, trim: true },
  // status 'Deleted': Dispatch deleted it from its page (kept with its history and payments, shown under Deleted)
  deletedFromStatus: { type: String },
  deletedAt:         { type: Date },
  deletedBy:         { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

  // Uploaded file
  fileUrl:   { type: String },
  sizeKb:    { type: Number, default: 0 },

  // Scanned copy from dispatch
  scannedUrl:  { type: String },
  scannedName: { type: String, trim: true },
  // the counselor sent the scanned copy to the centre's coordinator (outside the CRM); the centre sees this, not the file
  scanSentAt:  { type: Date },
  scanSentBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

  // Charge for this document
  chargeFee: { type: Number, default: 0 },
  totalPaid: { type: Number, default: 0 },  // auto

  // Payment history for this doc
  payments: [docPaymentSchema],

  // Document flow status
  status: {
    type: String,
    enum: [
      'Requested',          // center raised request
      'Changes_Requested',  // sent back to center for correction
      'Forwarded',          // counselor forwarded to accountant
      'Fee_Pending',        // accountant checking fees
      'Fee_Rejected',       // accountant rejected
      'Fee_Approved',       // accountant approved → sent to university
      'With_Inventory',     // a marksheet not in the New Inventory: the Inventory team asks the university for it
      'Sent_To_University', // university notified
      'Dispatch_Received',  // dispatch got courier from university
      'Scanned',            // dispatch uploaded scan
      'Accountant_Received', // (older scans only) dispatch sent the scan to the accountant first — scans now go straight to the counselor
      'Counselor_Received', // accountant forwarded scan to counselor
      'Center_Notified',    // counselor forwarded to center, waiting payment
      'Payment_Submitted',  // center paid, accountant to verify
      'Payment_Verified',   // accountant verified payment
      'University_Dispatched', // university sent via courier to dispatch
      'Dispatched',         // dispatch sent courier to center
      'Delivered',          // center confirmed receipt
      'Closed',             // Dispatch closed an old request that was not moving (kept with its history and payments; can be reopened)
      'In_Inventory',       // a counselor's direct marksheet request: received and correction checked — kept in the New Inventory
      'Deleted',            // Dispatch deleted it: not couriered any more; kept with its history and payments under Dispatch's Deleted tab
      'Correction_Requested', // the centre got it (couriered) and needs a correction: with the counselor (Docs for Correction)
      'Correction_Forwarded', // the counselor sent the correction to the accountant, who sends it to the university
    ],
    default: 'Requested',
  },

  // Courier details from university (permanent — never overwritten)
  courierInfo: courierSchema,
  // Courier details when dispatching to center
  centerCourierInfo: courierSchema,

  // Full status history
  statusHistory: [historyEntrySchema],
  coordinatorFollowups: [coordinatorFollowupSchema],
  lastCoordinatorFollowupAt: { type: Date },
  nextCoordinatorFollowupDate: { type: Date },

  uploadedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedAt: { type: Date },
  verifiedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

// Auto-compute totalPaid
studentDocSchema.pre('save', function (next) {
  this.totalPaid = this.payments.reduce((s, p) => s + (p.amount || 0), 0);
  next();
});

studentDocSchema.index({ student: 1 });
studentDocSchema.index({ center: 1, createdAt: -1 });
studentDocSchema.index({ status: 1, createdAt: -1 });
// "is this UTR already used?" — the same UTR in any letter case
studentDocSchema.index({ 'payments.utrRef': 1 }, { collation: { locale: 'en', strength: 2 } });

module.exports = mongoose.model('StudentDocument', studentDocSchema);
