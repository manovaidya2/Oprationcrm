const mongoose = require('mongoose');

// The expense heads (Salary, Office rent, Courier…) — made by the accountant on the Expenses page, not fixed in the
// code. An expense (AccountEntry kind 'Expense') keeps the head's name. key = the name in lower case, one per name.
const expenseHeadSchema = new mongoose.Schema({
  name:      { type: String, required: true, trim: true, maxlength: 120 },
  key:       { type: String, required: true, unique: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

expenseHeadSchema.pre('validate', function (next) {
  this.name = String(this.name || '').replace(/\s+/g, ' ').trim();
  this.key = this.name.toLowerCase();
  next();
});

module.exports = mongoose.model('ExpenseHead', expenseHeadSchema);
