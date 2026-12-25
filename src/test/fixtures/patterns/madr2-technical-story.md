# Cache Rendered Thumbnails on Disk

* Status: proposed
* Deciders: Priya Natarajan, Tomás Ortega, Lee Wong,
  Dana Okafor
* Date: 2024-03-18

Technical Story: Opening a large folder regenerates every thumbnail ([#412](https://example.com/issues/412))

## Context and Problem Statement

Thumbnails are rendered again each time a folder opens. On folders with thousands of images this
takes several seconds and keeps the CPU busy.

## Considered Options

* Disk cache keyed by file hash
* In-memory cache only

## Decision Outcome

Chosen option: "Disk cache keyed by file hash", because it survives restarts and the key stays valid when files move.

### Negative Consequences

* The cache grows until it is pruned.

### Positive Consequences

* Large folders open in under a second after the first visit.
* Moving a file does not invalidate its thumbnail.

## Pros and Cons of the Options

### Disk cache keyed by file hash

* Good, because it survives restarts
* Bad, because it needs a pruning policy

### In-memory cache only

* Good, because there is nothing to clean up
* Bad, because every restart starts cold
