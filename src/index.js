import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './db.js';
import Page from './models/Page.js';
import { crawl, enqueue } from './crawler.js';
import { normalizeUrl } from './utils/normalizeUrl.js';

const seed = normalizeUrl(process.env.SEED_URL);
const allowedDomains = [new URL(seed).hostname];

await connectDB(process.env.MONGO_URI);

// If the last run crashed, pages stuck in "crawling" go back to the queue
await Page.updateMany({ status: 'crawling' }, { $set: { status: 'queued' } });

await enqueue(seed, 0);

await crawl({
  maxPages: Number(process.env.MAX_PAGES),
  maxDepth: Number(process.env.MAX_DEPTH),
  delayMs: Number(process.env.DELAY_MS),
  allowedDomains,
});

const stats = await Page.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
console.log('Summary:', stats);

await mongoose.disconnect();