# Use Plain JSON for the Settings File

* Status: accepted
* Deciders: Sam Rivera, Alex Kim
* Date: 2025-11-03

Technical Story: [#42](https://example.com/issues/42)

## Context and Problem Statement

Settings are stored in a custom format that breaks when users edit it by hand.

## Decision Drivers

* Users can edit settings safely
* No extra dependency

## Considered Options

* Plain JSON
* YAML
* Keep the custom format

## Decision Outcome

Chosen option: "Plain JSON", because the runtime already parses it and editors validate it.

### Positive Consequences

* Editors highlight mistakes
* No parser to maintain

### Negative Consequences

* JSON has no comments, so settings can't be annotated

## Pros and Cons of the Options

### Plain JSON

* Good, because every editor understands it
* Bad, because it has no comments

### YAML

* Good, because it allows comments
* Bad, because it needs a parser dependency

## Links

* Refined by [ADR-0005](0005-settings-schema.md)
