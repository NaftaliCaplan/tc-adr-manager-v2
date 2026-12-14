# Use Postgres for Notes

## Context and Problem Statement

Notes are stored in flat files and search is slow. Which database should store them?

## Considered Options

* Postgres
* SQLite
* Keep flat files

## Decision Outcome

Chosen option: "Postgres", because it has full-text search built in and the team already runs it.
