const mongoose = require('mongoose');

const counselorSchema = new mongoose.Schema({
  name:        { type: String, required: true, trim: true },
  email:       { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone:       { type: String, trim: true },
  avatarColor: { type: String, default: '#6366f1' },
  centers:     [{ type: mongoose.Schema.Types.ObjectId, ref: 'Center' }],
  // the centres they had before Admin made them the main counselor (who gets every centre) — given back when
  // another counselor becomes the main one
  centresBeforeMain: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Center' }], default: undefined },
  isActive:    { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('Counselor', counselorSchema);
