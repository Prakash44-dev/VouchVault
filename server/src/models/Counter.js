import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
  headHash: { type: String, default: 'GENESIS' },
  hmac: { type: String, default: null },
});

function rejectCounterDelete() {
  throw new Error('Audit counter cannot be deleted.');
}

counterSchema.pre('deleteOne', rejectCounterDelete);
counterSchema.pre('deleteMany', rejectCounterDelete);
counterSchema.pre('findOneAndDelete', rejectCounterDelete);

export const Counter = mongoose.models.Counter || mongoose.model('Counter', counterSchema);
