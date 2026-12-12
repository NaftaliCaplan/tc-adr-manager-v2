---
status: accepted
date: 2026-06-01
decision-makers: Sam Rivera
---

# Generate the Changelog From Commit Messages

<!-- This is an optional element. Feel free to remove. -->

## Context and Problem Statement

The changelog is written by hand and is often out of date. Commit messages already follow a fixed format:

```markdown
## feat: add checklist notes

## Consequences
This heading is inside a code block and is not a section.
```

## Considered Options

* Generate it from commit messages
* Keep writing it by hand

## Decision Outcome

Chosen option: "Generate it from commit messages", because the format already exists.

<!--
## Pros and Cons of the Options

Commented out: not filled in yet.
-->

## Rollout notes

### Week 1

Generate the changelog in CI but keep the hand-written one.

### Week 2

Delete the hand-written changelog.
