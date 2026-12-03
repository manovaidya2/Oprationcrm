const mongoose = require('mongoose');

// a file sent in the chat (stored under uploads/chat; see utils/chatFiles.js)
const attachmentSchema = new mongoose.Schema({
  url:  { type: String, required: true },
  name: { type: String, trim: true },
  mime: { type: String, trim: true },
  kind: { type: String, enum: ['image', 'audio', 'pdf'] },
  size: { type: Number, default: 0 },           // as stored (compressed)
  originalSize: { type: Number, default: 0 },   // before it was compressed
  gzip: { type: Boolean, default: false },
  width: Number, height: Number, duration: Number,
}, { _id: true });

// a bill shared in the chat (a student's bill or a centre bill) — a small copy to show; the bill itself is opened
// through the message (anyone in the chat can open it)
const sharedBillSchema = new mongoose.Schema({
  kind: { type: String, enum: ['student', 'centre'] },
  ref:  { type: mongoose.Schema.Types.ObjectId },
  billNo: String,
  title: String,     // the student / the centre
  sub: String,       // enrollment · course, or "12 students"
  grandDue: Number,
  createdAt: Date,
}, { _id: false });

const chatMessageSchema = new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, trim: true, default: '' },   // may be empty when a file or a bill is sent
  attachments: [attachmentSchema],
  bill: { type: sharedBillSchema, default: undefined },
  readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
}, { timestamps: true });

chatMessageSchema.index({ conversation: 1, createdAt: 1 });

module.exports = mongoose.model('ChatMessage', chatMessageSchema);
