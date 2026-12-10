import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './db.js';
import Term from './models/Term.js';
import Page from './models/Page.js';
import { tokenize } from './tokenizer.js';

const query = process.argv.slice(2).join(' ');
await connectDB(process.env.MONGO_URI);

const terms = [...new Set(tokenize(query).map((t) => t.term))];
const found = await Term.find({ term: { $in: terms } }).lean();

const scores = new Map(); // pageId -> summed tf
for (const t of found)
  for (const p of t.postings)
    scores.set(String(p.pageId), (scores.get(String(p.pageId)) || 0) + p.tf);

const top = [...scores].sort((a, b) => b[1] - a[1]).slice(0, 5);
const pages = await Page.find({ _id: { $in: top.map(([id]) => id) } })
  .select('url title')
  .lean();
const byId = new Map(pages.map((p) => [String(p._id), p]));

for (const [id, score] of top) {
  const p = byId.get(id);
  console.log(`${score}\t${p.title || '(no title)'}\t${p.url}`);
}
if (!top.length) console.log('No results');
await mongoose.disconnect();