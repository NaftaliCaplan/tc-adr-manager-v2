---
status: accepted
date: 2026-05-20
decision-makers: [Sam Rivera]
consulted: []
informed: []
tc-schema-version: 1
tc-benefit: One accent colour and one corner radius give every future screen a single visual vocabulary to extend, while every coloured signal still has a text label so nothing depends on colour alone.
tc-category: ux
tc-conditions: Holds as long as new screens use the shared colour tokens and text component. A native control that can't be restyled must be listed as a deliberate exception.
tc-signals:
  - interface-stability
  - reduced-change-scope
tc-confidence: 3
---

# Single-Accent Visual Redesign

## Context and Problem Statement

The app had two accent colours, rounded chips and native toggles from an earlier design. A first pass that only changed the font did not change how the app felt. How far does the redesign need to go?

## Decision Drivers

* The app must look consistent on every screen
* State must never be shown by colour alone

## Considered Options

* Font only
* Full single-accent redesign
* Keep two accents, sharpen corners

## Decision Outcome

Chosen option: "Full single-accent redesign", because only removing the second accent and the rounded chrome changed how the app felt.

### Consequences

* Good, because new screens have one set of tokens to reuse
* Bad, because native controls that can't be restyled stand out

### Confirmation

Checked on a phone and in the browser: every screen uses the shared tokens.

## Pros and Cons of the Options

### Font only

* Good, because it is the smallest change
* Bad, because it did not change how the app felt

### Full single-accent redesign

* Good, because the whole app reads as one design
* Bad, because it touches every screen

### Keep two accents, sharpen corners

* Good, because it keeps the existing brand colours
* Bad, because two accents still split the app into two looks

## Follow-up: spacing consistency pass (2026-05-21)

Headers on three screens used their own padding. They now use the shared `Screen` component, so
spacing comes from one place.

## Follow-up: on-device feedback (2026-05-22)

* The settings toggle was hard to see in sunlight; it now has a visible border
* The empty-state text was too faint; it now uses the secondary text token

## Known tech debt / open items (not addressed by this decision)

* `attachmentStorage.ts` fails `tsc --noEmit` after the SDK upgrade. Pre-existing, unrelated to this redesign, still unresolved — resolved in ADR-0012
* The camera capture does not appear to work in the browser build. Suspected to be a web-only limitation; unconfirmed on a phone.
* The share flow has never been checked end-to-end on a real device, only by unit tests.
