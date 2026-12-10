# Mini Search Engine — NOTES2 (Interview & Understanding Guide)

Companion to the original notes.md. This file covers **Phase 2 (indexing)**, the **problems we hit and fixed**, **diagrams for explaining the system**, and **interview Q&A**.

**Stack:** Node.js 20+ (ES modules), MongoDB + Mongoose, Cheerio, robots-parser, built-in fetch, dotenv.

---

## 1. Status (be honest in interviews)

| Phase | What | Status |
|---|---|---|
| 1 | Crawler: frontier, robots.txt, fetch, parse, store | Done |
| 2 | Tokenizer + inverted index in MongoDB | Done and verified |
| 3 | Query + ranking | Started: raw-count search works; TF-IDF scoring designed, apply and verify it before claiming it |
| 4 | Link graph + PageRank | Planned |
| 5 | Workers, distributed queue, monitoring | Planned |

**Verified numbers (after the duplicate-URL fix):** 50 pages done, 88 queued, 0 `http:` URLs, 1675 unique terms indexed.

Rule: never claim a phase as built until the code exists and has been run.

---

## 2. Diagrams

### 2.1 End-to-end pipeline (what is built vs planned)

```mermaid
flowchart LR
    A["Seed URL"] --> B["Frontier in MongoDB"]
    B --> C["Crawler loop"]
    C --> D["robots.txt check"]
    D --> E["Fetch HTML"]
    E --> F["Parse: title, text, links"]
    F --> G[("pages collection")]
    F -->|"new links"| B
    G --> H["Indexer: tokenize"]
    H --> I[("terms collection: inverted index")]
    U["User query"] --> Q["Tokenize query"]
    Q --> I
    I --> R["Score and rank"]
    R --> G
    R --> O["Ranked results"]

    classDef planned stroke-dasharray: 5 5
```

Built: everything from Seed URL to the terms collection, plus a command-line lookup. Planned: HTTP search API, PageRank, workers.

### 2.2 One crawl iteration

```mermaid
flowchart TD
    S["Claim next queued URL atomically"] --> L{"Queue empty or MAX_PAGES hit?"}
    L -->|Yes| Z["Stop and print summary"]
    L -->|No| R{"Allowed by robots.txt?"}
    R -->|No| X["Record as failed or blocked"]
    R -->|Yes| F["Fetch page"]
    F --> OK{"Usable HTML?"}
    OK -->|No| RT["Retry policy then failed"]
    OK -->|Yes| P["Parse title, text, links"]
    P --> N["Normalize and de-duplicate links"]
    N --> SV["Save page as done"]
    SV --> D{"depth below MAX_DEPTH?"}
    D -->|Yes| E["Enqueue new links as queued"]
    D -->|No| W["Do not expand"]
    E --> DL["Crawl delay"]
    W --> DL
    DL --> S
```

### 2.3 Page status lifecycle

```mermaid
stateDiagram-v2
    [*] --> queued: URL discovered
    queued --> crawling: worker claims it
    crawling --> done: fetch and parse OK
    crawling --> queued: retryable error or startup recovery
    crawling --> failed: retries exhausted or disallowed
    done --> [*]
    failed --> [*]
```

### 2.4 Index build (Phase 2)

```mermaid
sequenceDiagram
    participant B as buildIndex.js
    participant I as indexer.js
    participant P as pages
    participant T as tokenizer.js
    participant X as terms
    B->>I: buildIndex()
    I->>P: stream pages where status is done
    loop each page
        I->>T: tokenize(title + text)
        T-->>I: list of term and position
        I->>I: group positions per term, tf = count
        I->>I: append posting to in-memory map
    end
    I->>X: deleteMany (full rebuild)
    I->>X: insertMany(term, documentFrequency, postings)
    I-->>B: number of unique terms
```

### 2.5 Query flow (current lookup.js)

```mermaid
sequenceDiagram
    participant U as User
    participant L as lookup.js
    participant T as tokenizer
    participant X as terms
    participant P as pages
    U->>L: node lookup.js albert einstein
    L->>T: tokenize query
    L->>X: find terms in the query
    X-->>L: postings per term
    L->>L: sum scores per pageId
    L->>P: fetch url and title of top 5
    L-->>U: score, title, url
```

### 2.6 Inverted index shape

```mermaid
erDiagram
    PAGE {
        ObjectId _id
        string url UK
        string title
        string text
        string status
    }
    TERM {
        string term UK
        int documentFrequency
    }
    POSTING {
        ObjectId pageId
        int tf
        int[] positions
    }
    TERM ||--o{ POSTING : "embeds"
    PAGE ||--o{ POSTING : "referenced by pageId"
```

Example document in `terms`:

```json
{
  "term": "einstein",
  "documentFrequency": 4,
  "postings": [
    { "pageId": "...", "tf": 15, "positions": [3, 18, 40] }
  ]
}
```

### 2.7 Future scaling (planned, not built)

```mermaid
flowchart LR
    F["Shared frontier: queue"] --> W1["Worker 1"]
    F --> W2["Worker 2"]
    F --> W3["Worker N"]
    W1 --> S[("Page store")]
    W2 --> S
    W3 --> S
    S --> IDX["Indexer job"]
    IDX --> II[("Index shards")]
    API["Search API"] --> II
    S --> G["Link graph"]
    G --> PR["PageRank job"]
    PR --> API
```

---

## 3. Module map

| File | Job |
|---|---|
| `src/index.js` | Entry point: loads env, connects DB, seeds and runs crawler |
| `src/db.js` | `connectDB(uri)`, wraps `mongoose.connect(uri)` |
| `src/crawler.js` | Frontier handling and crawl loop |
| `src/robots.js` | Fetch, cache, interpret robots.txt |
| `src/fetcher.js` | HTTP download and response checks |
| `src/parser.js` | Cheerio: title, text, links |
| `src/utils/normalizeUrl.js` | Canonical URL form |
| `src/models/Page.js` | Mongoose schema: frontier state and page content in one collection |
| `src/models/Term.js` | Mongoose schema: term, documentFrequency, embedded postings |
| `src/tokenizer.js` | Lowercase, split on `[a-z0-9]+`, drop stopwords, keep original positions |
| `src/indexer.js` | Build the inverted index from `done` pages |
| `src/buildIndex.js` | Script: connect, build index, disconnect |
| `src/lookup.js` | Script: query the index from the command line |

### What Page.js really is
A Mongoose **schema + model** for the `pages` collection. It plays two roles:
1. **Frontier/queue:** `status`, `depth`, `retries`, `error`. `status` is indexed so "next queued URL" is fast.
2. **Page store:** `title`, `text`, `links`, `httpStatus`, `crawledAt`.

`url` has a **unique index**, which acts as the visited set: duplicates are rejected by the database itself.

---

## 4. Problems we hit, how we fixed them, what it changed

### Problem 1: Duplicate pages in search results
- **Symptom:** searching `life` returned the same score 3 to 4 times in a row, e.g. `http://.../tag/life`, `https://.../tag/life`, `https://.../tag/life/page/1`.
- **Cause:** the same page was reachable under several URLs, and `normalizeUrl` treated them as different: `http` vs `https`, and `/tag/life` vs `/tag/life/page/1`.
- **Fix:** two lines in `normalizeUrl.js`, after clearing the hash:
  ```js
  if (u.protocol === 'http:') u.protocol = 'https:';
  u.pathname = u.pathname.replace(/\/page\/1\/?$/, '') || '/';
  ```
  The existing trailing-slash removal still runs after.
- **Then:** old data was stored under the old URL forms, so we had to **clear `pages` (and `terms`), re-crawl, and rebuild the index**.
- **Result:** `http:` URLs in DB went to 0; each URL appears once in results; **index shrank from 1906 to 1675 terms** because duplicates no longer inflated it.
- **Lesson:** URL normalization is the foundation of de-duplication. Weak normalization wastes crawl budget, bloats the index, and pollutes results. Search output was the best debugging tool: repeated identical scores signal duplicate documents.
- **Trade-offs to mention:** forcing https is a shortcut that suits this practice site (a real crawler picks a scheme per domain). Stripping `/page/1` is site-specific; general solutions are `rel=canonical` tags or content hashing.

### Problem 2: `connectDB` called without the URI
- **Symptom/cause:** `db.js` defines `connectDB(uri)` and needs the URI passed in, but the new scripts called `connectDB()` with nothing, so `mongoose.connect(undefined)` would fail.
- **Fix:** `await connectDB(process.env.MONGO_URI)` (use whatever variable name `.env` has), with `import 'dotenv/config'` at the top of each script.
- **Lesson:** new entry-point scripts must load config themselves; they don't inherit `index.js` setup.

### Problem 3: Shell confusion (PowerShell vs mongosh)
- **Symptom:** `db.pages.countDocuments(...)` and `use mini-search` gave "not recognized" errors.
- **Cause:** those are **mongosh** commands, but they were typed into PowerShell.
- **Fix:** run `mongosh` first, then `use mini-search`, then the `db...` commands, then `exit`.

### Problem 4: "No results" from lookup
- **Cause:** `lookup.js` was run with no search word, so the query tokenized to nothing.
- **Fix:** pass the query: `node .\src\lookup.js life`.

---

## 5. Core concepts (explain these in your own words)

- **Inverted index:** maps term to the documents containing it (the reverse of a document-to-words list), so a query touches only the relevant terms instead of scanning every page.
- **Posting:** one entry for one document inside a term: `pageId`, `tf`, `positions`.
- **Tokenization and normalization:** lowercase, split into words, remove stopwords so "The" and "the" match and noise words don't count.
- **Positions:** keep each token's original position (even though stopwords are removed). This enables phrase search ("albert einstein" adjacent) later.
- **Term frequency (tf):** how many times a term appears in a page.
- **Document frequency (df):** how many pages contain the term. Stored on each `Term`.
- **IDF:** rare terms are more informative. `idf = ln(1 + N / df)`, where N is the number of indexed pages.
- **TF-IDF score:** `sum over query terms of (1 + ln(tf)) * idf`. The `1 + ln(tf)` damps repetition (20 mentions is not 20 times as relevant).
- **Atomic claim:** the crawler takes a queued URL with a single atomic database operation (e.g. `findOneAndUpdate` queued to crawling) so two workers can't take the same URL.
- **Politeness:** respect robots.txt and crawl-delay; don't hammer one host.

---

## 6. Design decisions and trade-offs

| Decision | Why | Downside / when to change |
|---|---|---|
| Frontier and page content in one `pages` collection | Simple; resumable crawl; one unique index for dedupe | Large text bloats the queue collection; at scale use a separate queue (Redis, Kafka, SQS) |
| MongoDB for the index | Fits the stack, no new infra | Not a purpose-built search store; at scale use Lucene-based Elasticsearch/OpenSearch or custom segments |
| Embedded postings in each `Term` | One read per term | 16 MB document limit: a very common term could overflow. Split into a `Posting` collection or shard |
| Full index rebuild each run | Simple and correct | Wasteful as the corpus grows; use incremental updates or segment merging |
| Stopword list, no stemming | Simple | "love" and "loves" are different terms; add stemming/lemmatization |
| Score summed per page, no length normalization | Easy to explain | Long pages are favored; add length normalization or BM25 |
| `https` forcing and `/page/1` stripping | Fixed duplicates quickly | Site-specific shortcuts; use canonical tags/content hashing in general |

---

## 7. Interview Q&A

**Q: Walk me through your project.**
A: A small search engine built in phases. The crawler pulls pages from a persistent MongoDB frontier, respecting robots.txt, parses with Cheerio, normalizes and de-duplicates links, and stores pages. An indexer tokenizes the page text and builds an inverted index in MongoDB: term, document frequency, and postings with term frequency and positions. A query tokenizes the same way, looks up the terms, and ranks pages. Ranking is currently count-based with TF-IDF being added; link analysis and distribution are planned.

**Q: What is an inverted index and why use it?**
A: It maps each term to the list of documents containing it. Search then reads only the posting lists for the query terms rather than scanning all documents. Lookup cost scales with the number of matching documents, not the corpus size.

**Q: How does your crawler avoid visiting the same URL twice?**
A: Two layers. URLs are normalized (resolve relative links, drop fragments and tracking params, sort query params, strip trailing slash, force https, remove `/page/1`) and a unique index on `url` makes duplicates impossible at the database level.

**Q: A bug you found and fixed?**
A: Search results showed identical scores for several URLs. Tracing it showed the same page was stored as http and https, and with and without `/page/1`. I fixed normalization, cleared and re-crawled, and the index dropped from 1906 to 1675 terms with one result per page.

**Q: How do you make the crawl resumable and crash-safe?**
A: State lives in MongoDB, not memory. Statuses are queued, crawling, done, failed. On startup, pages left in `crawling` by an interrupted run are reset to `queued`.

**Q: How do you prevent two workers taking the same URL?**
A: One atomic update that finds a queued URL and sets it to crawling in a single operation, so only one worker can win.

**Q: Explain TF-IDF.**
A: TF rewards a term appearing often in a page; IDF down-weights terms that appear in many pages. Score = sum of tf-weight times idf. "the" appears everywhere so contributes almost nothing; "einstein" is rare so contributes a lot.

**Q: Limitations of TF-IDF? What's better?**
A: No length normalization and unbounded tf growth. BM25 adds tf saturation and length normalization and is the standard baseline. Beyond that: PageRank/link signals, freshness, learning-to-rank.

**Q: How would you support phrase queries?**
A: Positions are already stored. For "albert einstein", intersect the two posting lists by page and check that the positions differ by 1.

**Q: How would you scale this to billions of pages?**
A: Distribute crawling with a shared queue and partition the frontier by host (hash of domain) so politeness is enforced per host. Separate crawling, indexing and serving. Shard the index by term or by document, replicate for availability, and use a purpose-built engine. Add Bloom filters for seen-URL checks, content hashing for near-duplicate detection, and caching for hot queries.

**Q: What are crawler traps and how do you handle them?**
A: Infinite URL spaces such as calendars or session-id parameters. Mitigate with MAX_DEPTH, MAX_PAGES, per-host caps, URL length limits and parameter filtering.

**Q: How do you keep the index fresh?**
A: Recrawl on a schedule weighted by how often a page changes (HTTP caching headers, past change history), then update index entries incrementally or in new segments that get merged.

**Q: Why Node.js for a crawler?**
A: Crawling is I/O-bound (waiting on network); Node's async I/O handles many concurrent requests well. CPU-heavy work like large-scale tokenization could move to worker threads or another language.

**Q: Why MongoDB for the index, and what are the risks?**
A: It fits the stack and keeps the project simple. Risks: the 16 MB document limit on embedded postings, no built-in relevance scoring, and less efficient posting storage than a dedicated engine.

**Q: How would you handle near-duplicate content?**
A: Hash the cleaned text (exact) or use SimHash/MinHash (near-duplicate), then keep one canonical page. Also honor `rel=canonical`.

**Q: What would you test?**
A: Unit tests for `normalizeUrl` and `tokenize` (pure functions with clear edge cases), an integration test with a small fixture site, and a check that re-running the crawl/index is idempotent.

---

## 8. Known limitations and next improvements

1. Apply and verify TF-IDF in `lookup.js`, then add length normalization or BM25.
2. Snippets in results (show the matching text, not just "Quotes to Scrape" titles).
3. Search API (Express) over the lookup logic, with a simple HTML page.
4. Stemming and a better tokenizer (non-ASCII text, apostrophes).
5. Incremental indexing instead of full rebuild.
6. Phrase queries using stored positions.
7. Tests for `normalizeUrl` and `tokenize`.
8. Phase 4: link graph and PageRank. Phase 5: multiple workers and a real queue.
9. Crawl-side gaps: no JavaScript rendering, single site tested, scheme forcing is site-specific.

---

## 9. Command cheat sheet (Windows PowerShell)

```
node .\src\index.js                       # crawl
node .\src\buildIndex.js                  # build inverted index
node .\src\lookup.js albert einstein      # search

mongosh                                   # open Mongo shell (db commands only work inside it)
use mini-search
db.pages.countDocuments({ status: 'done' })
db.pages.countDocuments({ url: /^http:/ })     # should be 0
db.terms.countDocuments()
db.pages.deleteMany({})                   # reset before a fresh crawl
db.terms.deleteMany({})
exit
```

Fresh-start order after changing crawl logic: clear `pages` and `terms`, crawl, build index, test search.
