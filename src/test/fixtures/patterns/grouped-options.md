---
status: accepted
date: 2026-07-08
decision-makers: [Sam Rivera]
---

# Image Upload Pipeline

## Context and Problem Statement

Photo uploads are slow and sometimes fail on mobile data. The fix needs choices about where to resize and how to retry.

## Considered Options

**Where to resize**

* On the device before upload
* On the server after upload

**How to retry**

* Retry the whole upload with backoff
* Resumable chunked upload

## Decision Outcome

Resize on the device and retry the whole upload with backoff. Device resizing cuts upload size by about
90%, so whole-file retries are cheap enough that resumable uploads aren't worth their complexity yet.

### Consequences

* Good, because uploads are about ten times smaller
* Bad, because a slow phone spends noticeable time resizing large photos
