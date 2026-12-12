---
status: accepted
date: 2026-04-11
decision-makers: [Sam Rivera]
consulted: []
informed: []
tc-schema-version: 1
tc-benefit: Every failure found in the first on-device test round is fixed at its cause rather than patched at the screen that showed it, so the same class of failure can't come back after the next SDK upgrade.
tc-category: reliability
tc-conditions: Holds as long as new storage code uses the shared file helpers and new AI responses are validated against a schema in code, not just described in the prompt.
tc-signals:
  - regression-prevention
tc-confidence: 4
---

# Fixes From the First On-Device Test Round

## Context and Problem Statement

The first full test on a real phone found three unrelated problems: attachments failed to save after the SDK upgrade, the AI tagger sometimes returned two contradictory priority tags, and photos of things that aren't notes were saved anyway. Each needed a decision about how deep the fix should go.

## Decision Drivers

* Fix causes, not symptoms
* Keep each fix small enough to review in one sitting

## Considered Options

* Storage: point the import at the deprecated legacy module (smallest diff) vs. migrate to the class-based file API used everywhere else
* Priority tags: strengthen the prompt wording only vs. add a dedicated `priority` field to the response schema and enforce one value in code
* Non-note photos: block save and force a retake vs. warn but allow saving

## Decision Outcome

**Storage** — migrated `attachmentStorage.ts` to the class-based file API, matching every other service in the codebase, instead of re-pointing the import at the legacy module. The legacy module is still deprecated, so the shortcut would only postpone the same failure to the next SDK upgrade; migrating cost the same effort. Confirmed fix: `tsc --noEmit` is now clean.

**Priority tags** — added a dedicated `"priority"` field to the AI JSON response, and `tagNote()` now drops any priority words from the free-form tags and keeps only the resolved one. Contradictory results are now impossible in code; the stronger prompt wording ("pick exactly one") is a second line of defence, not the fix.

**Non-note photos** — the user chose to block save and force a retake. `tagNote()` now returns `isNote: boolean`, and the add screen gained a blocking step whose only action is "Retake Photo".

### Consequences

* Good, because all three fixes remove a class of failure instead of one instance of it
* Bad, because the storage migration touched more lines than the legacy shortcut would have
* Neutral, because the stronger prompt wording slightly increases response length

## More Information

Found during the 2026-04-10 on-device session. The tagger change is covered by
`tagNote.test.ts`; the storage change by the existing attachment round-trip test.
