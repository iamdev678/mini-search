import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './db.js';
import { search } from './search.js';

await connectDB(process.env.MONGO_URI);
const results = await search(process.argv.slice(2).join(' '), { limit: 5 });
for (const r of results) {
  console.log(`${r.score.toFixed(3)}  ${r.url}\n   ${r.snippet}\n`);
}
if (!results.length) console.log('No results');
await mongoose.disconnect();