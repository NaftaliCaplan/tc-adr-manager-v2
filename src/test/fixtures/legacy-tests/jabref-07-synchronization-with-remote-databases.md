---
nav_order: 27
parent: Decision Records
---

# Synchronization with remote databases

## Context and Problem Statement

Synchronize the data in a library to a remote database, while handling conflicts and supporting offline-first paradigm.

## Decision Drivers

- Updates from the remote should be pulled in
- No updates should get lost

## Considered Options

- "Optimistic offline lock" with hashes for local file support
- Algorithm based on "optimistic offline lock"
- Use CRDTs

## Decision Outcome

Chosen option: "'Optimistic offline lock' with hashes for local file support", because simplest option to resolves all forces.

## Pros and Cons of the Options

### Algorithm based on "optimistic offline lock"

- Good, because this algorithm is already in place since 2016.
- Bad, because it assumes the client to be online 100%.

### Use CRDTs

- Bad, because one needs to locally store a lot more metadata.
- Bad, because CRDTs are mainly used when you need low latency.
