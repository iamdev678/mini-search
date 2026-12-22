import Page from "./models/Page.js";
import { normalizeUrl } from "./utils/normalizeUrl.js";

export async function buildPageRank({
  d = 0.85,
  maxIter = 100,
  eps = 1e-9,
  maxInRatio = 0.7,
} = {}) {
  const pages = await Page.find({ status: "done" }).select("url links").lean();
  const N = pages.length;
  if (!N) return { N: 0 };
  const idx = new Map(pages.map((p, i) => [p.url, i]));

  // graph restricted to crawled pages; dedupe, drop self-links
  const out = pages.map((p, i) => {
    const s = new Set();
    for (const l of p.links || []) {
      const u = normalizeUrl(l, p.url);
      const j = u ? idx.get(u) : undefined;
      if (j !== undefined && j !== i) s.add(j);
    }
    return [...s];
  });

  // drop links to sitewide targets (nav, sidebar)
  const inCount = new Array(N).fill(0);
  for (const links of out) for (const j of links) inCount[j]++;
  for (let i = 0; i < N; i++) {
    out[i] = out[i].filter((j) => inCount[j] / (N - 1) <= maxInRatio);
  }

  // power iteration: PR(i) = (1-d)/N + d * (sum PR(j)/out(j) + dangling/N)
  let pr = new Float64Array(N).fill(1 / N);
  let iter = 0,
    delta = 1;
  for (; iter < maxIter && delta > eps; iter++) {
    const next = new Float64Array(N);
    let dangling = 0;
    for (let i = 0; i < N; i++) {
      if (!out[i].length) {
        dangling += pr[i];
        continue;
      }
      const share = pr[i] / out[i].length;
      for (const j of out[i]) next[j] += share;
    }
    const base = (1 - d) / N + (d * dangling) / N;
    delta = 0;
    for (let i = 0; i < N; i++) {
      next[i] = base + d * next[i];
      delta += Math.abs(next[i] - pr[i]);
    }
    pr = next;
  }

  await Page.bulkWrite(
    pages.map((p, i) => ({
      updateOne: {
        filter: { _id: p._id },
        update: {
          $set: { outlinks: out[i].map((j) => pages[j]._id), pagerank: pr[i] },
        },
      },
    })),
  );

  const top = [...pr.keys()]
    .sort((a, b) => pr[b] - pr[a])
    .slice(0, 5)
    .map((i) => ({
      url: pages[i].url,
      pr: +pr[i].toFixed(5),
      in: out.filter((o) => o.includes(i)).length,
    }));
  return {
    N,
    edges: out.reduce((a, o) => a + o.length, 0),
    iter,
    sum: pr.reduce((a, b) => a + b, 0),
    top,
  };
}
