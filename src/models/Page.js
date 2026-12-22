// What Page.js is doing

// It's not just a template. It's the Mongoose schema + model for your pages collection, and it plays two roles at once:

// The crawl frontier (queue). status (queued → crawling → done/failed), depth, retries and error track where each URL is in its lifecycle. The index: true on status makes "give me the next queued URL" fast.
// The page store. title, text, links, httpStatus and crawledAt hold what was actually fetched.

// Key details:

// url: { unique: true } creates a unique MongoDB index. That's your visited set: inserting a duplicate URL fails (or is a no-op with upsert), so de-duplication happens in the database.
// domain is indexed for per-site lookups (robots/delay logic).
// timestamps: true auto-adds createdAt/updatedAt.
// mongoose.model('Page', pageSchema) turns the schema into a model with methods like Page.find(), Page.findOneAndUpdate() (used for atomic claiming), and Page.updateOne().

// It looks template-like because a schema is declarative: it describes data shape, and the logic lives in crawler.js.

import mongoose from 'mongoose';

const pageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, unique: true }, // unique index = our "visited set"
    domain: { type: String, index: true },
    status: {
      type: String,
      enum: ['queued', 'crawling', 'done', 'failed'],
      default: 'queued',
      index: true,
    },
    depth: { type: Number, default: 0 },
    title: String,
    text: String,
    links: [String],
    httpStatus: Number,
    error: String,
    retries: { type: Number, default: 0 },
    crawledAt: Date,
    tokenCount: { type: Number, default: 0 },
    outlinks: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Page' }],
    pagerank: { type: Number, default: 0 },
  },
  { timestamps: true } // auto-adds createdAt / updatedAt
);

export default mongoose.model('Page', pageSchema);