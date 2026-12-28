import "dotenv/config";
import express from "express";
import { fileURLToPath } from "node:url";
import { connectDB } from "./db.js";
import { search } from "./search.js";
import mongoose from "mongoose";
import { rateLimit } from "express-rate-limit";

if (!process.env.MONGO_URI) {
  console.error("MONGO_URI is not set");
  process.exit(1);
}
await connectDB(process.env.MONGO_URI);
const app = express();
app.set("trust proxy", 1); // Render runs behind a proxy
app.get("/health", (req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ ok });
});
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);

app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));

const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

app.get("/api/search", async (req, res) => {
  try {
    const q = String(req.query.q || "")
      .trim()
      .slice(0, 200);
    const limit = Math.min(Number(req.query.limit) || 10, 50);
    if (!q) return res.json({ query: q, tookMs: 0, results: [] });
    const t0 = performance.now();
    // control chars as markers, so HTML-escaping the text can't break the highlight
    const raw = await search(q, { limit, open: "\u0001", close: "\u0002" });
    const results = raw.map((r) => ({
      ...r,
      snippet: esc(r.snippet)
        .replace(/\u0001/g, "<mark>")
        .replace(/\u0002/g, "</mark>"),
    }));
    res.json({ query: q, tookMs: Math.round(performance.now() - t0), results });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "search failed" });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`http://localhost:${port}`));
