# Add Status Field

## Context and Problem Statement

ADRs have a status. Should this be tracked? And if it should, how should we track it?

## Considered Options

* Use badge
* Use text line
* Use separate heading
* Do not add status

## Decision Outcome

Chosen option: "Use text line", because it is plain markdown, easy to write, and easy to read.

## Pros and Cons of the Options

### Use badge

* Good, because plain markdown
* Good, because looks good
* Bad, because hard to read in markdown source
* Bad, because relies on an external service

### Use text line

* Good, because plain markdown
* Good, because easy to read
* Good, because easy to write

### Use separate heading

* Good, because plain markdown
* Bad, because uses much space

### Do not add status

* Good, because MADR is kept lean
* Bad, because users demand state field
