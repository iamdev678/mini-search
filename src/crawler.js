import "dotenv/config";
import robotsParser from "robots-parser";
import { connectDB } from "./db.js";
import Page from "./models/Page.js";
import { parseHtml } from "./parser.js";
import { normalizeUrl } from "./utils/normalizeUrl.js";

const { MONGO_URI, SEED_URL } = process.env;
const MAX_PAGES = Number(process.env.MAX_PAGES ?? 50);
const MAX_DEPTH = Number(process.env.MAX_DEPTH ?? 3);
const DELAY_MS = Number(process.env.DELAY_MS ?? 1000);
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 4);
const MAX_RETRIES = 2;
const AGENT = "MiniSearchBot";
const headers = { "User-Agent": AGENT };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const robotsCache = new Map();

const nextSlot = new Map(); // host -> earliest time for the next request

async function rateLimit(host) {
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(host) ?? 0);
  nextSlot.set(host, at + DELAY_MS); // reserve before awaiting
  await sleep(at - now);
}

async function isAllowed(url) {
  const robotsUrl = new URL("/robots.txt", url).href;
  if (!robotsCache.has(robotsUrl)) {
    const res = await fetch(robotsUrl, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (res.status >= 500) throw new Error(`robots.txt ${res.status}`);
    robotsCache.set(
      robotsUrl,
      robotsParser(robotsUrl, res.ok ? await res.text() : ""),
    );
  }
  return robotsCache.get(robotsUrl).isAllowed(url, AGENT) !== false;
}

const enqueue = (url, depth) =>
  Page.updateOne(
    { url },
    { $setOnInsert: { url, depth, domain: new URL(url).hostname } },
    { upsert: true },
  );

// find and mark in ONE atomic operation
const claimNextPage = () =>
  Page.findOneAndUpdate(
    { status: "queued" },
    { $set: { status: "crawling" } },
    { sort: { retries: 1, depth: 1, createdAt: 1 }, returnDocument: "after" },
  );

async function crawlPage(page) {
  page.httpStatus = undefined; // clear the previous attempt's status
  if (!(await isAllowed(page.url))) throw new Error("Blocked by robots.txt");
  await rateLimit(page.domain);
  const res = await fetch(page.url, {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  page.httpStatus = res.status;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!res.headers.get("content-type")?.includes("text/html"))
    throw new Error("Not HTML");
  if (new URL(res.url).hostname !== page.domain)
    throw new Error("Redirected off-site");

  const { title, text, links } = parseHtml(await res.text());
  const urls = [
    ...new Set(links.map((l) => normalizeUrl(l, res.url)).filter(Boolean)),
  ].filter((u) => new URL(u).hostname === page.domain);

  if (page.depth < MAX_DEPTH) {
    for (const u of urls) await enqueue(u, page.depth + 1);
  }
  page.set({
    title,
    text,
    links: urls,
    status: "done",
    crawledAt: new Date(),
    error: undefined,
  });
}

await connectDB(MONGO_URI);
const stuck = await Page.updateMany(
  { status: "crawling" },
  { $set: { status: "queued" } },
);
console.log("recovered", stuck.modifiedCount, "stuck pages");
await enqueue(normalizeUrl(SEED_URL), 0);

let done = await Page.countDocuments({ status: "done" });
let active = 0; // pages being worked on right now

async function worker(id) {
  while (done < MAX_PAGES) {
    // don't start more pages than the limit allows
    if (done + active >= MAX_PAGES) {
      await sleep(200);
      continue;
    }

    active++; // reserve a slot before any await
    try {
      const page = await claimNextPage();
      if (!page) {
        if (active === 1) break; // nobody else can add links
        await sleep(200);
        continue;
      }
      try {
        await crawlPage(page);
        await page.save();
        done++;
        console.log(`[w${id}] done`, page.url);
      } catch (err) {
        ["TimeoutError", "TypeError"].includes(err.name) || // timeout or network error
          err.message.startsWith("robots.txt") ||
          page.httpStatus === 429 ||
          page.httpStatus >= 500;
        const retry = temporary && page.retries < MAX_RETRIES;
        if (retry) page.retries++;
        page.set({ status: retry ? "queued" : "failed", error: err.message });
        await page.save();
        console.log(
          `[w${id}] ${retry ? "retry" : "failed"}`,
          page.url,
          err.message,
        );
      }
    } finally {
      active--; // also runs on break and continue
    }
  }
}

console.time("crawl");
await Promise.all(Array.from({ length: CONCURRENCY }, (_, i) => worker(i + 1)));
console.timeEnd("crawl");
process.exit(0);
