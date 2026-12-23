const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name:      { type: String, required: true, trim: true },
  email:     { type: String, required: true, unique: true, lowercase: true, trim: true },
  password:  { type: String, required: true, select: false },
  createdPassword: { type: String, select: false },
  role: {
    type: String,
    // AdmissionMarker: adds admissions (student, fee, payment, submit) from inside the panels of the centres
    // assigned to them (Center.admissionMarker); sees only those centres and their students
    // PhdCoordinator: a PhD-team login (made in Admin → PhD Settings); works only in the PhD flow, on every centre
    enum: ['Admin', 'Counselor', 'ViewerCounselor', 'Center', 'Accountant', 'University', 'Dispatch', 'Inventory', 'Payment', 'AdmissionMarker', 'Monitoring', ...require('../utils/phdRoles').PHD_ROLES],
    required: true,
  },
  // Counselor link
  counselorId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Counselor' },
  // Center link
  centerId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Center' },
  // University link — set when role=University
  universityId: { type: mongoose.Schema.Types.ObjectId, ref: 'University' },
  // Team group (Counselor / ViewerCounselor / AdmissionMarker): a new centre added by one of them goes to the others too
  teamGroup:    { type: mongoose.Schema.Types.ObjectId, ref: 'TeamGroup', index: true },
  // The one main counselor (Admin → Settings): works on every centre and all students are under them
  isMainCounselor: { type: Boolean, default: false },
  avatarColor: { type: String, default: '#6366f1' },
  avatarSeed:  { type: String, trim: true, default: '' },
  isActive:    { type: Boolean, default: true },
  createdBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

module.exports = mongoose.model('User', userSchema);
