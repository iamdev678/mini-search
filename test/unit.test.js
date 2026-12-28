import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeUrl } from "../src/utils/normalizeUrl.js";
import { tokenize } from "../src/tokenizer.js";
import { idf, termScore, prBoost, PR_WEIGHT } from "../src/bm25.js";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("normalizeUrl canonicalizes", () => {
  assert.equal(normalizeUrl("http://a.com/x/#top"), "https://a.com/x");
  assert.equal(
    normalizeUrl("/tag/life/page/1/", "https://a.com"),
    "https://a.com/tag/life",
  );
  assert.equal(
    normalizeUrl("https://a.com/?b=2&utm_source=z&a=1"),
    "https://a.com/?a=1&b=2",
  );
  assert.equal(normalizeUrl("https://a.com/page/10"), "https://a.com/page/10");
});

test("normalizeUrl rejects", () => {
  for (const u of [
    "mailto:x@a.com",
    "javascript:void(0)",
    "https://a.com/i.PNG",
    "not a url",
  ])
    assert.equal(normalizeUrl(u), null);
});

test("tokenize drops stopwords, keeps positions", () => {
  assert.deepEqual(tokenize("The cat and the HAT!"), [
    { term: "cat", position: 1 },
    { term: "hat", position: 4 },
  ]);
  assert.deepEqual(tokenize(), []);
});

test("BM25", () => {
  close(idf(10, 1), Math.log(1 + 9.5 / 1.5));
  assert.ok(idf(10, 1) > idf(10, 9)); // rare terms weigh more
  close(termScore(2, 1, 100, 100), 2); // tf=1, average length => idf
  assert.ok(termScore(2, 3, 100, 100) > 2); // more tf, higher score
  assert.ok(termScore(2, 1, 200, 100) < 2); // long docs penalized
});

test("PageRank boost", () => {
  close(prBoost(5, 0, 50), 5);
  close(prBoost(5, 1 / 50, 50), 5 * (1 + PR_WEIGHT * Math.log(2)));
});
