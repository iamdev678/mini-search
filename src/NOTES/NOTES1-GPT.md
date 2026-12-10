# Mini Search Engine — Technical Documentation

> **Project:** Mini Search Engine  
> **Current milestone:** Phase 1 — Web Crawler  
> **Runtime:** Node.js 20+ (ES modules)  
> **Database:** MongoDB with Mongoose  
> **Status recorded in the original notes:** Phase 1 complete; Phase 2 is next.
>
> This document separates **implemented behavior** from **planned architecture**. A diagram or section marked *planned* describes a future design, not a feature that should be claimed as complete in an interview.

---

## Table of contents

1. [Project overview](#1-project-overview)
2. [Goals and roadmap](#2-goals-and-roadmap)
3. [Technology stack](#3-technology-stack)
4. [System architecture](#4-system-architecture)
5. [Project structure](#5-project-structure)
6. [Getting started](#6-getting-started)
7. [Crawler lifecycle](#7-crawler-lifecycle)
8. [Module reference](#8-module-reference)
9. [Core concepts](#9-core-concepts)
10. [Data model and MongoDB design](#10-data-model-and-mongodb-design)
11. [Robots.txt, sitemap discovery, and crawler politeness](#11-robotstxt-sitemap-discovery-and-crawler-politeness)
12. [Failure handling and recovery](#12-failure-handling-and-recovery)
13. [APIs and libraries](#13-apis-and-libraries)
14. [Design decisions and trade-offs](#14-design-decisions-and-trade-offs)
15. [Phase 2: text processing and inverted index](#15-phase-2-text-processing-and-inverted-index)
16. [Phase 3: query processing and ranking](#16-phase-3-query-processing-and-ranking)
17. [System-design interview toolkit](#17-system-design-interview-toolkit)
18. [Interview questions and answers](#18-interview-questions-and-answers)
19. [Known limitations and engineering improvements](#19-known-limitations-and-engineering-improvements)
20. [Learning and implementation checklist](#20-learning-and-implementation-checklist)

---

# 1. Project overview

## 1.1 What are we building?

The Mini Search Engine is a learning project that recreates the main stages of a search engine on a smaller scale.

A search engine does more than accept a query and return links. It first discovers pages, downloads and processes their content, builds a searchable representation, and then retrieves and ranks relevant documents.

The project is being developed in phases:

- **Phase 1 — Crawling:** discover URLs, fetch pages, extract content and links, and persist crawl state.
- **Phase 2 — Indexing:** tokenize page text and build an inverted index.
- **Phase 3 — Searching:** process user queries, retrieve matching documents and rank results.
- **Phase 4 — Link analysis:** represent links as a graph and calculate PageRank.
- **Phase 5 — Scaling and operations:** introduce workers, distributed queues, monitoring and deployment improvements.

## 1.2 What Phase 1 does

The crawler starts with a seed URL and repeatedly:

1. Finds the next URL in the persistent frontier.
2. Claims that URL so another worker cannot claim the same queued record at the same time.
3. Checks the site's `robots.txt` rules.
4. Downloads the page over HTTP.
5. Parses the returned HTML.
6. Extracts the title, readable text and outgoing links.
7. Normalizes and de-duplicates discovered URLs.
8. Saves the crawled page and updates its status.
9. Adds eligible, newly discovered links to the frontier.
10. Continues until the queue is empty or a configured limit is reached.

MongoDB stores both the crawl frontier and page records. This makes the crawl resumable: the crawler does not have to rebuild its entire queue from memory after a process restart.

## 1.3 Current recorded result

The original project notes record this first run:

| Metric | Recorded result |
|---|---:|
| Pages completed | 50 |
| URLs still queued | 146 |
| Stop condition | `MAX_PAGES` |

The test target was `https://quotes.toscrape.com`, a practice website intended for scraping exercises.

These figures describe the run recorded in the original notes. They are not live database statistics.

## 1.4 What this project is — and is not

**It is:**

- A small, persistent web crawler.
- A practical demonstration of URL discovery, crawling, parsing and storage.
- A foundation for learning indexing, retrieval and ranking.
- A system-design exercise involving queues, de-duplication, concurrency and fault recovery.

**It is not yet:**

- A complete general-purpose search engine.
- A distributed crawler.
- A production-scale Google replacement.
- A crawler that renders JavaScript-heavy pages.
- A search service with a completed inverted index and ranking pipeline.

---

# 2. Goals and roadmap

| Phase | Main goal | Status in original notes |
|---|---|---|
| 1 | URL frontier, robots rules, fetching, parsing and page storage | Complete |
| 2 | Tokenization, normalization and inverted index | Next |
| 3 | Query processing, retrieval, ranking, snippets and autocomplete | Planned |
| 4 | Link graph and PageRank | Planned |
| 5 | Multiple workers, distributed queue, monitoring and deployment | Planned |

## 2.1 Phase boundaries

It is useful to keep the boundaries explicit:

- Phase 1 produces **crawled documents**.
- Phase 2 turns those documents into a **search index**.
- Phase 3 turns a user query into **ranked search results**.
- Phase 4 adds a signal based on **the link structure of the web**.
- Phase 5 improves the system's **throughput, reliability and operability**.

Do not describe Phase 2–5 as implemented until the corresponding code exists and has been tested.

---

# 3. Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Runtime | Node.js 20+ | Runs the crawler and application code |
| Language/module system | JavaScript ES modules | Organizes application code with `import` and `export` |
| Database | MongoDB | Stores URLs, crawl state and page content |
| ODM | Mongoose | Defines schemas and provides database operations |
| HTML/XML parsing | Cheerio | Parses downloaded markup and selects elements |
| Robots rules | `robots-parser` | Interprets `robots.txt` directives |
| HTTP | Built-in `fetch` | Downloads robots files and web pages |
| Configuration | `dotenv` | Loads local environment variables |

## 3.1 Why these tools?

- **Node.js:** supports asynchronous network I/O, which suits a crawler that spends much of its time waiting for HTTP responses.
- **MongoDB:** makes it straightforward to store page documents and query crawl states.
- **Mongoose:** provides a schema/model layer over MongoDB.
- **Cheerio:** provides jQuery-like selectors for parsing HTML without launching a browser.
- **robots-parser:** avoids writing a robots.txt parser from scratch.
- **fetch:** is built into modern Node.js, so a separate HTTP library is not required for basic requests.
- **dotenv:** keeps local configuration outside source code.

---

# 4. System architecture

This section contains both the architecture of the current crawler and the longer-term search-engine design.

## 4.1 Full search-engine architecture — target design

> **Status: planned architecture.** Phase 1 currently implements the crawler and page-storage portion. Indexing, searching, ranking and PageRank are later phases.

```mermaid
flowchart LR
    Seeds["Seed URLs"] --> Frontier[("URL Frontier")]
    Frontier --> Workers["Crawler Worker(s)"]
    Workers --> Robots["robots.txt Rules + Cache"]
    Workers --> Fetcher["HTTP Fetcher"]
    Fetcher <--> Web(("External Web"))
    Workers --> Parser["HTML Parser"]
    Parser --> Frontier
    Parser --> PageStore[("Page Store")]
    PageStore --> Indexer["Text Indexer"]
    Indexer --> InvertedIndex[("Inverted Index")]
    PageStore --> LinkGraph[("Link Graph")]
    LinkGraph --> PageRank["PageRank Job"]
    PageRank --> RankingData[("Ranking Signals")]
    User["User"] --> SearchAPI["Search API"]
    SearchAPI --> QueryProcessor["Query Processor"]
    QueryProcessor --> InvertedIndex
    QueryProcessor --> Ranker["Ranking Engine"]
    RankingData --> Ranker
    Ranker --> SearchAPI
    SearchAPI --> Results["Ranked Results"]
```

### How to explain this diagram

1. Seed URLs enter the URL frontier.
2. Crawler workers claim URLs and check the relevant robots rules.
3. The fetcher downloads permitted pages.
4. The parser extracts page text and outgoing links.
5. New links return to the frontier; page content is saved in the page store.
6. The indexer converts stored page text into an inverted index.
7. A separate link-analysis process can calculate PageRank from the link graph.
8. The search API processes a user's query, retrieves candidate documents and ranks them.

The crawler and search engine are related but distinct subsystems. Crawling creates the source data; indexing and retrieval make that data searchable.

## 4.2 Phase 1 component architecture

> **Status: based on the module layout in the original notes.**

```mermaid
flowchart TD
    ENV[".env configuration"] --> Entry["src/index.js"]
    Entry --> DB["db.js: connectDB"]
    Entry --> Crawler["crawler.js: enqueue and crawl"]
    Crawler --> Robots["robots.js: robots rules"]
    Crawler --> Fetcher["fetcher.js: fetchHtml"]
    Crawler --> Parser["parser.js: parseHtml"]
    Crawler --> Normalize["utils/normalizeUrl.js"]
    Crawler --> PageModel["models/Page.js"]
    DB --> Mongo[("MongoDB")]
    PageModel --> Mongo
    Crawler <--> Mongo
```

### Module responsibilities

- `index.js` is the entry point and orchestrates startup and shutdown.
- `db.js` establishes the MongoDB connection.
- `crawler.js` manages the frontier and the crawl loop.
- `robots.js` fetches, caches and interprets robots.txt rules.
- `fetcher.js` downloads web pages and checks the response.
- `parser.js` extracts useful information from HTML.
- `normalizeUrl.js` converts discovered links into consistent URLs.
- `Page.js` defines the MongoDB document structure.

## 4.3 One crawl iteration

```mermaid
flowchart TD
    A["Claim next queued URL"] --> B{"Queue empty or page limit reached?"}
    B -->|Yes| STOP["Stop and report summary"]
    B -->|No| C["Check robots.txt permission"]
    C --> D{"Allowed?"}
    D -->|No| BLOCK["Mark or record as blocked/failed according to implementation"]
    D -->|Yes| E["Fetch page"]
    E --> F{"Fetch successful and usable HTML?"}
    F -->|No| RETRY["Apply retry policy"]
    F -->|Yes| G["Parse title, text and links"]
    G --> H["Normalize and de-duplicate links"]
    H --> I["Save page as done"]
    I --> J{"Depth below MAX_DEPTH?"}
    J -->|Yes| K["Enqueue eligible discovered links"]
    J -->|No| L["Do not expand this page"]
    K --> M["Apply crawl delay"]
    L --> M
    RETRY --> M
    BLOCK --> M
    M --> A
```

This diagram expresses the logical flow. Exact status names and the order of delay handling should be checked against the current implementation when code changes.

## 4.4 Sequence diagram: one page

```mermaid
sequenceDiagram
    participant Main as index.js
    participant C as crawler.js
    participant DB as MongoDB
    participant R as robots.js
    participant F as fetcher.js
    participant P as parser.js

    Main->>DB: Connect and prepare crawl state
    Main->>C: Enqueue seed and start crawl
    C->>DB: Atomically claim queued URL
    DB-->>C: Claimed page record
    C->>R: isAllowed(url)
    R-->>C: Allowed / disallowed
    alt URL is allowed
        C->>F: fetchHtml(url)
        F-->>C: HTML response and metadata
        C->>P: parseHtml(html)
        P-->>C: title, text, links
        C->>C: Normalize and de-duplicate links
        C->>DB: Save page as done
        C->>DB: Upsert discovered URLs
    else URL is disallowed
        C->>DB: Record blocked/failed state
    end
    C->>R: getCrawlDelayMs(url)
    R-->>C: Delay or no site-specific delay
    C->>C: Wait before next request as required
```

## 4.5 Page lifecycle state machine

```mermaid
stateDiagram-v2
    [*] --> queued: URL discovered
    queued --> crawling: Worker claims URL
    crawling --> done: Fetch and parse succeed
    crawling --> queued: Retryable error
    crawling --> failed: Retry limit reached
    crawling --> failed: Disallowed by robots policy
    crawling --> queued: Startup recovery after interrupted run
    done --> [*]
    failed --> [*]
```

**Interpretation:**

- `queued`: waiting to be crawled.
- `crawling`: currently claimed by a worker.
- `done`: fetched, parsed and saved successfully.
- `failed`: not completed under the current retry/policy rules.

A production system may use additional states such as `blocked`, `retry_wait`, `gone` or `unsupported_content`. The original notes use a smaller state set.

## 4.6 URL discovery and de-duplication workflow

```mermaid
flowchart TD
    HTML["Downloaded HTML"] --> Extract["Extract href values"]
    Extract --> Resolve["Resolve relative URLs against page URL"]
    Resolve --> Parse["Parse URL"]
    Parse --> Filter["Apply scheme, domain and file filters"]
    Filter --> Canonical["Normalize URL"]
    Canonical --> Seen{"Already present?"}
    Seen -->|Yes| Skip["Skip duplicate"]
    Seen -->|No| Upsert["Insert into frontier as queued"]
```

Why this matters:

A page can link to the same destination in multiple ways. Without normalization and de-duplication, the crawler can waste requests revisiting equivalent URLs or follow loops.

## 4.7 Data model relationship

The current Phase 1 notes describe one `Page` collection that stores both frontier state and crawled page content.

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

The `url` field is unique. Other fields track the page's crawl lifecycle and extracted content.

## 4.8 Future indexing data model

> **Status: planned for Phase 2.** This is a conceptual model, not a claim that these collections already exist.

```mermaid
erDiagram
    PAGE ||--o{ POSTING : "has term occurrences"
    TERM ||--o{ POSTING : "appears in"
    PAGE {
        objectId _id
        string url
        string title
        string text
    }
    TERM {
        objectId _id
        string term
        int documentFrequency
    }
    POSTING {
        objectId termId
        objectId pageId
        int termFrequency
        string positions
    }
```

A term's postings identify the documents in which it appears. The posting can also store term frequency and token positions.

## 4.9 Future scaling architecture

> **Status: Phase 5 idea.** The current crawler is recorded as a single sequential worker.

```mermaid
flowchart TD
    Seeds["Seed URLs"] --> Queue[("Persistent Frontier / Queue")]
    Queue --> Scheduler["Scheduler and Domain Dispatcher"]
    Scheduler --> W1["Worker 1"]
    Scheduler --> W2["Worker 2"]
    Scheduler --> WN["Worker N"]
    W1 --> Rate["Per-domain politeness controls"]
    W2 --> Rate
    WN --> Rate
    Rate <--> Web(("External Web"))
    W1 --> Store[("Page Store")]
    W2 --> Store
    WN --> Store
    Store --> Metrics["Metrics and monitoring"]
```

At larger scale, the queue may move to Redis with BullMQ or another queueing system. Workers can process independent URLs, while a scheduler enforces per-domain limits so that parallelism does not become excessive traffic to one site.

---

# 5. Project structure

The structure recorded in the original notes is:

```text
mini-search/
├── .env
├── .gitignore
├── package.json
├── NOTES.md
└── src/
    ├── index.js              # Entry point / orchestrator
    ├── db.js                 # MongoDB connection
    ├── crawler.js            # Frontier + crawl loop
    ├── fetcher.js             # HTTP download
    ├── parser.js              # HTML -> title, text, links
    ├── robots.js              # robots.txt rules and cache
    ├── models/
    │   └── Page.js            # Mongoose Page schema
    └── utils/
        └── normalizeUrl.js    # URL normalization
```

### Organization principle

- `src/` contains application modules.
- `models/` contains database schemas and models.
- `utils/` contains reusable helper functions.
- `index.js` coordinates modules; it should not become the place where all crawler logic lives.

As the project grows, possible additions include `services/`, `queues/`, `indexer/`, `search/`, `tests/` and `config/`. Add them when there is a real responsibility to separate, rather than creating empty folders prematurely.

---

# 6. Getting started

## 6.1 Prerequisites

- Node.js 20 or later.
- MongoDB running locally or an accessible MongoDB Atlas cluster.
- npm.

## 6.2 Install dependencies

From the project root:

```powershell
npm install
```

## 6.3 Environment configuration

Create a `.env` file in the project root:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/mini-search
PORT=3000
SEED_URL=https://quotes.toscrape.com
MAX_PAGES=50
MAX_DEPTH=3
DELAY_MS=1000
```

Do not commit `.env` or database credentials to a public repository.

## 6.4 Run the project

```powershell
npm start
```

The `PORT` setting is reserved for a future search API in the original project notes; Phase 1 is a crawler rather than a web search server.

## 6.5 Configuration reference

| Variable | Meaning |
|---|---|
| `MONGO_URI` | MongoDB connection string |
| `SEED_URL` | Initial URL; the original design uses its hostname as the allowed crawl domain |
| `MAX_PAGES` | Maximum number of pages to process in a run |
| `MAX_DEPTH` | Maximum link depth from the seed |
| `DELAY_MS` | Configured minimum delay between requests |
| `PORT` | Reserved for a future search API |

The original notes state that a robots crawl delay takes precedence when it is larger than `DELAY_MS`. Verify the exact comparison in the current crawler code if that behavior is changed.

## 6.6 Inspect the database with mongosh

Run these commands one at a time:

```javascript
use mini-search

db.pages.countDocuments({ status: 'done' })

db.pages.find(
  { status: 'done' },
  { url: 1, title: 1, depth: 1 }
).limit(5)

db.pages.aggregate([
  { $group: { _id: '$status', count: { $sum: 1 } } }
])

db.pages.getIndexes()
```

To delete all crawl records and start from a clean database:

```javascript
db.pages.deleteMany({})
```

**Warning:** This permanently removes the page/frontier records in that collection. Use it only when you intentionally want a fresh crawl.

---

# 7. Crawler lifecycle

## 7.1 Seed URL

A seed URL is the starting point of a crawl. The crawler does not need to know every page in advance; it discovers more URLs by following links.

Example:

```text
https://quotes.toscrape.com
```

The seed is inserted into the frontier with an initial depth, normally `0`.

## 7.2 URL frontier

The URL frontier is the collection of URLs waiting to be visited.

In this project, the original design stores frontier entries in MongoDB `pages` documents with:

```javascript
{
  url: "https://example.com/article",
  status: "queued",
  depth: 1
}
```

The frontier is not just a list. It is persistent crawl state: a URL can be waiting, currently being processed, completed or failed.

## 7.3 Claiming a URL

A worker must claim a URL before fetching it.

A non-atomic approach would be:

1. Find a queued record.
2. Mark it as crawling.

Two workers could both read the same record before either updates it. This is a race condition.

The project uses `findOneAndUpdate` to select and update a queued record as one atomic database operation. This prevents two workers from successfully claiming the same queued document at the same time, assuming the query and update are designed correctly.

## 7.4 Breadth-first search (BFS)

The original design orders claims by:

1. `depth`
2. `createdAt`

This approximates breadth-first search (BFS): shallower pages are processed before deeper pages, with older queued entries preferred within a depth.

Example:

```text
Depth 0: Seed
   |
   +-- Depth 1: A, B, C
             |
             +-- Depth 2: D, E, F
```

BFS gives broad coverage near the seed before going deeper. It does not guarantee that shallow pages are more valuable; it is a useful crawl-ordering strategy for this learning project.

## 7.5 Crawl depth

Depth measures how many discovered-link hops separate a page from the seed.

- Seed URL: depth `0`
- Link found on seed: depth `1`
- Link found on a depth-1 page: depth `2`

`MAX_DEPTH` prevents the crawler from following links indefinitely into deeper parts of a site.

## 7.6 URL normalization

Different URL strings can identify the same or equivalent resource. Normalization reduces avoidable duplicates.

Examples of possible cleanup:

- Remove a fragment such as `#section`.
- Resolve relative links against the page that contained them.
- Normalize host casing.
- Remove default ports where appropriate.
- Apply a deliberate trailing-slash policy.

Be careful with query parameters: removing or reordering them blindly can change the resource being requested. URL normalization should preserve meaningful URL semantics.

## 7.7 Same-domain restriction

The original design uses the seed URL's hostname as the crawl boundary. This keeps the practice crawler focused and avoids unexpectedly traversing the entire web.

A production crawler may support a configurable allowlist of domains and explicit subdomain policy. `example.com` and `blog.example.com` should not automatically be treated as equivalent unless the crawler's policy says so.

---

# 8. Module reference

| Module | Exports / main role | Responsibility |
|---|---|---|
| `index.js` | Application entry point | Load config, connect, prepare crawl state, enqueue seed, run crawler, report summary and disconnect |
| `db.js` | `connectDB(uri)` | Connect Mongoose to MongoDB |
| `models/Page.js` | `Page` model | Define the page/frontier schema and indexes |
| `crawler.js` | `enqueue(url, depth)`, `crawl(opts)` | Add URLs, claim queued records, run the crawl loop, apply retry and delay policy |
| `robots.js` | `isAllowed(url)`, `getCrawlDelayMs(url)`, `USER_AGENT` | Fetch, cache and interpret robots.txt |
| `fetcher.js` | `fetchHtml(url)` | Download a page with timeout, redirect, status and content-type handling |
| `parser.js` | `parseHtml(html)` | Extract links, title and text |
| `utils/normalizeUrl.js` | `normalizeUrl(raw, base)` | Resolve and normalize a URL or return `null` when unusable |

## 8.1 `index.js` — application orchestration

The entry point coordinates the lifecycle:

1. Load environment variables.
2. Connect to MongoDB.
3. Recover records left in `crawling` after an interrupted run, as described in the original notes.
4. Enqueue the seed URL.
5. Start the crawler.
6. Print a status summary.
7. Disconnect from MongoDB.

The entry point should coordinate modules rather than duplicate their internal responsibilities.

## 8.2 `crawler.js` — crawl coordinator

This is the central workflow module. It coordinates:

- URL insertion into the frontier.
- Atomic claiming of queued URLs.
- Robots permission checks.
- Fetching and parsing.
- URL normalization and de-duplication.
- Page persistence and status updates.
- Retry policy, depth/page limits and delays.

It is the orchestrator of a crawl iteration; it should delegate HTTP, parsing, robots rules and URL normalization to their respective modules.

## 8.3 `robots.js` — crawling policy

The previously discussed implementation uses `robots-parser`, a `Map` cache keyed by origin, and a custom User-Agent:

```javascript
import robotsParser from 'robots-parser';

export const USER_AGENT = 'LearnBot/0.1 (student project)';
const cache = new Map(); // origin -> parsed robots rules
```

The main responsibilities are:

- Construct the origin's `/robots.txt` URL.
- Fetch the file using the crawler's User-Agent.
- Parse the text into rules.
- Cache the parsed rules for reuse.
- Answer whether a URL is allowed.
- Read the crawl delay when one is specified.

The code discussed earlier currently treats a failed request or any non-success response as an empty robots body, which effectively behaves as allow-all in that implementation. This is a simplification, not a complete failure policy. See [Section 11](#11-robotstxt-sitemap-discovery-and-crawler-politeness) for the distinction between missing files and server/network failures.

## 8.4 `fetcher.js` — HTTP boundary

The fetcher is responsible for downloading a URL, not interpreting the page's meaning.

The original module reference says it handles:

- HTTP GET.
- Request timeout.
- Redirects.
- HTTP status.
- Content-type checks.

A useful fetcher result should make response metadata available to the crawler, for example:

- Final response URL after redirects.
- HTTP status code.
- Content type.
- HTML body.

The exact return shape must match the actual `fetchHtml` implementation.

## 8.5 `parser.js` — content extraction

Cheerio parses the HTML response and exposes selectors for extracting:

- Page title.
- Main textual content (according to the parser's current extraction strategy).
- Outgoing links.

The original notes specify that links are extracted before navigation/footer boilerplate is removed. This is intentional: navigation elements may contain useful links to discover even though their text should not pollute the page's searchable content.

Cheerio parses the HTML it receives; it does **not** execute the page's JavaScript.

## 8.6 `normalizeUrl.js` — URL cleanup

The normalizer receives a raw link and a base URL.

Its responsibility is to:

- Resolve relative links.
- Parse the resulting URL safely.
- Apply the project's normalization rules.
- Reject unsupported or unusable URLs by returning `null`.

Keeping this logic in one helper makes it easier to test and avoids slightly different URL rules being applied in different parts of the crawler.

---

# 9. Core concepts

| Concept | Explanation |
|---|---|
| Web crawler | A program that starts from seed URLs, downloads pages, extracts links and follows eligible URLs |
| Search engine bot | An automated crawler operated by a search engine; a crawler can also be built for a private or educational search engine |
| `robots.txt` | A convention-based file that communicates crawler access rules for URL paths |
| User-Agent | An HTTP header identifying the client or bot making a request |
| Politeness | Responsible crawling: follow applicable rules, identify the bot, throttle requests and handle failures |
| URL frontier | The set of discovered URLs waiting to be processed |
| BFS | A traversal strategy that processes shallower levels before deeper levels |
| URL normalization | Converting URL variants into a consistent representation |
| De-duplication | Avoiding repeated processing of the same normalized URL |
| Idempotency | Repeating an operation has the same intended effect as performing it once |
| Atomic operation | A database operation that is applied as one indivisible operation |
| Race condition | A correctness problem caused by operations interleaving in an unsafe order |
| Retry | Reattempting an operation after a potentially temporary failure |
| Inverted index | A mapping from a term to the documents that contain it |
| Term frequency (TF) | Number of times a term appears in a document |
| Document frequency (DF) | Number of documents containing a term |
| Ranking | Ordering retrieved documents by relevance or other signals |

## 9.1 Crawling vs indexing vs ranking

These are three separate stages:

```mermaid
flowchart LR
    Crawl["Crawling<br/>Discover and download pages"] --> Index["Indexing<br/>Build searchable structures"]
    Index --> Rank["Retrieval and ranking<br/>Find and order results"]
```

- **Crawling:** collects the source pages.
- **Indexing:** transforms page content into data structures that support efficient lookup.
- **Ranking:** orders matching pages for a particular query.

A page can be crawled without being indexed, and a page can be indexed without being highly ranked for a particular query.

---

# 10. Data model and MongoDB design

## 10.1 Why MongoDB?

The project stores crawl state and page content as documents. MongoDB is convenient for this learning-scale design because:

- A page can be represented as one document.
- Crawl state can be updated as the page moves through the lifecycle.
- Unique and secondary indexes support common lookups.
- The frontier can survive process restarts.
- The database can be inspected directly while debugging.

## 10.2 Page document

The original notes describe these fields:

| Field | Purpose |
|---|---|
| `url` | Normalized URL; unique key |
| `domain` | Host/domain associated with the page |
| `status` | Crawl lifecycle state |
| `depth` | Link depth from the seed |
| `title` | Extracted page title |
| `text` | Extracted page text |
| `links` | Extracted outgoing links |
| `httpStatus` | HTTP response status |
| `error` | Error information, when applicable |
| `retries` | Retry count |
| `crawledAt` | Time the page was crawled |

The exact schema types and defaults should be checked in `src/models/Page.js`.

## 10.3 Why a unique URL index?

A unique index ensures that MongoDB does not store multiple documents with the same indexed URL value.

It helps with:

- Preventing duplicate frontier records.
- Avoiding repeated work for the same normalized URL.
- Making URL lookup efficient.
- Supporting safe upsert-based discovery.

The database-level constraint is stronger than relying only on a JavaScript `Set`, because it still applies across separate processes.

## 10.4 Why index `status`, `domain` and `depth`?

The crawler frequently needs to find queued pages and may order them by depth and creation time.

Indexes can make these queries faster. The actual index definitions should match the query patterns used by `crawler.js`; adding indexes without a matching query needlessly increases storage and write cost.

## 10.5 Upsert and `$setOnInsert`

An upsert updates a matching document or inserts a new one if no match exists.

`$setOnInsert` sets fields only when a new document is inserted. In the frontier, this can prevent a link that is rediscovered from resetting an already completed page back to `queued`.

Conceptually:

```javascript
{
  filter: { url },
  update: {
    $setOnInsert: {
      url,
      status: 'queued',
      depth
    }
  },
  upsert: true
}
```

This is an illustrative pattern; use the exact options and schema required by the installed Mongoose version.

## 10.6 Atomic claiming

A conceptual claim operation:

```javascript
const page = await Page.findOneAndUpdate(
  { status: 'queued' },
  { $set: { status: 'crawling' } },
  {
    sort: { depth: 1, createdAt: 1 },
    returnDocument: 'after'
  }
);
```

The important idea is not the syntax alone. It is that selection and state transition happen in one database operation.

For multiple workers, also consider leases or timestamps on `crawling` records. A process can crash after claiming a page, leaving it stuck until recovery logic detects and requeues it.

---

# 11. robots.txt, sitemap discovery, and crawler politeness

## 11.1 What is `robots.txt`?

`robots.txt` is a plain-text file generally located at the root of a website:

```text
https://example.com/robots.txt
```

It communicates crawler rules for URL paths. It is part of the Robots Exclusion Protocol.

Example:

```text
User-agent: *
Disallow: /admin/
Disallow: /private/
Allow: /public/
```

Interpretation:

- `User-agent: *` selects the general crawler group.
- `Disallow: /admin/` asks matching crawlers not to crawl paths beginning with that path.
- `Disallow: /private/` does the same for `/private/`.
- `Allow: /public/` explicitly permits that path where the parser's matching rules give it precedence.

`robots.txt` is not authentication or access control. It does not prevent a human or malicious bot from requesting a URL.

## 11.2 User-Agent matching

The crawler identifies itself with:

```javascript
export const USER_AGENT = 'LearnBot/0.1 (student project)';
```

A website can define rules for a particular crawler or for a general group:

```text
User-agent: LearnBot
Disallow: /admin/

User-agent: *
Disallow: /private/
```

The robots parser evaluates the applicable group for the supplied User-Agent. A crawler should identify itself honestly and use a contactable identity for real deployments.

## 11.3 How the current `robots.js` design works

```mermaid
flowchart TD
    Request["Crawler asks: is this URL allowed?"] --> Origin["Extract URL origin"]
    Origin --> Cache{"Origin in cache?"}
    Cache -->|Yes| Rules["Reuse parsed rules"]
    Cache -->|No| Download["Fetch origin/robots.txt"]
    Download --> Parse["Parse response with robots-parser"]
    Parse --> Store["Cache parsed rules by origin"]
    Store --> Rules
    Rules --> Check["Check URL for LearnBot"]
    Check --> Decision["Return allowed / disallowed"]
```

The cache is keyed by origin, such as `https://example.com`, so multiple pages on the same origin can reuse the same parsed robots rules.

The current code also provides `getCrawlDelayMs(url)`, which asks the parser for a delay and converts seconds to milliseconds.

## 11.4 Important robots.txt failure cases

The current implementation discussed in the conversation uses an empty body when fetching robots.txt fails or the response is not successful. That makes the parser behave like there are no restrictions. This is easy to implement, but it treats different failure conditions identically.

A more careful policy distinguishes:

| Situation | Meaning | Design consideration |
|---|---|---|
| Successful response | Robots file was retrieved | Parse and apply its rules |
| 404 / other 4xx | File is unavailable under the protocol's unavailable-file handling | Do not confuse this with a server outage |
| 5xx response | Server is temporarily unable to provide the file | Be conservative; avoid assuming unrestricted access |
| Network error / timeout | The crawler could not determine the site's policy | Retry or temporarily defer crawling |
| Malformed content | File was retrieved but has parsing issues | Apply parser behavior carefully and log the issue |

For a learning crawler, choose and document a clear policy. For a real crawler, follow the Robots Exclusion Protocol's handling of unavailable and unreachable files rather than silently treating every failure as allow-all.

Also consider:
- Cache expiration or revalidation.
- Redirects when retrieving robots.txt.
- Per-origin request coordination.
- Logging why a URL was blocked or deferred.

## 11.5 Crawl-delay

Some robots files include a directive such as:

```text
User-agent: *
Crawl-delay: 3
```

This expresses a requested delay of three seconds for the matching crawler.

The project function converts seconds to milliseconds:

```javascript
return delay ? delay * 1000 : null;
```

JavaScript timer APIs use milliseconds. A `null` result can mean that no crawl delay was supplied.

**Protocol note:** `Crawl-delay` is widely used but is not part of the core Robots Exclusion Protocol standard. Support depends on the crawler and parser. The crawler's own configured delay should still be enforced.

## 11.6 What is a sitemap?

A sitemap is a file that helps crawlers discover URLs that a site wants to make available for discovery.

A sitemap can contain URL entries:

```xml
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/page-one</loc>
  </url>
  <url>
    <loc>https://example.com/page-two</loc>
  </url>
</urlset>
```

A sitemap index can point to multiple sitemap files:

```xml
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>https://example.com/sitemap-pages.xml</loc>
  </sitemap>
  <sitemap>
    <loc>https://example.com/sitemap-products.xml</loc>
  </sitemap>
</sitemapindex>
```

## 11.7 `robots.txt` and sitemap are different

| `robots.txt` | Sitemap |
|---|---|
| Communicates crawler access rules | Lists URLs for discovery |
| Uses directives such as `User-agent`, `Allow`, `Disallow` | Uses XML URL or sitemap entries |
| Usually located at `/robots.txt` | Can have different names and locations |
| Does not guarantee a URL is absent from search results | Does not guarantee a URL will be crawled or indexed |

A robots file can advertise sitemap locations:

```text
Sitemap: https://example.com/sitemap.xml
```

A sitemap does not override a robots disallow rule.

## 11.8 Does Cheerio help with sitemaps?

Yes, Cheerio can parse XML when configured for XML mode. It does not fetch or discover sitemap files automatically.

The responsibilities are separate:

1. `fetch` downloads the sitemap.
2. Cheerio parses the XML response.
3. The crawler extracts `<loc>` values.
4. The URL normalizer validates and canonicalizes discovered URLs.
5. The frontier de-duplicates and queues eligible URLs.

Illustrative parser code:

```javascript
import * as cheerio from 'cheerio';

function extractSitemapLocations(xml) {
  const $ = cheerio.load(xml, { xmlMode: true });

  return $('url > loc')
    .map((_, element) => $(element).text().trim())
    .get();
}
```

This example handles a regular URL sitemap. A sitemap index needs a separate branch that extracts sitemap locations and fetches the referenced sitemap files. Also enforce size, count, URL and domain limits when processing untrusted sitemap data.

**Project status:** The original Phase 1 notes explicitly list sitemap processing as not implemented yet. It belongs on the future-work list until the code is added and tested.

## 11.9 Responsible crawler checklist

- Identify the crawler with a descriptive User-Agent.
- Retrieve and respect applicable robots rules.
- Use request timeouts.
- Limit retries and use backoff for temporary errors.
- Apply a delay between requests.
- Prefer per-origin rate limiting as the crawler grows.
- Avoid crawling outside the configured domain scope.
- Limit crawl depth, page count and URL length.
- Avoid repeatedly downloading the same normalized URL.
- Follow website terms and applicable law.

---

# 12. Failure handling and recovery

A crawler interacts with remote servers. Failures are expected, not exceptional edge cases.

## 12.1 Common failure categories

| Failure | Example | Possible response |
|---|---|---|
| Network timeout | Server does not respond in time | Retry with a limit and backoff |
| DNS error | Host cannot be resolved | Record error; retry only if appropriate |
| HTTP 404 | Page not found | Usually do not retry repeatedly |
| HTTP 429 | Rate limit response | Slow down and honor `Retry-After` when available |
| HTTP 5xx | Remote server failure | Retry with backoff |
| Unsupported content type | PDF, image or binary response | Skip or route to a suitable parser |
| Parse failure | Unexpected or malformed markup | Record the error and continue |
| Process crash | Worker stops during a crawl | Recover stale `crawling` records |
| Database failure | MongoDB unavailable | Stop or pause safely; do not silently lose crawl state |

## 12.2 Retry with backoff

Repeatedly retrying immediately can make a remote outage worse.

A common strategy is exponential backoff:

\[
delay_n = \min(maxDelay,\ baseDelay \times 2^n)
\]

For example, with a base delay of one second:

| Retry | Approximate delay |
|---:|---:|
| 0 | 1 second |
| 1 | 2 seconds |
| 2 | 4 seconds |
| 3 | 8 seconds |

Add jitter in distributed systems so that many workers do not retry at exactly the same time.

The original notes record a retry limit of two. The exact delay and retryable-status rules should be confirmed in the current code.

## 12.3 Crash recovery

A process may crash after changing a URL's state to `crawling` but before saving the completed page.

On startup, the original design resets stuck `crawling` records to `queued` using `updateMany`.

```mermaid
flowchart TD
    Start["Crawler starts"] --> Find["Find records still marked crawling"]
    Find --> Reset["Reset interrupted records to queued"]
    Reset --> Seed["Ensure seed URL is queued"]
    Seed --> Run["Start crawl loop"]
```

This is a simple recovery mechanism. At larger scale, use a claim timestamp or lease expiration so that the system can distinguish a genuinely active worker from a stale claim.

## 12.4 Observability

The original project prints a status summary. As the crawler grows, useful metrics include:

- URLs discovered.
- URLs queued, crawling, done and failed.
- Pages crawled per minute.
- HTTP status distribution.
- Timeout and retry counts.
- Average response time.
- Per-domain request rate.
- Robots-blocked URL count.
- Database operation latency.

These metrics help diagnose whether the bottleneck is the network, remote servers, parsing, the database or crawler scheduling.

---

# 13. APIs and libraries

## 13.1 Node.js and JavaScript APIs

| API | Use |
|---|---|
| `fetch` | HTTP requests for pages and robots.txt |
| `AbortSignal.timeout(ms)` | Abort a request after a timeout |
| `URL` | Parse and resolve URLs |
| `URLSearchParams` | Inspect or manipulate query parameters |
| `Map` | Cache parsed robots rules by origin |
| `Set` | De-duplicate links in memory |
| `Promise` | Represent asynchronous operations |
| `setTimeout` | Implement a delay |
| `async/await` | Write asynchronous code in a sequential style |
| `try/catch` | Handle rejected asynchronous operations |
| `RegExp` | Match or clean text and URL patterns |
| `process.env` | Read environment variables |
| ES modules | Organize code using `import` and `export` |

## 13.2 Libraries

| Library | Use |
|---|---|
| `mongoose` | MongoDB schema, models and database operations |
| `cheerio` | Parse HTML and XML markup |
| `robots-parser` | Interpret robots rules and crawl-delay directives |
| `dotenv` | Load `.env` configuration |

## 13.3 MongoDB and Mongoose concepts

| Concept | Why it matters |
|---|---|
| Schema | Defines the expected structure of a page document |
| Model | Provides an interface for database operations |
| Unique index | Enforces URL uniqueness |
| Secondary index | Speeds up common queries |
| `findOneAndUpdate` | Claims a queued page atomically |
| `updateMany` | Recovers multiple interrupted records |
| `updateOne` | Updates one matching record |
| `upsert` | Inserts if no matching record exists |
| `$set` | Sets fields on a document |
| `$setOnInsert` | Sets fields only on insert |
| `$group` and `$sum` | Aggregate status counts |
| `timestamps` | Automatically tracks creation/update times when enabled |

The original notes mention `returnDocument: 'after'` for Mongoose 9 when the updated document is needed from `findOneAndUpdate`.

---

# 14. Design decisions and trade-offs

| Decision | Why it was chosen | Trade-off / limitation |
|---|---|---|
| MongoDB stores the frontier | Persistent, inspectable and resumable | Not a purpose-built high-throughput queue |
| Unique index on URL | Database-enforced de-duplication | Index consumes storage and adds write cost |
| Atomic `findOneAndUpdate` claim | Prevents two workers claiming the same queued record | Adds a database write for each claim |
| BFS ordering | Broad coverage of shallow pages | May not prioritize the most important pages |
| `$setOnInsert` for discovery | Rediscovered URLs do not reset completed pages | Existing metadata may need a separate update policy |
| Timeouts and limited retries | One slow site cannot stall the crawler indefinitely | Some transient failures may remain incomplete |
| Cheerio instead of a headless browser | Fast and lightweight | Cannot execute JavaScript to reveal dynamic content |
| Frontier and page content in one collection | Simple Phase 1 design | Collection has mixed responsibilities at larger scale |
| One sequential worker | Simple to reason about and naturally limits concurrency | Low throughput |
| In-memory robots cache | Avoids fetching the same robots file for every page | Cache is lost on restart and needs an expiry policy |

## 14.1 Why not store the frontier in a JavaScript array?

An in-memory array:

- Is lost when the process exits.
- Cannot be shared safely across independent processes without additional coordination.
- Can consume large amounts of memory.
- Does not provide database-level uniqueness or durable status.

MongoDB provides persistence and inspectability. A dedicated queue becomes attractive when the system needs higher throughput and more advanced scheduling.

## 14.2 Why not use Puppeteer?

Cheerio parses the HTML returned by the server. It does not run JavaScript.

A headless browser such as Puppeteer can execute page JavaScript and expose rendered content, but it uses more CPU and memory and is more operationally complex.

Start with Cheerio for static HTML. Add browser rendering only when the target content genuinely requires it and the site's rules permit it.

## 14.3 Why separate the fetcher and parser?

They have different responsibilities:

- The fetcher handles network behavior and HTTP responses.
- The parser handles document structure and content extraction.

This separation makes each module easier to test and change. For example, the parser can be tested with saved HTML fixtures without making network requests.

## 14.4 Why is the crawler modular?

Each module owns one concern:

- `robots.js`: crawling policy.
- `fetcher.js`: network retrieval.
- `parser.js`: content extraction.
- `normalizeUrl.js`: URL consistency.
- `crawler.js`: orchestration.
- `Page.js`: persistence structure.

This reduces coupling and makes debugging more targeted.

---

# 15. Phase 2: text processing and inverted index

> **Status: planned.** This section describes the next stage of the project, not an already completed implementation.

Phase 1 stores page text. Phase 2 will make that text searchable efficiently.

## 15.1 Why an inverted index?

A naive search implementation could scan every stored page and check whether it contains the query term. That becomes expensive as the number of pages grows.

An inverted index reverses the relationship:

- A page contains many terms.
- A term points to the pages that contain it.

Example documents:

```text
D1: machine learning is useful
D2: machine learning uses data
D3: search engines use indexing
```

Possible inverted index:

```text
machine  -> D1, D2
learning -> D1, D2
useful   -> D1
uses     -> D2
data     -> D2
search   -> D3
engines  -> D3
use      -> D3
indexing -> D3
```

Now a search for `machine` can retrieve its posting list rather than scanning every page.

## 15.2 Indexing pipeline

```mermaid
flowchart TD
    PageStore[("Stored Pages")] --> Select["Select completed pages"]
    Select --> Clean["Clean and normalize text"]
    Clean --> Tokenize["Tokenization"]
    Tokenize --> Normalize["Lowercase and normalize tokens"]
    Normalize --> Stopwords["Stop-word handling"]
    Stopwords --> Stem["Optional stemming or lemmatization"]
    Stem --> TF["Calculate term frequencies"]
    TF --> Build["Build postings"]
    Build --> Index[("Inverted Index")]
```

The exact preprocessing sequence is a design choice. For example, stemming may be useful for English text but can also merge words that should remain distinct.

## 15.3 Tokenization example

Input:

```text
"Search engines help users find information."
```

Possible tokens:

```text
["search", "engines", "help", "users", "find", "information"]
```

Tokenization splits text into units that can be indexed.

## 15.4 Stop words

Stop words are common words that may contribute little to a basic keyword index, such as:

```text
the, is, a, an, and, of, to
```

Removing them can reduce index size. However, blindly removing every common word can hurt searches where the word is meaningful, so the policy should be deliberate.

## 15.5 Term frequency and document frequency

- **Term frequency (TF):** how many times a term appears in a particular document.
- **Document frequency (DF):** how many documents contain that term.

Example:

| Document | Text | `search` TF |
|---|---|---:|
| D1 | search engines index pages | 1 |
| D2 | search search results | 2 |
| D3 | crawling web pages | 0 |

If `search` appears in D1 and D2, its document frequency is `2`.

## 15.6 Positional information

A posting can store token positions as well as frequency:

```text
search -> [
  { docId: D1, tf: 1, positions: [0] },
  { docId: D2, tf: 2, positions: [0, 1] }
]
```

Positions support phrase queries and proximity matching, at the cost of extra index storage.

## 15.7 Phase 2 completion criteria

- A tokenizer produces predictable tokens.
- Text normalization is tested.
- Stop-word behavior is documented.
- Terms are associated with document IDs.
- Posting lists contain term frequency.
- Re-indexing a page does not create duplicate postings.
- Index updates are repeatable and recoverable.

---

# 16. Phase 3: query processing and ranking

> **Status: planned.**

## 16.1 Search request flow

```mermaid
flowchart LR
    User["User query"] --> API["Search API"]
    API --> Parse["Query parser"]
    Parse --> Normalize["Normalize query terms"]
    Normalize --> Retrieve["Retrieve posting lists"]
    Retrieve --> Candidates["Candidate documents"]
    Candidates --> Rank["Score and rank"]
    Rank --> Snippets["Generate snippets"]
    Snippets --> Results["Return results"]
```

## 16.2 Boolean retrieval

Boolean retrieval uses logical operators such as AND, OR and NOT.

Example:

```text
machine AND learning
```

The result is the intersection of the posting lists for `machine` and `learning`.

## 16.3 TF-IDF

TF-IDF combines:

- How often a term appears in a document.
- How rare the term is across the collection.

A common simplified IDF formula is:

\[
IDF(t) = \log\left(\frac{N}{DF(t)}\right)
\]

Where:

- \(N\) is the total number of documents.
- \(DF(t)\) is the number of documents containing term \(t\).

A common score is based on TF multiplied by IDF, with normalization choices depending on the implementation.

## 16.4 BM25

BM25 is a widely used document-ranking function. It accounts for term frequency, inverse document frequency and document length normalization.

A standard form is:

\[
score(D,Q) =
\sum_{t \in Q}
IDF(t)
\cdot
\frac{f(t,D)(k_1+1)}
{f(t,D)+k_1\left(1-b+b\frac{|D|}{avgdl}\right)}
\]

Where:

- \(f(t,D)\): frequency of term \(t\) in document \(D\).
- \(|D|\): document length.
- \(avgdl\): average document length.
- \(k_1\) and \(b\): tunable parameters.

BM25 is a planned ranking option, not part of the current Phase 1 crawler.

## 16.5 PageRank

PageRank uses the link graph to estimate the relative importance of pages.

A simplified formula is:

\[
PR(A) = \frac{1-d}{N}
+ d\sum_{T_i \rightarrow A}\frac{PR(T_i)}{C(T_i)}
\]

Where:

- \(d\) is the damping factor.
- \(N\) is the number of pages.
- \(T_i \rightarrow A\) means page \(T_i\) links to page \(A\).
- \(C(T_i)\) is the number of outgoing links from \(T_i\).

PageRank is based on link structure, not simply on how often a query term appears.

## 16.6 Combining relevance and authority

A future ranker could combine text relevance and link authority:

\[
FinalScore(D,Q) =
\alpha \cdot BM25(D,Q)
+ \beta \cdot PageRank(D)
\]

The weights \(\alpha\) and \(\beta\) must be tuned and scores may need normalization before combining them.

---

# 17. System-design interview toolkit

## 17.1 A structured approach to design questions

When asked to design a crawler or search engine:

1. **Clarify functional requirements:** crawl, index, search, rank, refresh?
2. **Clarify non-functional requirements:** scale, freshness, latency, availability, politeness?
3. **Estimate scale:** pages, average page size, crawl frequency and query volume.
4. **Define interfaces:** what enters and leaves each service?
5. **Draw the high-level architecture:** show the frontier, workers, storage, index and query path.
6. **Deep dive into hard parts:** de-duplication, scheduling, politeness, concurrency, indexing.
7. **Discuss failures:** timeouts, retries, worker crashes, database outages and duplicate content.
8. **Explain trade-offs:** justify why a simpler design is appropriate at the current scale and what would change later.

## 17.2 Back-of-the-envelope estimation

Use assumptions explicitly. The following numbers are illustrative, not measured project metrics.

### Storage

Assume:

- 1 billion pages.
- 100 KB average stored page size.

Then:

\[
1,000,000,000 \times 100KB \approx 100TB
\]

This is a rough raw-content estimate. It excludes indexes, metadata, replicas, backups and storage overhead.

### Crawl rate

Assume all 1 billion pages must be revisited every 30 days:

\[
\frac{10^9}{30 \times 24 \times 60 \times 60}
\approx 386 \text{ pages/second}
\]

That is the average global crawl rate under the assumption.

If a crawler sends no more than one request per second to a domain, it needs to distribute work across hundreds of domains to sustain that aggregate rate.

### Search traffic

Assume 100 million searches per day:

\[
\frac{100,000,000}{86,400}
\approx 1,157 \text{ queries/second}
\]

A real design should also account for peak traffic, cache hit rate, query complexity and latency objectives.

### Current learning project

The original notes estimate that one worker with a one-second delay would need about 28 hours to process 100,000 pages, ignoring variable network and processing time. This illustrates why larger crawlers use parallel workers while preserving per-domain politeness.

## 17.3 Deep-dive topics interviewers may explore

| Topic | Strong answer direction |
|---|---|
| URL frontier at scale | Priority scheduling plus per-domain queues or dispatchers |
| Visited set | Unique database index at small scale; distributed key-value store or Bloom filter as a space-saving aid at large scale |
| Duplicate content | Hashes for exact duplicates; SimHash or other similarity methods for near-duplicates |
| Freshness | Re-crawl scheduling, change frequency, `ETag`, `If-Modified-Since` and sitemap hints |
| Crawler traps | URL normalization, depth/page limits, query controls, URL length limits and per-domain caps |
| DNS | Connection reuse and DNS caching can reduce repeated lookup overhead |
| Index sharding | Document-based or term-based partitioning, each with different query and merge costs |
| Query latency | Cache popular queries, optimize postings access and retrieve top-k efficiently |
| Ranking | Combine text relevance such as BM25 with other signals such as PageRank |
| Failure handling | Bounded retries, exponential backoff, leases and recovery of stale claims |
| Politeness | Per-origin rate limits, robots rules and `Retry-After` handling |
| Observability | Crawl rate, response codes, queue size, error rate and per-domain request rate |

## 17.4 Document partitioning vs term partitioning

Two common inverted-index partitioning strategies:

**Document partitioning**
- Each shard stores the index for a subset of documents.
- A query is sent to many or all shards.
- Each shard returns local top results; the coordinator merges them.
- Simple document ownership, but query fan-out can be high.

**Term partitioning**
- Terms are assigned to different shards.
- A query can contact the shards that own its terms.
- Multi-term queries require combining information across term shards.
- Popular terms can become hotspots.

There is no universally best choice; workload, scale and operational constraints determine the trade-off.

---

# 18. Interview questions and answers

## Q1. Why does `url` have a unique index?

It guarantees that the database stores at most one document for a given indexed URL value. This prevents duplicate frontier records and repeated work, and helps break crawl loops such as A linking to B and B linking back to A. The database enforces the constraint even if multiple workers operate concurrently.

## Q2. Why use `findOneAndUpdate` instead of `find` followed by `save`?

A separate read and write creates a race window. Two workers can both read the same queued record before either marks it as crawling. An atomic `findOneAndUpdate` combines selection and state transition into one database operation, so only one worker claims that queued record.

## Q3. Why store the queue in MongoDB instead of a JavaScript array?

An in-memory array disappears when the process exits, is not naturally shared by independent workers and can grow without durable state management. MongoDB makes the frontier persistent, inspectable and resumable. The trade-off is that database operations are heavier than in-memory queue operations.

## Q4. How does the crawler avoid infinite loops?

It combines URL normalization, a unique URL index, a visited/crawl state and configured limits such as `MAX_DEPTH` and `MAX_PAGES`. Each mechanism addresses a different part of the problem.

## Q5. What does `$setOnInsert` do?

It sets values only when an upsert creates a new document. This is useful when a URL is rediscovered: the crawler can avoid resetting an already completed page to `queued`.

## Q6. How is the crawler polite?

It identifies itself with a User-Agent, checks robots.txt, observes configured delays, uses timeouts, limits retries and restricts its crawl scope. A more advanced crawler should enforce per-domain throttling and handle server rate-limit responses.

## Q7. What happens if the crawler crashes mid-run?

The original design resets records left in `crawling` to `queued` on startup. Completed records remain stored. This is a basic recovery approach; a distributed crawler would usually use leases or claim expiration to recover work safely.

## Q8. Why BFS instead of DFS?

BFS processes shallow pages before deeper pages, giving broad coverage near the seed. DFS can spend a long time following one deep branch. BFS is a useful default for this project, though a production crawler may use priority and freshness signals instead.

## Q9. Why extract links before removing navigation and footer elements?

Navigation and footer text may not be useful page content for indexing, but the links inside those elements can still lead to pages worth discovering. Extracting links first preserves those URLs.

## Q10. Why check the content type?

The crawler is designed to parse HTML. Downloading and passing images, PDFs or arbitrary binary files to an HTML parser wastes bandwidth and can cause parsing problems. A future crawler can add separate handlers for other content types.

## Q11. Crawling vs indexing vs ranking?

Crawling discovers and downloads pages. Indexing transforms page content into structures that support efficient retrieval. Ranking orders retrieved documents according to relevance and other signals.

## Q12. Why cache robots.txt?

Many pages share the same origin. Fetching the same robots file before every page would create unnecessary network requests. Caching parsed rules reduces overhead. A robust implementation should also define cache expiry and failure behavior.

## Q13. Why not use Puppeteer?

Cheerio parses server-returned markup but does not execute JavaScript. Puppeteer runs a browser and can render JavaScript-generated content, but it consumes more resources and is more complex. It is an extension for pages that genuinely require browser rendering.

## Q14. How would you scale the crawler?

Introduce multiple workers, a persistent distributed queue, atomic claims or leases, per-domain scheduling and rate limiting. Add monitoring and failure recovery. At very large scale, use a distributed visited-URL store and partition the workload by domain or another scheduling key.

## Q15. What is the purpose of a sitemap?

A sitemap helps crawlers discover URLs. It does not itself grant permission to crawl them, guarantee that they will be fetched, or guarantee that they will be indexed.

## Q16. What is the difference between `robots.txt` and a sitemap?

`robots.txt` communicates crawler access rules. A sitemap lists URLs that a site wants crawlers to discover. A sitemap does not override robots restrictions.

## Q17. Does Cheerio execute JavaScript?

No. Cheerio parses the HTML/XML string it receives. It does not run browser JavaScript, load a page like Chrome or execute client-side applications.

## Q18. What is idempotency in this project?

An operation is idempotent when repeating it has the same intended effect as performing it once. URL upserts and unique constraints help make repeated discovery of the same URL safe.

## Q19. What is a race condition in a crawler?

It occurs when concurrent workers interleave operations in a way that causes incorrect behavior. For example, two workers might both read the same queued URL and crawl it unless claiming is atomic.

## Q20. What would you improve first?

A sensible next step is to test and strengthen the existing crawler before adding complexity: verify URL normalization, robots failure handling, retry behavior, stale-claim recovery and per-origin delays. Then implement sitemap discovery or move to the planned Phase 2 index, depending on the project's learning goal.

---

# 19. Known limitations and engineering improvements

## 19.1 Limitations recorded in the original notes

- Single sequential worker: simple but slow.
- One global delay rather than a fully independent per-domain scheduler.
- Robots cache does not expire.
- A robots-blocked page may skip the normal delay path.
- No duplicate-content detection yet.
- No JavaScript rendering.
- No sitemap processing.
- No recrawl scheduling or conditional requests.
- Frontier and page content share one collection.

## 19.2 Recommended improvements, in priority order

| Priority | Improvement | Why it matters |
|---|---|---|
| High | Test robots.txt response and network failure behavior | Avoid accidentally crawling when policy could not be retrieved |
| High | Ensure delay is enforced for every request to an origin | Avoid sending bursts of requests |
| High | Add tests for URL normalization | Prevent duplicate or malformed frontier entries |
| High | Add stale-claim recovery tests | Ensure interrupted work can resume |
| Medium | Add sitemap and sitemap-index support | Improve URL discovery |
| Medium | Add `contentHash` | Detect exact duplicate page content |
| Medium | Add structured logging and crawl metrics | Make failures and bottlenecks visible |
| Medium | Add `Retry-After` and exponential backoff | Be more respectful during server throttling |
| Later | Add recrawl scheduling and conditional requests | Improve freshness without downloading unchanged pages |
| Later | Split frontier and page content collections | Separate responsibilities at larger scale |
| Later | Add multiple workers and per-domain scheduling | Improve throughput while preserving politeness |
| Later | Add indexing and search | Turn stored pages into a searchable collection |

## 19.3 Important implementation caveats

These are review points, not assertions that the current code is already wrong:

1. **Robots policy:** distinguish a missing robots file from server/network failure; document the chosen behavior.
2. **Cache lifetime:** consider an expiry or revalidation strategy for robots rules.
3. **Per-domain delays:** a global sleep is simple, but it is not enough for a multi-domain, multi-worker crawler.
4. **Redirects:** decide whether the final redirected URL must be checked against its own origin's robots rules before fetching or following further links.
5. **URL normalization:** preserve meaningful query parameters.
6. **Atomic claims:** ensure the query and update are compatible with the indexes and worker model.
7. **Retries:** distinguish transient failures from permanent errors.
8. **Content limits:** set maximum response size and acceptable content types to avoid unexpectedly large downloads.
9. **Sitemaps:** treat sitemap contents as untrusted input; validate URLs and enforce crawl scope and resource limits.

---

# 20. Learning and implementation checklist

## Phase 1 — crawler

- [x] Set up Node.js with ES modules.
- [x] Connect MongoDB through Mongoose.
- [x] Build a persistent URL frontier.
- [x] Add a unique URL index.
- [x] Implement URL normalization and de-duplication.
- [x] Implement robots.txt parsing and a User-Agent.
- [x] Add request timeout and retry handling.
- [x] Extract title, text and links with Cheerio.
- [x] Add crawl depth and page limits.
- [x] Record a 50-page crawl and verify records with mongosh.
- [x] Test stop/resume behavior, as recorded in the original notes.
- [ ] Add automated tests for crawler modules and failure cases.
- [ ] Strengthen robots.txt failure and cache-expiry behavior.
- [ ] Add per-origin rate limiting.
- [ ] Add sitemap and sitemap-index discovery.
- [ ] Add exact duplicate-content detection.

## Phase 2 — indexing

- [ ] Implement tokenizer.
- [ ] Define text normalization rules.
- [ ] Add stop-word handling.
- [ ] Evaluate stemming or lemmatization.
- [ ] Calculate term frequency and document frequency.
- [ ] Build an inverted index.
- [ ] Store token positions if phrase search is required.
- [ ] Make indexing repeatable and safe to rerun.
- [ ] Test index updates when a page changes.

## Phase 3 — search

- [ ] Implement query parsing.
- [ ] Implement Boolean retrieval.
- [ ] Implement TF-IDF scoring.
- [ ] Implement BM25.
- [ ] Add pagination.
- [ ] Generate result snippets.
- [ ] Add query caching if needed.
- [ ] Evaluate search quality with a small test set.

## Phase 4 — link analysis

- [ ] Store outgoing and incoming link relationships.
- [ ] Build a link graph.
- [ ] Implement PageRank.
- [ ] Combine link authority with text relevance.
- [ ] Compare ranking behavior before and after link signals.

## Phase 5 — scale and operations

- [ ] Add worker processes.
- [ ] Introduce a dedicated queue if MongoDB frontier throughput becomes a bottleneck.
- [ ] Implement per-domain scheduling and rate limits.
- [ ] Add leases and robust crash recovery.
- [ ] Add metrics, structured logs and dashboards.
- [ ] Containerize the application.
- [ ] Benchmark throughput, storage and query latency.

---

# Final interview summary

A concise way to explain the project:

> I built a small search-engine pipeline, starting with a persistent web crawler in Node.js. The crawler takes a seed URL, stores discovered URLs in a MongoDB-backed frontier, claims queued URLs atomically, checks robots.txt, fetches HTML, parses page content and links with Cheerio, normalizes discovered URLs and stores crawl state. I used a unique URL index to prevent duplicate work and configured depth, page and delay limits to keep the crawl bounded. The current milestone focuses on reliable crawling and resumability. The next stage is to build an inverted index, followed by query processing and ranking.

When discussing future work, be precise:

> Sitemap discovery, inverted indexing, BM25, PageRank and distributed workers are planned extensions in the documented roadmap; they should only be described as implemented after they are built and tested.

---

*Documentation note: This revision preserves the architecture, project facts, module names, configuration and design ideas in the supplied notes while expanding explanations and adding interview-oriented workflows. Where the original notes do not provide implementation details, this document labels the material as conceptual, planned or something to verify against the source code.*
