---
status: accepted
date: 2026-12-28
decision-makers: [Naftali Caplan]
consulted: []
informed: []
tc-schema-version: 1
tc-benefit: What the editor marks in an ADR file matches what the ADR Manager reads and what the authoring guide asks for, and a new format or rule is handled once, in the reader, instead of in a second parser.
tc-category: modularity
tc-conditions: Holds while every rule the linter checks can be stated in terms of the reader's result (sections, slots, warnings, frontmatter); a rule about raw text the reader drops would need its own scan.
tc-signals: [reduced-change-scope, defect-reduction]
tc-signals-note: Check after the pre-release; no reports of a marked problem the ADR Manager doesn't show (or the reverse), and format changes made without changes to src/adr/lint.ts.
tc-confidence: 4
tc-status: anticipated
tc-related: [ADR-0008, ADR-0009]
---

# Lint ADRs with the Shared Reader

## Context and Problem Statement

The linter (`src/diagnostics/`) had its own line-by-line parser, separate from the reader of ADR-0008 and ADR-0009. The audit of 2026-12-28 found that the two disagreed: the linter split lines on `\n` only, so a CRLF file got twice as many findings as the same file with LF endings (86 against 42 on the test corpus); it expected MADR 4 headings in every file, so MADR 2 and Nygard ADRs were marked as broken; it required title case in headings, which the authoring guide does not ask for (17 of the 42 findings); and a quick fix rewrote the title to title case.

How should the linter decide what to mark?

## Decision Drivers

* The editor marks must agree with what the ADR Manager shows for the same file
* Each ADR is checked against its own format (ADR-0009)
* Rules come from the authoring guide (`templates/adr-authoring-guide.md`), nothing stricter
* Line endings must not change the result

## Considered Options

* Build the linter on the shared reader
* Fix the existing line-based linter
* Drop the linter

## Decision Outcome

Chosen option: "Build the linter on the shared reader", because the reader already knows each file's format, sections and lists, so the linter needs only the rules, and a reader fix reaches both.

`src/adr/lint.ts` (`lintAdr`) is pure and returns findings with a code, severity, message and range; `src/diagnostics/diagnostics.ts` turns them into VS Code diagnostics. It marks:

* Every reader warning (a section the editor ignores, a list it can't edit, a chosen option that isn't among the Considered Options, a missing title, frontmatter it can't edit because of YAML errors or anchors) as a warning on the line it concerns. Each kind has its own code (`adr-chosen-option-unknown`, `adr-pros-and-cons-unmatched`, `adr-frontmatter-read-only`, …), for quick fixes to go by.
* A missing required section: Context and Problem Statement, Considered Options and Decision Outcome for MADR; Status, Context, Decision and Consequences for Nygard. A required section that is empty, or holds only comments, is marked too.
* Consequences, Confirmation and More Information only when present and empty.
* A consequence or pros-and-cons bullet without a `Good, because` / `Neutral, because` / `Bad, because` prefix, in MADR files.
* In an ADR with any `tc-*` key: a missing or empty `tc-benefit`, `tc-category`, `tc-conditions` or `tc-confidence` as a warning; a TC value the guide doesn't list (category, signal, status) as information; and a confidence that isn't a whole number from 1 to 5 as a warning. These mark the value itself, each list item on its own.

Decisions that come with it:

* The title-case rule and its quick fix (`AdrManagerCodeActionProvider`) are removed, since the guide accepts any heading case. The `naturalCase2titleCase` helper, used only by the quick fix, goes with them.
* Nothing is an error: every finding is something the ADR Manager can still open, so warnings and information are enough.
* An unknown TC value is information, not a warning, since the guide allows other values and asks only that they be flagged.

### Consequences

* Good, because CRLF and LF files get the same findings (checked for every corpus file).
* Good, because MADR 2/3 and Nygard ADRs are checked against their own formats and are no longer marked for using them.
* Good, because a problem marked in the editor is one the ADR Manager also has, such as an ignored section or an unknown chosen option.
* Neutral, because the linter now sees only what the reader sees; a rule about text the reader skips would need the reader to keep it first.
* Bad, because users lose the title-case quick fix, which some may have used.

### Confirmation

`src/test/adr/lint.test.ts` checks that the good ADR has no findings, that CRLF and LF give the same findings for every corpus file, the line of each kind of finding, that MADR 2 is not marked, Nygard's required sections, empty and comment-only sections, required TC keys, TC values and where they are marked, and that read-only frontmatter is marked once.

## Pros and Cons of the Options

### Build the linter on the shared reader

* Good, because there is one parser for the editor, the writer and the linter
* Good, because format detection comes for free
* Bad, because the linter's rules are tied to the reader's model

### Fix the existing line-based linter

* Good, because it is a smaller change
* Bad, because format detection, lists and sections would be parsed a second time, and the two parsers would drift again

### Drop the linter

* Good, because there is no code to keep in step
* Bad, because missing sections and malformed bullets would be found only when the editor is opened

## More Information

Found in the audit of 2026-12-28 and fixed in its batch D (linter).

## Links

* Builds on [ADR-0008](0008-tolerant-reader-and-edit-in-place-writer.md) and [ADR-0009](0009-read-older-adr-formats-by-traits-and-save-them-in-their-own-format.md)
