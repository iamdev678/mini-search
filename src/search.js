import Term from "./models/Term.js";
import Page from "./models/Page.js";
import { tokenize } from "./tokenizer.js";
import { makeSnippet } from "./snippet.js";

const K1 = 1.2,
  B = 0.75;
const PR_WEIGHT = 0.3;

export async function search(
  query,
  { limit = 10, open = "**", close = "**" } = {},
) {
  const terms = [...new Set(tokenize(query).map((t) => t.term))];
  if (!terms.length) return [];
  const found = await Term.find({ term: { $in: terms } }).lean();
  if (!found.length) return [];

  const [stats] = await Page.aggregate([
    { $match: { status: "done" } },
    { $group: { _id: null, N: { $sum: 1 }, avgdl: { $avg: "$tokenCount" } } },
  ]);
  const N = stats?.N || 0;
  const avgdl = stats?.avgdl || 1;

  const candIds = [
    ...new Set(found.flatMap((t) => t.postings.map((p) => String(p.pageId)))),
  ];
  const meta = new Map(
    (
      await Page.find({ _id: { $in: candIds } })
        .select("tokenCount pagerank")
        .lean()
    ).map((p) => [String(p._id), p]),
  );

  const scores = new Map();
  for (const t of found) {
    const df = t.documentFrequency;
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    for (const p of t.postings) {
      const id = String(p.pageId);
      const dl = meta.get(id)?.tokenCount || avgdl;
      const s =
        (idf * (p.tf * (K1 + 1))) / (p.tf + K1 * (1 - B + (B * dl) / avgdl));
      scores.set(id, (scores.get(id) || 0) + s);
    }
  }

  // pr * N is 1 for an average page, so the boost doesn't shrink as the crawl grows
  for (const [id, s] of scores) {
    const pr = meta.get(id)?.pagerank || 0;
    scores.set(id, s * (1 + PR_WEIGHT * Math.log1p(pr * N)));
  }

  // take extra candidates, since some will be dropped as duplicates
  const top = [...scores].sort((a, b) => b[1] - a[1]).slice(0, limit * 5);
  const pages = await Page.find({ _id: { $in: top.map(([id]) => id) } })
    .select("url title text")
    .lean();
  const byId = new Map(pages.map((p) => [String(p._id), p]));

  const seen = new Set();
  const results = [];
  for (const [id, score] of top) {
    const p = byId.get(id);
    const snippet = makeSnippet(p.text, terms, 30, open, close);
    if (seen.has(snippet)) continue;
    seen.add(snippet);
    results.push({
      score,
      url: p.url,
      title: p.title || "(no title)",
      snippet,
    });
    if (results.length === limit) break;
  }
  return results;
}
