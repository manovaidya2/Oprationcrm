const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  // recipient
  userId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  role:     { type: String, default: '' }, // which role this is for (quick filter)

  message:  { type: String, required: true },
  type:     {
    type: String,
    enum: [
      'student_submitted', 'application_approved', 'application_rejected',
      'changes_requested', 'enrollment_assigned',
      'doc_requested', 'doc_forwarded', 'doc_fee_approved', 'doc_fee_rejected',
      'doc_scanned', 'doc_payment_received', 'doc_payment_required', 'doc_dispatched',
      'payment_verified', 'doc_delivered',
      'installment_updated',
      'help_ticket', 'ticket_message', 'chat_message',
      // used by the code but missing here before, so these alerts were silently dropped
      'settlement_requested', 'settlement_forwarded', 'amount_settled',
      'fee_payment_rejected', 'fee_payment_resubmitted', 'doc_changes_requested', 'installment_timeline',
      'payment_query',
      'general',
    ],
    default: 'general',
  },

  // contextual links
  studentId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentDocument' },

  read: { type: Boolean, default: false },
}, { timestamps: { createdAt: 'at', updatedAt: false } });

notificationSchema.index({ userId: 1, at: -1 });   // a login's newest notifications

module.exports = mongoose.model('Notification', notificationSchema);
