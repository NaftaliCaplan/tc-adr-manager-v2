---
status: accepted
date: 2026-12-14
decision-makers: [Naftali Caplan]
consulted: []
informed: []
tc-schema-version: 1
tc-benefit: ADRs written by hand, by AI assistants or by other tools open and save without losing text, and features built on top (lint, tech debt, reviews) read and change fields without touching parsing or file layout.
tc-category: modularity
tc-conditions: Holds while ADRs keep MADR's heading-based structure and the shared normaliser stays the single definition of "the same text"; a format the reader can't map to fields (editing Nygard ADRs) needs its own format module.
tc-signals: [defect-reduction, reduced-change-scope]
tc-signals-note: Check after the pre-release; no bug reports of lost or reformatted ADR text, and Phase 4 features added without changes to src/adr/scan.ts or write.ts.
tc-confidence: 4
tc-status: anticipated
tc-related: [ADR-0001, ADR-0007]
---

# Use a Tolerant Reader and an Edit-in-Place Writer for ADRs

## Context and Problem Statement

The extension parsed ADRs with an ANTLR grammar for MADR, patched by regex post-processing (ADR-0007), and saved by regenerating the whole file from the parsed model. Measured on 2026-11-18 against real ADRs, this rejected about a third of hand-written ADRs as "non-conforming" (hard-wrapped bullets, multi-paragraph outcomes, grouped options) and lost text on every save of the rest: wrapped continuation lines, Neutral and unprefixed consequences, section order, custom sections, YAML comments and quoting. Line endings and BOMs were rewritten too. In the public test corpus, 79 of 151 checks failed.

How should the extension read and save ADRs so that files it didn't write keep working?

## Decision Drivers

* Opening and saving an ADR without changes must leave every byte as it was (LF, CRLF and BOM files)
* A save must change only the fields that were edited, and nothing the extension doesn't understand
* Every ADR must open, including hand-wrapped, free-form and older MADR files
* The reader and writer must run in tests and in the webview, without VS Code
* Works with the current toolchain (TypeScript 4.6, CommonJS, Jest 28)

## Considered Options

* Tolerant reader and edit-in-place writer
* Fix the ANTLR grammar
* A Markdown library's syntax tree

## Decision Outcome

Chosen option: "Tolerant reader and edit-in-place writer", because it is the only option where an unchanged field produces no edit at all, which makes byte-identical no-op saves and edits limited to the changed lines a property of the design rather than of a grammar's coverage.

The code is in `src/adr/`, pure TypeScript without VS Code imports:

* `scan.ts` splits the file into sections and blocks (fence- and comment-aware) without losing a byte.
* `read.ts` and `formats/madr4.ts` turn blocks into fields and record each field's slot: the exact text range it came from. Sections it doesn't recognise are listed and never edited.
* `frontmatter.ts` edits YAML keys in place with the `yaml` library, keeping comments, quoting and list style.
* `write.ts` compares the editor's fields with the baseline the editor opened, and turns each changed field into text edits at its slot. A field also changed in the file since it was opened is skipped and reported as a conflict. The result is read back and compared with what was intended before anything is returned.
* `webview.ts` maps fields to the webview editor's older field shapes and back, carrying over what the editor can't show.

### Consequences

* Good, because every public corpus ADR (49 files) and the maintainer's 55 private ADRs open, and save without edits byte for byte, in LF, CRLF and BOM variants and through the webview editor.
* Good, because single-field edits and pairs of edits are tested on every corpus file for locality, read-back and stability.
* Good, because the ANTLR toolchain, the generated parser and `js-yaml` are removed.
* Neutral, because new or edited list items and paragraphs are written on one line; text that wasn't edited keeps its wrapping.
* Bad, because the writer is more code than regenerating a file from a template, and each new section or field kind needs slot handling in the reader and the writer.
* Bad/deferred, because MADR 2 metadata bullets and Nygard ADRs can't be edited yet (Phase 3); saving reports those fields as not saved.

### Confirmation

`src/test/adr/` covers the scanner, frontmatter, reader, writer and webview mapping, including property tests with fast-check. The corpus suite (`src/test/corpus/`) checks every public ADR for opening and no-op saves; `npm run test:local` runs the same checks on private ADRs. A save is also verified at run time: the written text is read back and compared field by field, and a mismatch aborts the save.

## Pros and Cons of the Options

### Tolerant reader and edit-in-place writer

* Good, because unchanged fields produce no edits, so no-op saves are byte-identical by construction
* Good, because anything unrecognised is kept as written instead of rejected or dropped
* Bad, because it is a custom scanner to maintain rather than a library

### Fix the ANTLR grammar

* Good, because the existing parser and tests stay
* Bad, because saving still regenerates the whole file, so formatting, comments and unknown sections are still lost
* Bad, because every new ADR style needs grammar changes and a regenerated parser (Java toolchain)

### A Markdown library's syntax tree

Using markdown-it or remark for parsing, with edits placed by source positions.

* Good, because CommonMark parsing is done by a maintained library
* Bad, because their position maps leave gaps (blank lines, text between items) and don't cover YAML frontmatter, so exact edits still need a scanner of our own
* Bad, because remark is ESM-only, which doesn't fit the TypeScript 4.6 / CommonJS / Jest 28 toolchain

## More Information

Each module in `src/adr/` documents its part of the design at the top of the file. Rules for writing ADRs that read cleanly are in `templates/adr-authoring-guide.md`.

Later changes (2026-12-28), with the decision above unchanged:

* `formats/madr4.ts` is now `formats/body.ts`, which reads every format ([ADR-0009](0009-read-older-adr-formats-by-traits-and-save-them-in-their-own-format.md)).
* The public corpus has grown to 53 files; all of them still save without edits byte for byte.
* MADR 2 metadata bullets became editable with ADR-0009. Nygard ADRs stay read-only until upgraded, so the pairs-of-edits test skips them.
* The linter reads ADRs with the same reader ([ADR-0010](0010-lint-adrs-with-the-shared-reader.md)).

## Links

* Supersedes [ADR-0007](0007-use-regex-post-processing-to-extract-consequences,-confirmation,-and-more-information.md)
* Builds on [ADR-0001](0001-tc-annotations-stored-in-yaml-frontmatter.md)
