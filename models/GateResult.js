const mongoose = require('mongoose');
const GateResultSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  mockNumber: { type: Number, required: true },
  score: { type: Number, required: true },
  totalMarks: { type: Number, required: true },
  correct: { type: Number, required: true },
  incorrect: { type: Number, required: true },
  skipped: { type: Number, required: true },
  timeTakenSeconds: { type: Number, required: true },
  answers: { type: Map, of: String },
  attemptedAt: { type: Date, default: Date.now }
}, { timestamps: true });
module.exports = mongoose.model('GateResult', GateResultSchema);
