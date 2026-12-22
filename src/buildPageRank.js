import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './db.js';
import { buildPageRank } from './pagerank.js';

await connectDB(process.env.MONGO_URI); // same env var as buildIndex.js
console.log(await buildPageRank());
await mongoose.disconnect();