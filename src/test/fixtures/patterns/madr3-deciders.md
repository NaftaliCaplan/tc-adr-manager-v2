---
status: accepted
date: 2023-06-02
deciders: Morgan Lee, Avi Shah
consulted: Platform team
informed: [Support, Docs]
---
# Store Audit Events in an Append-Only Table

## Context and Problem Statement

Audit events are written to the same table as application logs, so retention rules for logs
also delete audit history.

## Considered Options

* Append-only audit table
* Separate audit database

## Decision Outcome

Chosen option: "Append-only audit table", because it needs no new infrastructure.

### Consequences

* Good, because audit history no longer follows log retention
* Bad, because the table needs its own archiving job

### Confirmation

A database role without UPDATE or DELETE rights owns the table; a CI check fails if that changes.
