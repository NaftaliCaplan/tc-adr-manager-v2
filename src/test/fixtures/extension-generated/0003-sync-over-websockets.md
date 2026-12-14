---
status: proposed
---

# Sync Over Websockets

## Context and Problem Statement

Devices poll the server for changes every 30 seconds.

## Considered Options

* Websockets
* Keep polling

## Decision Outcome

Chosen option: "Websockets", because changes arrive at once and the server does less work.
