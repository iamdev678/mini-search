# Mini Search Engine

A search engine built from scratch with Node.js and MongoDB: it crawls pages, indexes them, ranks results and serves them in a web page.

![Search results](docs/screenshot.png)

## Features
- Web crawler that respects robots.txt
- Inverted index stored in MongoDB
- BM25 ranking boosted by PageRank
- Highlighted snippets, with identical ones removed
- Express search API, web page and command line search

## How it works
```
Website -> Crawler -> pages -> Indexer  -> terms
                        |
                        +----> PageRank -> scores

Browser -> Express API -> search() -> terms + pages
```

## Tech stack
Node.js 20+ (ES modules), MongoDB, Mongoose, Cheerio, robots-parser, Express, dotenv

## Setup
You need Node.js 20+ and a MongoDB connection string.

```bash
npm install
```

Create a `.env` file in the project root:

```
MONGO_URI=your_mongodb_connection_string
```

## Run
From the project root, first run the crawler, then:

```bash
node src/buildIndex.js      # build the inverted index
node src/buildPageRank.js   # compute PageRank
node src/server.js          # open http://localhost:3000
```

Command line search: `node src/lookup.js love`

## What I learned
- `/login` ranked second in PageRank because nearly every page linked to it. Filtering sitewide links fixed it.
- The same quote on many tag pages filled the results, so identical snippets are now skipped.
- URL variants caused duplicate pages until URLs were normalized.

## Limitations
- Tested on a small crawl of quotes.toscrape.com
- Full index rebuild on every run
- No stemming; English/ASCII tokens only
- Only exact duplicate snippets are removed

## Next
Parallel crawl workers with a job queue, retries and shared rate limiting.
