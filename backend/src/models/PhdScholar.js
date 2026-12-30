const mongoose = require('mongoose');

// A PhD admission. PhD is its own flow with its own team (PhD Coordinator, PhD Accountant, PhD inventory), so it has its
// own collection: nothing here is read by the regular admission pages, counts or reports.

// One payment the centre entered, for the admission fee or for the Research Work charge (purpose)
const phdPaymentSchema = new mongoose.Schema({
  amount:        { type: Number, required: true, min: 1 },
  mode:          { type: String, enum: ['UPI', 'Bank Transfer'], default: 'UPI' },
  utrRef:        { type: String, trim: true },
  bankName:      { type: String, trim: true },
  accountHolder: { type: String, trim: true },
  accountNumber: { type: String, trim: true },
  ifscCode:      { type: String, trim: true },
  paidToAccount:      { type: mongoose.Schema.Types.ObjectId, ref: 'PhdBank' },   // a PhD bank (Admin → PhD Settings), not a regular payment account
  paidToAccountLabel: { type: String, trim: true },
  paymentScreenshot:  { type: String, trim: true },   // file URL
  note:          { type: String, trim: true },
  paidAt:        { type: Date, default: Date.now },
  recordedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // what it pays: the admission fee, or the Research Work charge (kept apart: it is never counted in the admission fee)
  purpose:       { type: String, enum: ['admission', 'work', 'report'], default: 'admission' },   // report: only in reportRequests
  // the PhD Coordinator sends it to the PhD Accountant (utils/phdPayments.js)
  withCoordinator: { type: Boolean },   // entered after the admission / its request was sent on: waits for the coordinator
  sentAt:        { type: Date },
  sentBy:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  // checked by the PhD Accountant
  status:        { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
  statusNote:    { type: String, trim: true },
  verifiedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verifiedAt:    { type: Date },
}, { timestamps: true });

// One line of the student's inventory (demands, deliverables), ticked by PhD Inventory
const phdItemSchema = new mongoose.Schema({
  key:     { type: String },   // one of the fixed items (utils/phdItems.js), saved when it is first ticked; empty = added for this student only
  name:    { type: String, required: true, trim: true },
  done:    { type: Boolean, default: false },   // demands: received from the student; deliverables: sent to the student
  doneAt:  { type: Date },
  doneBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  addedAt: { type: Date, default: Date.now },
});

// One demand of the student as the TF Panel gets it made (utils/phdTfRequest.js). The tick itself stands on the demand
const outside = { sentAt: { type: Date }, sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, sentByName: { type: String }, dueAt: { type: Date }, receivedAt: { type: Date }, receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, receivedByName: { type: String } };
const phdTfWorkSchema = new mongoose.Schema({
  item: { type: String, required: true },   // the demand: its key, or the _id of a line added for this student only
  name: { type: String },
  // with the Research Work Coordinator
  rwc: {
    sentAt: { type: Date }, sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, sentByName: { type: String },
    note: { type: String },          // what the TF Panel wrote with it
    acceptedAt: { type: Date }, acceptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },   // OK pressed on the popup: the countdown runs from here (utils/phdTfRequest.js phdRwcDue)
    startedAt: { type: Date }, startedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, startedByName: { type: String },
    // every step after it was sent, each time it happens, in this order: OK on the popup (seen), started, sent to the TF Panel on
    // WhatsApp, being changed, sent for the final approval, sent back. The fields around it have only the last of them
    marks: [{
      state: { type: String, enum: ['seen', 'started', 'whatsapp', 'changes', 'approval', 'back'] },
      at: { type: Date }, markedAt: { type: Date },   // markedAt: whatsapp and changes happen outside; at is when, as it was typed, markedAt when it was marked here
      note: { type: String }, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, byName: { type: String }, _id: false,
    }],
    doneAt: { type: Date }, doneBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, doneByName: { type: String },   // sent to the TF Panel for the final approval
    back: { at: { type: Date }, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, byName: { type: String }, note: { type: String } },   // the last time the TF Panel sent it back
    confirmedAt: { type: Date }, confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, confirmedByName: { type: String },   // approved by the TF Panel
  },
  publisher: outside,   // Publisher 1: the research papers and the seminar certificate
  // the final PDF and / or a link, from the TF Panel; filled: it ticked the demand, also without either
  file: { fileUrl: { type: String }, fileName: { type: String }, sizeKb: { type: Number }, uploadedAt: { type: Date } },
  link: { type: String },
  filledAt: { type: Date }, filledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, filledByName: { type: String },
  printer: outside,     // Publisher 2: the hard copies
}, { _id: false });

// Shodhganga and / or the periodic report, asked for by the PhD Coordinator (utils/phdReports.js)
const phdReportRequestSchema = new mongoose.Schema({
  items:    [{ item: { type: String, enum: ['progress_report', 'shodhganga'], required: true }, charge: { type: Number, required: true, min: 1 }, _id: false }],
  askedAt:  { type: Date }, askedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, askedByName: { type: String },
  payments: [phdPaymentSchema],   // of these charges only
  // approved by the PhD Accountant; seen: the TF Panel opened the student after it
  sentToTfAt: { type: Date }, sentToTfBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, sentToTfByName: { type: String },
  seenByTfAt: { type: Date },
});

// One deliverable the PhD Coordinator asked the PhD Accountant for (utils/phdItemRequests.js)
const phdItemRequestSchema = new mongoose.Schema({
  item: { type: String, required: true },   // its key, or the _id of a line added for this student only
  requestedAt: { type: Date }, requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, requestedByName: { type: String },
  verifiedAt:  { type: Date }, verifiedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, verifiedByName:  { type: String },
  seenAt: { type: Date },      // the PhD Coordinator opened the page after it was verified
  // the PhD Coordinator sent it to the centre on WhatsApp, and the request is completed. sentAt: when, as it was typed; sentMarkedAt: when it was marked here
  sentAt: { type: Date }, sentMarkedAt: { type: Date }, sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, sentByName: { type: String },
}, { _id: false });

const courseMarksFields = {
  name: String, childOf: String, enrollmentNumber: String, faculty: String, subject: String,
  start: String, end: String, issued: String, result: String,
  scores: { type: [{
    _id: false, code: String, title: String, credits: Number,
    external: Number, internal: Number, grade: String,
  }], default: undefined },
  savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
};

// one document's verification (utils/phdChecks.js): sent by PhD Inventory, verified by the PhD Accountant
const checkFields = {
  requestedAt: Date, requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, requestedByName: String,
  verifiedAt: Date, verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, verifiedByName: String,
  verifiedHash: String,   // of everything printed on the letter when it was verified
};

const phdScholarSchema = new mongoose.Schema({
  // Personal
  name:         { type: String, required: true, trim: true },
  fatherName:   { type: String, trim: true },
  motherName:   { type: String, trim: true },
  dob:          { type: Date },
  gender:       { type: String, enum: ['Male', 'Female', 'Other', ''], default: '' },
  category:     { type: String, trim: true },
  aadharNumber: { type: String, trim: true },
  // Contact
  phone:   { type: String, trim: true },
  email:   { type: String, trim: true, lowercase: true },
  address: { type: String, trim: true },
  city:    { type: String, trim: true },
  state:   { type: String, trim: true },
  pinCode: { type: String, trim: true },

  // The centre's two forms (utils/phdForms.js). What both ask for is in the fields above, once; the photo and the
  // signatures are file URLs, used on both.
  photo:             { type: String, trim: true },
  studentSignature:  { type: String, trim: true },
  guardianSignature: { type: String, trim: true },
  applicationForm: {
    courseCode: String, level: String,
    fatherOccupation: String, fatherEmail: String, fatherPhone: String,
    motherOccupation: String, motherEmail: String, motherPhone: String,
    religion: String, domicile: String, domicileState: String, nationality: String,
    exams: [{ exam: String, board: String, subject: String, obtained: String, full: String, remarks: String, _id: false }],
  },
  entranceForm: {
    faculty: String, age: Number, socialStatus: String, country: String, passportNo: String,
    voterId: String, drivingLicence: String, pan: String, maritalStatus: String,
    mobile2: String, emailOfficial: String, permanentSame: Boolean, permanentAddress: String,
    academics: [{ level: String, degree: String, discipline: String, mode: { type: String }, university: String, passed: String, percent: String, division: String, _id: false }],   // passed: YYYY-MM
    experience: [{ organization: String, designation: String, from: String, to: String, nature: String, _id: false }],   // from / to: YYYY-MM; no "to" = still there
    employment: { employer: String, designation: String, nature: String, since: String, totalYears: String },
    publications: String, majorArea: String,
    agreed: Boolean, place: String, date: Date,
  },

  // Qualifications in short, one row per exam: made from the two forms on every save
  qualifications: [{
    exam:    { type: String, trim: true },
    course:  { type: String, trim: true },   // the degree, e.g. MBA
    board:   { type: String, trim: true },   // board / university
    year:    { type: String, trim: true },
    percent: { type: String, trim: true },
    _id: false,
  }],

  // PhD
  university:     { type: mongoose.Schema.Types.ObjectId, ref: 'University' },
  universityName: { type: String, trim: true },
  subject:        { type: String, trim: true },
  session:        { type: String, trim: true },
  studyMode:      { type: String, enum: ['Full-time', 'Part-time', ''], default: '' },
  // filled later by the PhD team
  researchTopic:    { type: String, trim: true },   // the topic of research, written by PhD Inventory when the scholar is not with the TF Panel: printed on the Synopsis Letter
  // filled by the TF Panel with the Research Work: seen in the student's details and on the lines Guide and Topics of the demands;
  // the letters take them after the TF Panel confirmed them (utils/phdTopics.js)
  topics: {
    thesis:   { type: String, trim: true },   // the ONE topic of the synopsis and the thesis
    synopsis: { type: String, trim: true },   // kept the same as thesis (once it was filled apart)
    rp1:      { type: String, trim: true },   // research paper 1
    rp2:      { type: String, trim: true },
  },
  guideName:        { type: String, trim: true },
  topicsSaved:      { at: { type: Date }, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, byName: { type: String }, confirmedAt: { type: Date } },
  enrollmentNumber: { type: String, trim: true },   // given by the university (phdUniversity.controller.js)
  enrollment: {
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date },
    correctedAt: { type: Date },
    seenBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],   // the PhD Coordinators who pressed OK on its popup
  },
  registrationMode: { type: String, enum: ['Full-Time', 'Part-Time'] },

  center: { type: mongoose.Schema.Types.ObjectId, ref: 'Center', required: true },

  status: {
    type: String,
    enum: [
      'Draft',               // the centre is filling it
      'Submitted',           // with the PhD Coordinator
      'Changes_Requested',   // sent back to the centre for correction
      'With_Accountant',     // the coordinator approved; the PhD Accountant is checking
      'On_Hold',             // held by the PhD Accountant
      'Sent_To_University',  // approved, waiting for the enrollment number
      'Enrolled',
      'Cancelled',
    ],
    default: 'Draft',
  },
  changesRequested: { type: String, trim: true },   // what the centre has to correct
  submittedAt:      { type: Date },                 // the first time it was submitted

  // Fees: the admission fee, and one fee for the whole Research Work (if the centre asked for it)
  admissionFee: { type: Number, default: 0, min: 0 },
  phdWork: {
    selected:    { type: Boolean, default: false },
    // from the time the centre ticked works in a list; not asked for or shown any more (see utils/phdWork.js)
    items:       { type: [String], default: undefined },
    otherName:   { type: String, trim: true },
    fee:         { type: Number, default: 0, min: 0 },
    orcidId:     { type: String, trim: true, default: '' },   // 0000-0002-1825-0097; the centre may leave it empty, the PhD Coordinator fills it before sending the request on
    // optional: one file (a PDF or a photo) the centre sends with the request
    document:    { fileUrl: { type: String }, fileName: { type: String }, sizeKb: { type: Number }, uploadedAt: { type: Date } },
    appliedWith: { type: String, enum: ['admission', 'later', ''], default: '' },
    appliedAt:   { type: Date },
    appliedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // Where the request is (utils/phdWork.js phdWorkStage). '' / Requested: with the PhD Coordinator to check;
    // Changes_Requested: sent back to the centre (sentBackReason says why); With_Accountant: sent on by the coordinator
    // ('Accepted' is the old name of that, from when making the timeline took the request up).
    status:      { type: String, enum: ['Requested', 'Changes_Requested', 'With_Accountant', 'Accepted', ''], default: '' },
    sentBackReason: { type: String, trim: true, default: '' },
    forwardedAt: { type: Date },
    forwardedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // sent to the TF Panel by the PhD Accountant after its payment was verified. opened: the first time the TF Panel read it.
    // The TF Panel marks the meeting it held, and gets the student's demands made one by one (utils/phdTfRequest.js)
    tf: {
      sentAt: { type: Date }, sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      openedAt: { type: Date }, openedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      meeting: { at: { type: Date }, notes: { type: String }, savedAt: { type: Date }, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, byName: { type: String } },
      works: [phdTfWorkSchema],
    },
  },
  payments: [phdPaymentSchema],
  reportRequests: [phdReportRequestSchema],   // with their own payments, apart from the ones above

  // The scholar's documents uploaded by the centre: one PDF holding all of them
  documents: [{
    name:       { type: String, trim: true },
    fileUrl:    { type: String },
    fileName:   { type: String, trim: true },
    sizeKb:     { type: Number, default: 0 },
    uploadedAt: { type: Date, default: Date.now },
  }],

  // The PhD Coordinator checked it and sent it on to the PhD Accountant
  coordinatorCheck: {
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date },
  },

  // The PhD Accountant: why it is on hold (while it is), and the approval that sent it to the university
  holdReason: { type: String, trim: true, default: '' },
  accountantCheck: {
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date },
  },

  // The admission's timeline, made by the PhD Coordinator after that (utils/phdTimeline.js): always 4 phases, dates only
  timeline: {
    startDate: { type: Date },
    phaseDays: { type: Number },
    phases: [{
      no:        { type: Number },
      startDate: { type: Date },
      endDate:   { type: Date },                 // the last day of the phase
      _id:       false,
    }],
    cancelOn:  { type: Date },                   // cancelled automatically on this day if the fee is not complete
    madeBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    madeAt:    { type: Date },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedAt: { type: Date },
  },

  // The Research Work's own timeline, apart from the admission's: 2 phases, dates only
  workTimeline: {
    startDate: { type: Date },
    phaseDays: { type: Number },
    phases: [{
      no:        { type: Number },
      startDate: { type: Date },
      endDate:   { type: Date },
      _id:       false,
    }],
    madeBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    madeAt:    { type: Date },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedAt: { type: Date },
  },

  // PhD Inventory (phdInventory.controller.js): what we take from the student, and what we give to the student
  demands:      [phdItemSchema],
  deliverables: [phdItemSchema],
  itemRequests: [phdItemRequestSchema],
  // the documents made in the CRM, by their deliverable key: who sent each for verification and who verified it
  deliverableChecks: { entrance_exam_letter: checkFields, admission_offer_letter: checkFields, registration_letter: checkFields, course_work_marksheet: checkFields, course_work_certificate: checkFields, guide_allotment_letter: checkFields, synopsis_letter: checkFields, rdc_letter: checkFields, pre_thesis_letter: checkFields, thesis_letter: checkFields, viva_voce_letter: checkFields, notification: checkFields },

  // The entrance exam result, written by PhD Inventory from the university's result; its letter: utils/phdEntranceResult.js
  entranceResult: {
    courseMarks: {
      ...courseMarksFields,
      verifiedAt: Date,
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    courseSample: courseMarksFields,
    // the Course Work Completion Certificate: what the PhD Accountant corrected on it (the rest comes from the marksheet and the registration letter)
    certificateEdits: {
      date: String, name: String, scholarName: String, faculty: String, subject: String, session: String, registrationDate: String,
      savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    // the Ph.D. Guide / Supervisor Allotment Letter: what the PhD Accountant corrected on it (date: YYYY-MM-DD; without
    // one the session's date of the university's date sheet is used). The supervisor's name is empty until it is written.
    guideAllotment: {
      supervisorName: String, designation: String, department: String,
      date: String, name: String, faculty: String,
      savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    // the Synopsis Letter: what the PhD Accountant corrected on it (date: YYYY-MM-DD; without one the session's date of
    // the university's date sheet is used). topic: a correction of the topic the TF Panel confirmed; without one of the TF
    // Panel the topic is researchTopic of the scholar, corrected there.
    vivaEdits: {
      date: String, name: String, fatherName: String, topic: String, subject: String, faculty: String,
      supervisorName: String, savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    notificationEdits: {
      date: String, awardDate: String, name: String, subject: String, topic: String,
      savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    thesisEdits: {
      date: String, name: String, fatherName: String, topic: String, subject: String,
      savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    preThesisEdits: {
      date: String, name: String, fatherName: String, topic: String,
      savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    rdcEdits: {
      date: String, meeting: String, name: String, fatherName: String, faculty: String, subject: String,
      topic: String, supervisorName: String, savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    synopsisEdits: {
      date: String, name: String, department: String, topic: String, supervisorName: String,
      savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    registrationEdits: {
      name: String, childOf: String, subject: String, faculty: String, mode: String,
      dayOffset: Number, savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    offerEdits: {
      name: String, childOf: String, subject: String, address: String,
      dayOffset: Number, savedAt: Date, savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    name: String,
    childOf: String,
    subject: String,
    number:  { type: Number },   // of the letter, given once
    marks:   { type: Number, min: 0, max: 100 },
    date:    { type: Date },
    dateOverride: Boolean,
    scheduleVersion: Number,
    savedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    savedAt: { type: Date },
  },

  // set when it is cancelled (jobs/autoCancelPhd.js)
  autoCancelled:      { type: Boolean, default: false },
  cancelledAt:        { type: Date },
  statusBeforeCancel: { type: String, default: '' },
  cancelReason:       { type: String, default: '' },

  createdBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  lastUpdatedAt: { type: Date },

  statusHistory: [{
    status:    { type: String, required: true },
    note:      { type: String, default: '' },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    role:      { type: String, default: '' },
    at:        { type: Date, default: Date.now },
    _id:       false,
  }],
}, { timestamps: true });

phdScholarSchema.index({ center: 1, createdAt: -1 });
phdScholarSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('PhdScholar', phdScholarSchema);
