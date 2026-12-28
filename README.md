# Mini Search Engine

A search engine built from scratch with Node.js and MongoDB: it crawls pages, indexes them, ranks results and serves them in a web page.

**Live demo:** https://mini-search-qkrg.onrender.com (free hosting, so the first visit may take about a minute)

![Search results](docs/screenshot.png)

## Features
- Web crawler that respects robots.txt
- 4 parallel crawl workers with atomic page claiming, per-host rate limiting (1s), retries and stuck-page recovery
- Inverted index stored in MongoDB
- BM25 ranking boosted by PageRank
- Highlighted snippets, with identical ones removed
- Express search API with rate limiting and a `/health` check
- Web page and command line search
- Unit tests and a ranking evaluation script

## How it works
```
Website -> Crawler -> pages -> Indexer  -> terms
                        |
                        +----> PageRank -> scores

Browser -> Express API -> search() -> terms + pages
```

## Tech stack
Node.js 20.19+ (ES modules), MongoDB, Mongoose, Cheerio, robots-parser, Express, express-rate-limit, dotenv, daisyUI/Tailwind

## Setup
You need Node.js 20.19+ and a MongoDB connection string.

```bash
npm install
```

Create a `.env` file in the project root:

```
MONGO_URI=your_mongodb_connection_string
```

## Run
From the project root:

```bash
node src/crawler.js         # crawl pages
node src/buildIndex.js      # build the inverted index
node src/buildPageRank.js   # compute PageRank
npm start                   # open http://localhost:3000
```

Command line search: `node src/lookup.js love`

Tests: `npm test`

## Deployment
The app runs on Render, with the database on MongoDB Atlas. Set `MONGO_URI` as an environment variable on the host. The data is built by running the crawler and build scripts locally against Atlas.

## Evaluation
10 queries with one relevant URL each, on the 50-page test crawl (`node src/evaluate.js`). P@5 is 0.200, the maximum possible with one relevant page per query.

| PageRank weight | MRR |
|---|---|
| 0 | 0.920 |
| 0.05 | 1.000 |
| 0.1 | 0.950 |
| 0.3 | 0.770 |

The weight was tuned and measured on the same queries, so these scores are optimistic.

## What I learned
- `/login` ranked second in PageRank because nearly every page linked to it. Filtering sitewide links fixed it.
- The same quote on many tag pages filled the results, so identical snippets are now skipped.
- URL variants caused duplicate pages until URLs were normalized.

## Limitations
- Tested on a small crawl of quotes.toscrape.com
- Full index rebuild on every run
- No stemming; English/ASCII tokens only
- Only exact duplicate snippets are removed
- Only one crawler process at a time

## Next
- Hybrid search (embeddings + BM25)
- Answers with citations