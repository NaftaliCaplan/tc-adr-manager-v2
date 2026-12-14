---
status: accepted
date: 2026-02-14
decision-makers: [Sam Rivera, Alex Kim]
consulted: [Jordan Lee]
informed: [the mobile team]
tc-schema-version: 1
tc-benefit: Backups stay fast as attachments grow, and storage can't fill the database
tc-category: abstraction
tc-conditions: Holds while the bucket and the database are only linked by keys
tc-signals: [reduced-change-scope, interface-stability]
tc-signals-note: Watch backup duration monthly
tc-confidence: 4
tc-status: anticipated
tc-related: [ADR-0001]
---

# Store Attachments in Object Storage

## Context and Problem Statement

Attachments are stored in the database, which makes backups slow.

The database is also the most expensive storage we pay for.

## Decision Drivers

* Backups must finish in under an hour
* Attachments must survive a database restore

## Considered Options

* Object storage
* Keep files in the database
* Local disk

## Decision Outcome

Chosen option: "Object storage", because

* backups get fast
* storage costs drop

### Consequences

* Good, because backups take minutes instead of hours
* Bad, because deleting a note must also delete its files

### Confirmation

A nightly job checks that every attachment key in the database exists in the bucket.

## Pros and Cons of the Options

### Object storage

Store files in an S3-compatible bucket and keep only keys in the database.

* Good, because backups shrink to the metadata
* Good, because storage is cheap
* Neutral, because needs a second set of credentials
* Bad, because two systems must stay in step

### Keep files in the database

* Good, because one system
* Bad, because backups stay slow

## More Information

Revisit if we move away from S3-compatible storage. See ADR-0001.

* Refines [ADR-0001](0001-use-postgres-for-notes.md)
