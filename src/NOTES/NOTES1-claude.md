# Mini Search Engine: Phase 1 (Web Crawler)

A scaled-down search engine built to learn how Google works. **Phase 1** is a polite, resumable web crawler that uses MongoDB as both its URL queue and its page store.

> Status: Phase 1 complete. Next: Phase 2 (tokenizing and the inverted index).

## Table of contents

1. [Overview](#1-overview)
2. [Roadmap](#2-roadmap)
3. [Tech stack](#3-tech-stack)
4. [Architecture and diagrams](#4-architecture-and-diagrams)
5. [Project structure](#5-project-structure)
6. [Getting started](#6-getting-started)
7. [Module reference](#7-module-reference)
8. [Core concepts](#8-core-concepts)
9. [APIs and libraries used](#9-apis-and-libraries-used)
10. [Design decisions and trade-offs](#10-design-decisions-and-trade-offs)
11. [System design interview toolkit](#11-system-design-interview-toolkit)
12. [Interview Q&A](#12-interview-qa)
13. [Known limitations](#13-known-limitations)
14. [Learning checklist](#14-learning-checklist)

---

## 1. Overview

The crawler starts from a seed URL and repeatedly: claims the next queued URL, checks `robots.txt`, downloads the HTML, extracts title, text and links, normalizes and de-duplicates the links, saves the page, and enqueues new same-domain links. All state lives in MongoDB, so stopping and restarting the crawler loses nothing.

Test site: <https://quotes.toscrape.com>, a sandbox built by Zyte (formerly Scrapinghub) specifically for practicing scraping. It is safe and legal to crawl. On real sites, always respect `robots.txt`, terms of service and rate limits.

**Result of the first run:** 50 pages crawled (`done`), 146 discovered but not yet visited (`queued`), stopped by `MAX_PAGES`.

## 2. Roadmap

| Phase | Goal | Status |
|---|---|---|
| 1 | Crawler: frontier, robots.txt, fetch, parse, store | Done |
| 2 | Text processing and inverted index | Next |
| 3 | Query engine and ranking (boolean, TF-IDF, BM25), snippets, autocomplete | Planned |
| 4 | Link graph and PageRank | Planned |
| 5 | Production-grade: workers, Redis cache, metrics, Docker, benchmark vs Elasticsearch | Planned |

## 3. Tech stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 20+ with ES modules |
| Database | MongoDB (local), Mongoose 9 |
| HTML parsing | Cheerio |
| Politeness | robots-parser |
| Config | dotenv |
| HTTP | Built-in `fetch` |

## 4. Architecture and diagrams

### 4.1 High-level design (target: the full search engine)

This is the diagram to draw in a system design interview. Phase 1 builds the crawler half (left side).

```mermaid
flowchart LR
    Seeds["Seed URLs"] --> Frontier["URL Frontier<br/>(queue)"]
    Frontier --> Workers["Crawler Workers"]
    Workers -->|"allowed?"| Robots["robots.txt cache"]
    Workers -->|"HTTP GET"| Web(("Web"))
    Workers -->|"save page"| Store[("Page Store")]
    Workers -->|"new links"| Frontier
    Store --> Indexer["Indexer"]
    Indexer --> Index[("Inverted Index")]
    Store --> Graph[("Link Graph")]
    Graph --> PR["PageRank batch job"]
    PR --> Index
    User["User"] --> API["Search API"]
    API --> Cache[("Query Cache")]
    API --> QP["Query Processor"]
    QP --> Index
    QP --> Ranker["Ranker: BM25 + PageRank"]
    Ranker --> API
```

### 4.2 Low-level design: Phase 1 modules

```mermaid
flowchart TD
    ENV[".env config"] --> IDX["index.js<br/>entry point"]
    IDX --> DB["db.js<br/>connectDB"]
    IDX --> CR["crawler.js<br/>enqueue, claimNext, crawl"]
    CR --> RB["robots.js<br/>isAllowed, getCrawlDelayMs"]
    CR --> FT["fetcher.js<br/>fetchHtml"]
    CR --> PS["parser.js<br/>parseHtml"]
    CR --> NU["utils/normalizeUrl.js<br/>normalizeUrl"]
    CR --> PG["models/Page.js<br/>Page schema"]
    DB --> MDB[("MongoDB<br/>mini-search.pages")]
    PG --> MDB
```

### 4.3 One crawl iteration (flowchart)

```mermaid
flowchart TD
    A["claimNext: queued to crawling"] --> B{"Queue empty or<br/>MAX_PAGES reached?"}
    B -->|yes| Z["Stop and print summary"]
    B -->|no| C{"Allowed by robots.txt?"}
    C -->|no| F["status = failed"]
    C -->|yes| D["fetchHtml"]
    D --> E["parseHtml"]
    E --> G["normalize and dedupe links"]
    G --> H["save page: status = done"]
    H --> I{"depth below MAX_DEPTH?"}
    I -->|yes| J["enqueue same-domain links"]
    I -->|no| K["sleep DELAY_MS"]
    J --> K
    D -.->|"error"| R{"retries below 2?"}
    R -->|yes| Q["status = queued"]
    R -->|no| F2["status = failed"]
    Q --> K
    F2 --> K
    F --> A
    K --> A
```

### 4.4 Sequence diagram

```mermaid
sequenceDiagram
    participant I as index.js
    participant C as crawler.js
    participant M as MongoDB
    participant R as robots.js
    participant F as fetcher.js
    participant P as parser.js
    I->>M: reset crawling to queued
    I->>C: enqueue seed, start crawl
    loop until MAX_PAGES or queue empty
        C->>M: findOneAndUpdate queued to crawling
        C->>R: isAllowed(url)
        C->>F: fetchHtml(url)
        F-->>C: html
        C->>P: parseHtml(html)
        P-->>C: title, text, links
        C->>M: save page, status done
        C->>M: upsert new links as queued
    end
    C-->>I: finished
    I->>M: aggregate summary
```

### 4.5 Page state machine

```mermaid
stateDiagram-v2
    [*] --> queued: enqueue (upsert)
    queued --> crawling: claimNext
    crawling --> done: fetched and parsed
    crawling --> queued: error, retries left
    crawling --> queued: crash recovery on startup
    crawling --> failed: robots blocked or retries exhausted
    done --> [*]
    failed --> [*]
```

### 4.6 Data model

```mermaid
erDiagram
    PAGE {
        string url UK
        string domain
        string status
        int depth
        string title
        string text
        string links
        int httpStatus
        string error
        int retries
        date crawledAt
    }
```

Phase 2 preview (planned, not built yet):

```mermaid
erDiagram
    TERM ||--o{ POSTING : "appears in"
    PAGE ||--o{ POSTING : "contains"
    TERM {
        string term UK
        int docFreq
    }
    POSTING {
        objectId termId
        objectId pageId
        int termFreq
        int positions
    }
```

### 4.7 Scaling path (Phase 5)

```mermaid
flowchart LR
    W1["Worker 1"] --> Q[("Redis + BullMQ<br/>frontier")]
    W2["Worker 2"] --> Q
    W3["Worker N"] --> Q
    Q --> RL["Per-domain rate limiter"]
    RL --> Web(("Web"))
    W1 --> DB[("MongoDB<br/>page store")]
    W2 --> DB
    W3 --> DB
    DB --> M["Prometheus + Grafana<br/>crawl rate, errors"]
```

## 5. Project structure

```
mini-search/
├── .env
├── .gitignore
├── package.json
├── NOTES.md
└── src/
    ├── index.js          entry point / orchestrator
    ├── db.js             MongoDB connection
    ├── crawler.js        frontier + main crawl loop
    ├── fetcher.js        HTTP download
    ├── parser.js         HTML to { title, text, links }
    ├── robots.js         robots.txt rules and cache
    ├── models/
    │   └── Page.js       Mongoose schema
    └── utils/
        └── normalizeUrl.js
```

Rule of thumb: `src/` holds core modules, `models/` holds database schemas, `utils/` holds small pure helpers.

## 6. Getting started

**Prerequisites:** Node.js 20+, a running MongoDB (local `mongod` or Atlas).

```powershell
npm install
```

Create `.env` in the project root:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/mini-search
PORT=3000
SEED_URL=https://quotes.toscrape.com
MAX_PAGES=50
MAX_DEPTH=3
DELAY_MS=1000
```

Run:

```powershell
npm start
```

Use `127.0.0.1` rather than `localhost`: Node 18+ can resolve `localhost` to IPv6 (`::1`) and fail to connect.

### Configuration

| Variable | Meaning |
|---|---|
| `MONGO_URI` | MongoDB connection string |
| `SEED_URL` | First URL to crawl; its hostname is the only allowed domain |
| `MAX_PAGES` | Maximum pages crawled per run |
| `MAX_DEPTH` | Maximum link hops from the seed |
| `DELAY_MS` | Minimum wait between requests (robots Crawl-delay wins if larger) |
| `PORT` | Reserved for the search API in Phase 3 |

### Verify in mongosh (type one line at a time)

```js
use mini-search
db.pages.countDocuments({ status: 'done' })
db.pages.find({ status: 'done' }, { url: 1, title: 1, depth: 1 }).limit(5)
db.pages.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
db.pages.getIndexes()
```

Reset everything with `db.pages.deleteMany({})`. Re-running `npm start` resumes from the queued pages.

## 7. Module reference

| Module | Exports | Responsibility |
|---|---|---|
| `index.js` | none (script) | Load config, connect, reset stuck `crawling` pages, enqueue seed, run crawl, print status summary, disconnect |
| `db.js` | `connectDB(uri)` | Connect Mongoose to MongoDB |
| `models/Page.js` | `Page` model | Schema with unique `url`, indexed `status` and `domain`, timestamps |
| `crawler.js` | `enqueue(url, depth)`, `crawl(opts)` | Upsert URLs into the frontier; atomic claim; the crawl loop with retries and rate limiting |
| `robots.js` | `isAllowed(url)`, `getCrawlDelayMs(url)`, `USER_AGENT` | Download, cache and interpret robots.txt |
| `fetcher.js` | `fetchHtml(url)` | GET with timeout, redirects, status and content-type checks |
| `parser.js` | `parseHtml(html)` | Extract links first, then strip boilerplate and return title and text |
| `utils/normalizeUrl.js` | `normalizeUrl(raw, base)` | Canonicalize URLs or return `null` for unusable ones |

## 8. Core concepts

- **Web crawler:** a program that starts from seed URLs, downloads pages, extracts links and follows them. It is the data-collection stage of a search engine.
- **robots.txt:** a text file at a site's root (`/robots.txt`) in which the owner tells bots which paths they may crawl (`Disallow`), which bot a rule applies to (`User-agent`), and how fast to go (`Crawl-delay`). It is a convention, not security: polite bots obey it, malicious ones ignore it. A missing file is treated as allow-all. It controls crawling, not indexing.
- **User-Agent:** the header that identifies the bot (`LearnBot/0.1 (student project)`). Being honest lets site owners contact or block you, and robots.txt rules match against it.
- **Politeness:** obey robots.txt, identify yourself, wait between requests, use timeouts, limit retries.
- **URL frontier:** the set of discovered-but-not-yet-crawled URLs. Here: documents with `status: 'queued'`.
- **BFS:** crawl all depth-1 pages before depth-2. Implemented by sorting the claim query by `depth` then `createdAt`. It reaches important shallow pages first and avoids infinite deep branches.
- **URL normalization:** make variants of one URL identical (`/page`, `/page/`, `/page#top`) so it is stored once.
- **Idempotency:** doing an operation twice has the same effect as once. Enqueuing a URL twice is harmless.
- **Atomic operation:** completes entirely or not at all, with nothing interleaving. `findOneAndUpdate` is atomic per document.
- **Inverted index (Phase 2):** a map from each term to the list of documents containing it, like the index at the back of a book.

## 9. APIs and libraries used

**Node.js and JavaScript built-ins**

| API | Used for |
|---|---|
| `fetch` | HTTP requests for pages and robots.txt |
| `AbortSignal.timeout(ms)` | Abort slow requests |
| `URL`, `URLSearchParams` | Parse, resolve and clean URLs |
| `Map` | In-memory robots.txt cache per origin |
| `Set` | De-duplicate links on a page |
| `Promise`, `setTimeout` | The `sleep()` delay |
| `async/await`, `try/catch` | Async flow and error handling |
| `RegExp` | File-extension filter, whitespace collapsing |
| `process.env` | Read configuration |
| ES modules, top-level `await` | Enabled by `"type": "module"` |

**Libraries**

| Library | Used for |
|---|---|
| `mongoose` | Schema, model, `updateOne`, `findOneAndUpdate`, `updateMany`, `aggregate`, `save` |
| `cheerio` | jQuery-style HTML parsing (does not execute JavaScript) |
| `robots-parser` | `isAllowed`, `getCrawlDelay` |
| `dotenv` | Load `.env` into `process.env` |

**MongoDB features:** `$set`, `$setOnInsert`, `upsert`, `$group`, `$sum`, unique index, regular indexes, `timestamps`, `returnDocument: 'after'` (Mongoose 9 replacement for the deprecated `new: true`).

## 10. Design decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| Queue stored in MongoDB | Persistent, resumable, shareable between workers, inspectable | Slower than memory; not a purpose-built queue (production: Redis/BullMQ or Kafka) |
| Unique index on `url` | DB-enforced visited set; prevents duplicates and loops | Index consumes RAM and write cost |
| Atomic `findOneAndUpdate` claim | No two workers get the same page | One status write per page |
| BFS ordering | Important shallow pages first | Needs an index on `status`, `depth` for speed at scale |
| `$setOnInsert` upsert | Re-discovered links never reset finished pages | None significant |
| Timeouts + limited retries | One bad server cannot stall the crawler | Some transient failures are given up on |
| Cheerio, no headless browser | Fast and light | Cannot see JavaScript-rendered content |
| Frontier and content in one collection | Simple for learning | Collection grows heavy; split at scale |

## 11. System design interview toolkit

### 11.1 Framework for any design question

1. **Clarify requirements:** functional (crawl, index, search, rank), non-functional (scale, freshness, latency, politeness), and what is out of scope.
2. **Estimate scale:** pages, size, crawl rate, query rate, storage.
3. **Define APIs:** `POST /crawl`, `GET /search?q=&page=`.
4. **Draw the high-level design:** diagram 4.1.
5. **Deep dive** the two or three hard parts: frontier, dedupe, index sharding.
6. **Identify bottlenecks and failure modes,** then state trade-offs.

### 11.2 Back-of-envelope example (illustrative assumptions)

- 1 billion pages x 100 KB average = about 100 TB raw HTML.
- Re-crawl every 30 days: 1e9 / 2.6e6 seconds = about 390 pages/second, about 39 MB/s (roughly 310 Mbit/s).
- With a 1 request/second politeness limit per domain, 390 pages/second means at least about 390 domains crawled in parallel.
- 100 million searches/day = about 1,160 queries/second average; plan for about 3x at peak.
- **This project:** 1 worker at 1 request/second needs about 28 hours for 100,000 pages. That is the motivation for Phase 5 workers.

### 11.3 Deep dives interviewers ask

| Topic | Answer |
|---|---|
| URL frontier at scale | Priority queues (importance) plus per-domain politeness queues, in the style of the Mercator crawler. One worker owns each domain's rate limit. |
| Visited set | Unique index here; Bloom filter or sharded key-value store at billions of URLs. |
| Duplicate content | Hash of text (SHA-256) for exact duplicates; SimHash for near-duplicates. |
| Freshness | Recrawl scheduling by change frequency; conditional requests (`ETag`, `If-Modified-Since`); `sitemap.xml`. |
| Crawler traps | Depth limit, URL length limit, normalization, per-domain page cap. |
| DNS | Cache lookups; DNS resolution can dominate crawl latency. |
| Index sharding | By document (each shard answers every query, results merged) or by term (fewer shards touched per query, but hot terms). |
| Query latency | Cache popular queries in Redis, replicate index shards, early termination on top-k. |
| Ranking | BM25 for text relevance, PageRank for link authority, combined as a weighted score. |
| Failure handling | Retries with backoff, crash recovery of `crawling` pages, dead-letter for repeated failures. |

## 12. Interview Q&A

**Why does `url` have a unique index?**
It guarantees a URL exists only once, whatever the code does. That prevents duplicate work and infinite loops (A links to B, B links back to A), and it acts as the visited set. The database enforces it even with concurrent workers, and the index makes lookups fast.

**Why claim pages with `findOneAndUpdate` instead of `find` then `save`?**
There is a gap between reading and writing. Two workers could read the same queued page before either marks it `crawling`, and both would crawl it (a race condition). `findOneAndUpdate` finds and updates atomically in one operation, so only one worker gets each page.

**Why store the queue in MongoDB, not a JavaScript array?**
An array disappears on crash or restart, cannot be shared between worker processes, and grows in RAM. A database queue is persistent, resumable, shareable and inspectable. The trade-off is speed; production would use Redis/BullMQ.

**How does the crawler avoid infinite loops?**
Unique index on `url`, URL normalization so variants collapse to one URL, and `MAX_DEPTH` / `MAX_PAGES` limits.

**What does `$setOnInsert` do?**
It sets fields only when an upsert creates a new document. Re-discovering a link never resets a finished page back to `queued`.

**How is the crawler polite?**
It obeys robots.txt and Crawl-delay, sends an honest User-Agent, waits between requests, uses timeouts, limits retries, and stays on the allowed domain.

**What if the crawler crashes mid-run?**
Pages left in `crawling` are reset to `queued` at startup with `updateMany`. Finished pages are already saved.

**Why BFS and not DFS?**
BFS reaches shallow, usually more important pages first and gives balanced coverage. DFS can get stuck in deep or infinite branches.

**Why extract links before removing nav and footer?**
Navigation holds links worth following, but its text would pollute the search index.

**Why check `content-type`?**
Only HTML is useful to parse; images, PDFs and binaries waste bandwidth.

**Why cache robots.txt?**
One download per site is enough; fetching it before every page would double the requests.

**Crawling vs indexing vs ranking?**
Crawling collects pages. Indexing builds the inverted index for fast lookup. Ranking orders matches by relevance.

**Why not Puppeteer?**
Cheerio only parses server-returned HTML, which is fast and light. JavaScript-rendered sites need a headless browser, which is slower and heavier. It is a possible extension.

**How would you scale it?**
Multiple workers claiming pages atomically, a Redis/BullMQ frontier, sharding by domain so one worker owns each domain's rate limit, per-domain throttling, and a Bloom filter for the visited set.

**What was the Mongoose 9 warning?**
The `new: true` option of `findOneAndUpdate` was renamed `returnDocument: 'after'`. Both return the updated document.

## 13. Known limitations

- Single sequential worker: slow but polite.
- One global delay rather than per-domain.
- robots.txt cache never expires; a robots-blocked page skips the delay.
- No duplicate-content detection yet (stretch goal: `contentHash`).
- No JavaScript rendering, no `sitemap.xml`, no recrawl scheduling or conditional requests.
- Frontier and page content share one collection.

## 14. Learning checklist

- [x] Set up Node (ES modules), MongoDB and Mongoose
- [x] Built a URL frontier with a unique index
- [x] Implemented robots.txt, User-Agent, delay, timeouts and retries
- [x] Normalized and de-duplicated URLs
- [x] Crawled 50 pages and verified them in mongosh
- [x] Tested stop and resume
- [ ] Add `contentHash` duplicate detection (optional)
- [ ] Phase 2: tokenizer, stopwords, stemming, inverted index
