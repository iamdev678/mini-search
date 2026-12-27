import 'dotenv/config';
import robotsParser from 'robots-parser';
import { connectDB } from './db.js';
import Page from './models/Page.js';
import { parseHtml } from './parser.js';
import { normalizeUrl } from './utils/normalizeUrl.js';

const { MONGO_URI, SEED_URL } = process.env;
const MAX_PAGES = Number(process.env.MAX_PAGES ?? 50);
const MAX_DEPTH = Number(process.env.MAX_DEPTH ?? 3);
const DELAY_MS = Number(process.env.DELAY_MS ?? 1000);
const AGENT = 'MiniSearchBot';
const headers = { 'User-Agent': AGENT };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const robotsCache = new Map();

async function isAllowed(url) {
  const robotsUrl = new URL('/robots.txt', url).href;
  if (!robotsCache.has(robotsUrl)) {
    const res = await fetch(robotsUrl, { headers, signal: AbortSignal.timeout(10000) });
    if (res.status >= 500) throw new Error(`robots.txt ${res.status}`);
    robotsCache.set(robotsUrl, robotsParser(robotsUrl, res.ok ? await res.text() : ''));
  }
  return robotsCache.get(robotsUrl).isAllowed(url, AGENT) !== false;
}

const enqueue = (url, depth) =>
  Page.updateOne(
    { url },
    { $setOnInsert: { url, depth, domain: new URL(url).hostname } },
    { upsert: true }
  );

// Step 1: find and mark in ONE atomic operation
const claimNextPage = () =>
  Page.findOneAndUpdate(
    { status: 'queued' },
    { $set: { status: 'crawling' } },
    { sort: { depth: 1, createdAt: 1 }, returnDocument: 'after' }
  );

async function crawlPage(page) {
  if (!(await isAllowed(page.url))) throw new Error('Blocked by robots.txt');
  await sleep(DELAY_MS);
  const res = await fetch(page.url, { headers, signal: AbortSignal.timeout(10000) });
  page.httpStatus = res.status;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!res.headers.get('content-type')?.includes('text/html')) throw new Error('Not HTML');
  if (new URL(res.url).hostname !== page.domain) throw new Error('Redirected off-site');

  const { title, text, links } = parseHtml(await res.text());
  const urls = [...new Set(links.map((l) => normalizeUrl(l, res.url)).filter(Boolean))]
    .filter((u) => new URL(u).hostname === page.domain);

  if (page.depth < MAX_DEPTH) {
    for (const u of urls) await enqueue(u, page.depth + 1);
  }
  page.set({ title, text, links: urls, status: 'done', crawledAt: new Date(), error: undefined });
}

await connectDB(MONGO_URI);
await enqueue(normalizeUrl(SEED_URL), 0);

while ((await Page.countDocuments({ status: 'done' })) < MAX_PAGES) {
  const page = await claimNextPage();
  if (!page) break;
  try {
    await crawlPage(page);
    console.log('done', page.url);
  } catch (err) {
    page.set({ status: 'failed', error: err.message });
    console.log('failed', page.url, err.message);
  }
  await page.save();
}
process.exit(0);