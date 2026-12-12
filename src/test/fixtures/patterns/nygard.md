# 3. Use a Single Repository for App and Server

Date: 2025-09-12

## Status

Accepted

Supersedes [2. Separate repositories](0002-separate-repositories.md)

## Context

The app and the server change together in most pull requests, but they live in two repositories, so
every feature needs two coordinated pull requests.

## Decision

We will move the server into the app repository under `server/` and run both test suites in one CI job.

## Consequences

Features land in one pull request. CI takes longer because both suites run on every change. The server's
history is kept by importing it with `git subtree`.
