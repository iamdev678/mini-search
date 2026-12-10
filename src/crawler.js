import Page from './models/Page.js';
import { normalizeUrl } from './utils/normalizeUrl.js';
import { fetchHtml } from './fetcher.js';
import { parseHtml } from './parser.js';
import { isAllowed, getCrawlDelayMs } from './robots.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_RETRIES = 2;

// Add a URL to the frontier. If it already exists, $setOnInsert does nothing.
export async function enqueue(url, depth) {
  await Page.updateOne(
    { url },
    { $setOnInsert: { url, domain: new URL(url).hostname, depth, status: 'queued' } },
    { upsert: true }
  );
}

// Atomically grab the next queued page and mark it "crawling" in ONE operation.
// Atomic = two workers can never grab the same page (this matters in Phase 5).
function claimNext() {
  return Page.findOneAndUpdate(
    { status: 'queued' },
    { $set: { status: 'crawling' } },
    { sort: { depth: 1, createdAt: 1 }, returnDocument: 'after' } // breadth-first: shallow pages first
  );
}

export async function crawl({ maxPages, maxDepth, delayMs, allowedDomains }) {
  let done = 0;

  while (done < maxPages) {
    const page = await claimNext();
    if (!page) {
      console.log('Queue empty, finished.');
      break;
    }

    try {
      if (!(await isAllowed(page.url))) {
        page.status = 'failed';
        page.error = 'Blocked by robots.txt';
        await page.save();
        continue;
      }

      const { status, html, finalUrl } = await fetchHtml(page.url);
      const { title, text, links } = parseHtml(html);

      const cleanLinks = [
        ...new Set(links.map((l) => normalizeUrl(l, finalUrl)).filter(Boolean)),
      ];

      page.set({
        status: 'done',
        httpStatus: status,
        title,
        text,
        links: cleanLinks,
        crawledAt: new Date(),
        error: undefined,
      });
      await page.save();
      done++;
      console.log(`[${done}/${maxPages}] depth=${page.depth} ${page.url}`);

      if (page.depth < maxDepth) {
        for (const link of cleanLinks) {
          if (allowedDomains.includes(new URL(link).hostname)) {
            await enqueue(link, page.depth + 1);
          }
        }
      }
    } catch (err) {
      // retry a couple of times, then give up
      if (page.retries < MAX_RETRIES) {
        page.retries += 1;
        page.status = 'queued';
      } else {
        page.status = 'failed';
      }
      page.error = err.message;
      await page.save();
      console.warn(`Error on ${page.url}: ${err.message}`);
    }

    const robotsDelay = await getCrawlDelayMs(page.url);
    await sleep(Math.max(delayMs, robotsDelay || 0)); // rate limiting
  }
}