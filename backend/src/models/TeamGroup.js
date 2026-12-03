const mongoose = require('mongoose');

// A team made by Admin in Settings: counselors, one Viewer Counselor and one Admission Marker who work together.
// A login is in at most one group (User.teamGroup). When one of them adds a centre, the others are assigned to it.
const teamGroupSchema = new mongoose.Schema({
  name:      { type: String, required: true, trim: true, maxlength: 60 },
  nameKey:   { type: String, required: true, unique: true },   // lower-case name: "Team A" and "team a" clash
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('TeamGroup', teamGroupSchema);
