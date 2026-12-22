import Page from './models/Page.js';
import Term from './models/Term.js';
import { tokenize } from './tokenizer.js';

export async function buildIndex() {
  const index = new Map(); // term -> postings[]
  const lengthOps = [];    // per-page token counts for BM25

  for await (const page of Page.find({ status: 'done' }).select('title text').lean()) {
    const tokens = tokenize(`${page.title ?? ''} ${page.text ?? ''}`);
    lengthOps.push({
      updateOne: { filter: { _id: page._id }, update: { $set: { tokenCount: tokens.length } } },
    });

    const perDoc = new Map(); // term -> positions in this page
    for (const { term, position } of tokens) {
      if (!perDoc.has(term)) perDoc.set(term, []);
      perDoc.get(term).push(position);
    }
    for (const [term, positions] of perDoc) {
      if (!index.has(term)) index.set(term, []);
      index.get(term).push({ pageId: page._id, tf: positions.length, positions });
    }
  }

  if (lengthOps.length) await Page.bulkWrite(lengthOps);

  await Term.deleteMany({}); // simple full rebuild
  const docs = [...index].map(([term, postings]) => ({
    term, documentFrequency: postings.length, postings,
  }));
  await Term.insertMany(docs, { ordered: false });
  return docs.length;
}