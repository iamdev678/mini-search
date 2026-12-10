import Page from './models/Page.js';
import Term from './models/Term.js';
import { tokenize } from './tokenizer.js';

export async function buildIndex() {
  const index = new Map(); // term -> postings[]

  for await (const page of Page.find({ status: 'done' }).select('title text').lean()) {
    const perDoc = new Map(); // term -> positions in this page
    for (const { term, position } of tokenize(`${page.title ?? ''} ${page.text ?? ''}`)) {
      if (!perDoc.has(term)) perDoc.set(term, []);
      perDoc.get(term).push(position);
    }
    for (const [term, positions] of perDoc) {
      if (!index.has(term)) index.set(term, []);
      index.get(term).push({ pageId: page._id, tf: positions.length, positions });
    }
  }

  await Term.deleteMany({}); // simple full rebuild
  const docs = [...index].map(([term, postings]) => ({
    term, documentFrequency: postings.length, postings,
  }));
  await Term.insertMany(docs, { ordered: false });
  return docs.length;
}