---
status: accepted
date: 2026-03-02
decision-makers: Sam Rivera (accepted after the sync-engine walkthrough, 2026-03-02)
consulted: SQLite WAL documentation
informed: future contributors
tc-benefit: Sync conflicts are resolved in one module behind a plain merge function, so adding a new note type changes one file and never the sync loop
tc-category: abstraction
tc-conditions: Holds while every note type implements the merge trait and the sync loop never inspects note contents
tc-signals:
  - reduced-change-scope
  - interface-stability
tc-signals-note: When checklists ship, count how many files outside src/sync changed
tc-confidence: 3
tc-status: anticipated
tc-related:
  - ADR-0001
  - ADR-0004
---

# Merge Concurrent Note Edits in One Module Behind a Plain Function

## Context and Problem Statement

Two devices can edit the same note while offline. When they reconnect, the sync loop receives both
versions and must produce one. The sync loop must also stay ignorant of what a note contains. Where should
the merge logic live, and what shape should it have?

## Decision Drivers

* Must merge text, checklist and tag edits without losing either side's
  changes when they touch different parts of the note
* The sync loop must not depend on note types (layer rules)
* Merging must be deterministic, so two devices that merge the same pair
  reach the same result

## Considered Options

* One Merge Module Behind a Plain Function
* Per-Type Merge Inside the Sync Loop
* Last Writer Wins

## Decision Outcome

Chosen option: "One Merge Module Behind a Plain Function", because it keeps the sync loop independent of
note types, makes merging deterministic, and gives each new note type exactly one place to change.

### Consequences

* Good, because `merge(base, ours, theirs)` is a pure function, so it is tested with plain fixtures and
  never needs a network or a database
* Good, because the sync loop takes any `Mergeable` value and never imports a note type
* Bad, because three-way merge needs the common base version, so every device now keeps one extra copy of
  each note it has edited since the last sync
* Bad, because there's no conflict UI yet: when both sides change the same line, the newer edit wins and
  the older one is only kept in the history

### Confirmation

The merge module has no imports from `src/sync`, which the layer-rule lint checks on every build. Property
tests merge random edit pairs on two simulated devices and assert both reach the same note.

## Pros and Cons of the Options

### Per-Type Merge Inside the Sync Loop

* Good, because there's no extra abstraction
* Bad, because the sync loop would import every note type, breaking the layer rules and making each new type
  touch the sync code

### Last Writer Wins

* Good, because it needs no base version and no merge code at all
* Bad, because offline edits on the losing device are silently dropped
