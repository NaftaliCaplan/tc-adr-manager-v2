---
tc-schema-version: 1
tc-benefit: Search stays fast as notes grow, and the cache is one module that's easy to remove
tc-category: modularity
tc-conditions: Holds while searches repeat often and the cache doesn't hold stale notes
tc-signals: [reduced-change-scope]
tc-confidence: 3
---

# Cache Search Results

## Context and Problem Statement

Repeated searches hit the database every time.

## Considered Options

* In-memory cache
* No cache

## Decision Outcome

Chosen option: "In-memory cache", because most searches repeat within a minute.
