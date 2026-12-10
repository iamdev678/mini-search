import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './db.js';
import { buildIndex } from './indexer.js';

await connectDB(process.env.MONGO_URI);
const count = await buildIndex();
console.log(`Indexed ${count} unique terms`);
await mongoose.disconnect();