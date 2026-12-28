import "dotenv/config";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { search } from "./search.js";

await connectDB(process.env.MONGO_URI); // use the same variable name as in lookup.js
const queries = JSON.parse(await readFile("test/queries.json", "utf8"));

let p = 0, rr = 0, n = 0;
for (const { q, relevant } of queries) {
  const urls = (await search(q, { limit: 5 })).map((r) => r.url);
  console.log(`\n# ${q}`);
  urls.forEach((u) => console.log(relevant.includes(u) ? "  ✔" : "  ✘", u));
  if (!relevant.length) continue; // not labelled yet

  const hits = urls.filter((u) => relevant.includes(u)).length;
  const first = urls.findIndex((u) => relevant.includes(u));
  p += hits / 5;
  rr += first === -1 ? 0 : 1 / (first + 1);
  n++;
}

if (n) console.log(`\nP@5 ${(p / n).toFixed(3)} | MRR ${(rr / n).toFixed(3)} (${n} queries)`);
await mongoose.disconnect();