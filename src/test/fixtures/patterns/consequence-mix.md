---
status: proposed
date: 2026-02-14
decision-makers: Sam Rivera, Alex Kim
consulted: Jordan Lee
informed: the mobile team
---

# Store Notes as Markdown Files

## Context and Problem Statement

Notes are stored in a binary format that no other tool can read. Users have asked to edit notes in their
own editor and to keep notes in their own sync folder.

## Decision Drivers

* Users can read and edit notes without the app
* Search must stay fast with 10,000 notes

## Considered Options

* Markdown files with a search index
* Keep the binary format, add an export
* SQLite database with a Markdown export

## Decision Outcome

Chosen option: "Markdown files with a search index", because it is the only option where users own readable files.

### Consequences

* Good, because notes open in any text editor
* Neutral, because the search index must be rebuilt after notes change outside the app
* Bad, because two devices editing the same file through a sync folder can conflict
* The index is stored in the app's cache folder, not next to the notes

### Confirmation

A test opens 10,000 Markdown notes and checks that search answers in under 100 ms.

## More Information

This decision should be revisited if users report sync-folder conflicts. See also
[CommonMark](https://commonmark.org/).

## Pros and Cons of the Options

### Markdown files with a search index

* Good, because the files are readable without the app
* Neutral, because the index needs a file watcher
* Bad, because the format can't store per-note app settings

### Keep the binary format, add an export

* Good, because nothing changes for existing users
* Bad, because export is one-way

### SQLite database with a Markdown export

* Good, because queries are fast
* Bad, because users still don't own editable files
