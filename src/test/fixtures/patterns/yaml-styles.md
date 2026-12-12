---
nav_order: 7
parent: Decision Records
status: accepted
date: 2026-01-30
decision-makers: [Sam Rivera, "Alex Kim"]
consulted: []
informed: ['the support team']
tc-benefit: "The tagger's output is checked against a schema, so a model that's \"creative\" with the format can't break the app"
tc-category: accuracy
tc-conditions: 'Holds while every AI response goes through the schema check and nobody adds a field that''s parsed by hand'
tc-signals: user-research-integration
tc-confidence: 2
tc-status: partial
tc-related: [ADR-0003]
---

# Validate AI Tagger Output Against a Schema

## Context and Problem Statement

The AI tagger sometimes returns JSON with extra fields or a missing `tags` array, and the app crashes when it reads it.

## Considered Options

* Validate against a schema and fall back to no tags
* Retry until the response parses

## Decision Outcome

Chosen option: "Validate against a schema and fall back to no tags", because retries cost time and still fail sometimes.
