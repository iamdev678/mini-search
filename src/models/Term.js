import mongoose from 'mongoose';

const termSchema = new mongoose.Schema({
  term: { type: String, required: true, unique: true },
  documentFrequency: Number, // how many pages contain it (used for IDF later)
  postings: [
    {
      _id: false,
      pageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Page' },
      tf: Number,          // term frequency in that page
      positions: [Number], // token positions (enables phrase search later)
    },
  ],
});

export default mongoose.model('Term', termSchema);