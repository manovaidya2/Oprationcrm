const mongoose = require('mongoose');

// Running numbers of the PhD letters (utils/phdEntranceResult.js): one line for each kind, `last` = the last number given.
const phdCounterSchema = new mongoose.Schema({ _id: String, last: { type: Number, required: true } });

// the next number of this kind; each number is given only once, also when two people save together
phdCounterSchema.statics.next = async function next(kind, first) {
  const step = () => this.findOneAndUpdate({ _id: kind }, [{ $set: { last: { $add: [{ $ifNull: ['$last', first - 1] }, 1] } } }], { new: true, upsert: true }).lean();
  try { return (await step()).last; }
  catch (e) { if (e.code === 11000) return (await step()).last; throw e; }   // the very first two at the same moment
};

module.exports = mongoose.model('PhdCounter', phdCounterSchema);
