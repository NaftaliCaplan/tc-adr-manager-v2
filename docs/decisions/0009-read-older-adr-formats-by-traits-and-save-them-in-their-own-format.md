---
status: accepted
date: 2026-12-24
decision-makers: [Naftali Caplan]
consulted: []
informed: []
tc-schema-version: 1
tc-benefit: Teams with MADR 2.x/3.x or Nygard ADRs can use the extension without converting their records, and each further format quirk is one more trait in the shared reader and writer rather than a new format module.
tc-category: modularity
tc-conditions: Holds while older formats differ from MADR 4 in where things are kept (metadata, consequences, key names) rather than in overall structure; a format with no MADR-like sections would still need its own reader.
tc-signals: [reduced-change-scope, defect-reduction]
tc-signals-note: Check after the pre-release; no reports of an older-format ADR saved in another format, and new quirks added without changes to src/adr/scan.ts.
tc-confidence: 3
tc-status: anticipated
tc-related: [ADR-0008]
---

# Read Older ADR Formats by Traits and Save Them in Their Own Format

## Context and Problem Statement

ADR-0008's reader opened every file with the MADR 4 rules. Older formats opened, but parts of them were invisible: MADR 2's `* Status:` / `* Deciders:` / `* Date:` bullets showed blank metadata, its `### Positive Consequences` and `### Negative Consequences` were unrecognised sections, MADR 3's `deciders:` frontmatter key was not read (and an edit added a second `decision-makers:` key beside it), and Nygard's Status section and numbered title were not mapped. Real files also mix shapes, for example Jekyll frontmatter with MADR 2 Positive/Negative sections (the JabRef ADRs in the test corpus).

How should the extension read and save ADRs written in the older formats people use?

## Decision Drivers

* An older ADR must save in its own format; converting it must be a separate, explicit action
* Files that mix shapes from different MADR versions must work
* Opening and saving without changes stays byte-identical (ADR-0008)
* One reader and one writer, so a fix in one format reaches all of them

## Considered Options

* Format traits read by one shared reader
* One format label with a reader and writer module per format
* Convert older formats to MADR 4 on save

## Decision Outcome

Chosen option: "Format traits read by one shared reader", because the formats differ in a few independent places, and describing those places handles mixed files without guessing which single format a file is.

Each parsed ADR carries `traits` (`src/adr/model.ts`):

* `metadata`: `frontmatter` (MADR 3/4), `bullets` (MADR 2's list under the title) or `sections` (Nygard's Status section and `Date:` line).
* `consequences`: `prefixed` (one `### Consequences` list of `Good, because …`) or `split` (MADR 2's Positive/Negative sections).
* `decidersKey`: `decision-makers`, or `deciders` for MADR 3 files; edits go to the key the file already uses.

`formats/body.ts` (renamed from `formats/madr4.ts`) reads every format, with a role table per dialect (`madr` or `nygard`). `formats/detect.ts` picks the dialect before reading and names the format afterwards from the traits (`madr4`, `madr3`, `madr2`, `nygard`); the name is for the user, and the writer goes by the traits. Decisions that come with it:

* A field the older format has no place for is added in the file's own style: a new `* Consulted:` bullet in the metadata list (order: Status, Deciders, Date, Consulted, Informed), a `### Neutral Consequences` section between Positive and Negative.
* What the file's style can't express is reported as not saved, never forced into another style: an unlabelled or `Bad/deferred` consequence in Positive/Negative sections, and a name containing a comma in a metadata bullet (where names are separated by commas).
* A Consequences section written as prose (in any MADR version) is edited as text; list edits to it are reported as not saved, as are text edits where Consequences is a list.
* MADR 2's `Technical Story:` line is kept as written and is not an editable field.
* Nygard ADRs stay read-only. The editor shows them in a read-only view (no inputs, no Save, no mode switch): the title without its number, Status, Date, Context, and Decision and Consequences as text.
* MADR 2 and 3 files get a note in the editor naming their format and saying nothing is converted, with an "Upgrade to MADR 4.0…" button. The Nygard view has the same button.
* The command "Upgrade to MADR 4.0" converts one file at a time, after a diff preview and a confirmation. It never invents Considered Options or a `Chosen option:` line. In detail (`src/adr/upgrade.ts`, `src/upgrade-command.ts`):
  * The upgrade edits the file in place like a save: metadata bullets or the Nygard Status section move to frontmatter, `deciders` becomes `decision-makers`, Positive/Neutral/Negative sections merge into one `### Consequences` list, and Nygard headings are renamed. Everything else stays byte for byte, line endings and BOM included.
  * The result is checked before it is shown: it must read as MADR 4.0 with the same field values as the original. If not, or if the file has a shape the upgrade doesn't handle (metadata both in bullets and in frontmatter, frontmatter with YAML errors, extra text inside a Positive/Negative section, a numbered consequence list, Nygard subsections), the upgrade is refused with the reason, and nothing is changed.
  * The preview is VS Code's diff editor with a non-modal "Apply / Cancel" message, so the diff can be read before answering. If the file changed while the preview was open, Apply is refused. If the file has unsaved text-editor changes, the same question as for a save is asked first. The edit is a `WorkspaceEdit`, so if the file is open in a text editor, Undo there reverts it.
  * Entry points: the command palette (Markdown files), the editor and explorer context menus (same file-name rule as "View in ADR Manager"), and the button in the editor's format note.
  * Nygard statuses map to MADR's lowercase words (`Accepted` → `accepted`); "Superseded by …" becomes `superseded`, and the original line goes to More Information. Other status text is kept as written.
  * Positive/Negative bullets get a `Good, because` / `Neutral, because` / `Bad, because` prefix, and the bullet's first letter is lowercased when its first word is an ordinary capitalised word ("Faster builds" → "Good, because faster builds"). Acronyms and words such as "API" or "iOS" are kept.
  * Metadata bullets the upgrade doesn't know (e.g. `* Tags:`) stay where they are. MADR 2's `Technical Story:` line and extra Nygard Status paragraphs move to More Information, which is created before Known Tech Debt or Links if missing.

### Consequences

* Good, because MADR 2 and 3 metadata and Positive/Negative consequences now appear in the editor; the study ADRs written in MADR 2 show their status, date and deciders.
* Good, because a mixed file is described exactly (frontmatter metadata, split consequences) instead of being forced into one format.
* Neutral, because a MADR 3 `deciders: A, B` written as one YAML value is read as one entry, the same rule as `decision-makers`.
* Bad, because the writer needs a path per trait value, so each new trait adds writer code and tests.
* Good, because metadata bullets and Positive/Neutral/Negative sections are edited in place: untouched bullets keep their text, and each kind's list is written on its own.
* Neutral, because in Positive/Negative sections the order between kinds is set by the sections, so the writer checks only the order within each kind.
* Good, because a team can move an older ADR to MADR 4.0 when it wants to, seeing every change first, and the extension never does it on its own.
* Bad, because the upgrade lowercases the first word of a consequence by a simple rule, so a proper noun such as "Redis" at the start of a bullet becomes "redis"; the diff preview shows it.
* Neutral, because unusual shapes are refused rather than guessed at; such files can still be edited in their own format.

### Confirmation

`src/test/adr/read.test.ts` ("older formats") covers each trait on pattern fixtures (`madr2-technical-story.md`, `madr3-deciders.md`, `nygard-superseded.md`) and on a JabRef ADR; the study ADRs are covered by the corpus snapshot of what is read. The corpus suites check no-op saves of every file, and single-field edits on every file must be written (MADR 2 fixtures included). Only these may be skipped: a list-versus-text mismatch in Consequences, Nygard files (read-only) and a Considered Options section edited as text. `src/test/adr/write.test.ts` ("MADR 2 metadata bullets", "MADR 2 Positive/Negative Consequences", "Consequences written as text") covers the writer's paths, including the reported cases. `src/test/adr/upgrade.test.ts` upgrades every older-format corpus file and checks that the result reads as MADR 4.0, that a no-op save then changes nothing and a second upgrade reports "already MADR 4.0"; snapshots cover six files. Each refusal has its own case (metadata in both places, frontmatter with anchors or a YAML syntax error, extra text or a numbered list in Positive/Negative, Nygard Status or Consequences subsections), and `upgrade-keeps-lines.test.ts` checks that no line of the original is lost. The smoke test (`src/smoke/save.ts`) runs the upgrade in VS Code through the extension's test API with the confirmation answered automatically: apply, cancel, an ADR that is already MADR 4.0, and a file with unsaved changes. The diff preview and the Apply / Cancel message are checked by hand.

## Pros and Cons of the Options

### Format traits read by one shared reader

* Good, because mixed files need no special case
* Good, because the sections all formats share are read by the same code
* Bad, because the reader has a few dialect branches instead of being MADR 4 only

### One format label with a reader and writer module per format

* Good, because each format's code is in one place
* Bad, because a mixed file has to be forced into one label, and one of its shapes is then misread
* Bad, because the shared sections would be read by copies of the same code

### Convert older formats to MADR 4 on save

* Good, because only one format needs a writer
* Bad, because a small edit would rewrite the whole file, which breaks ADR-0008's rule that a save changes only the edited fields
* Bad, because teams that keep their ADRs in an older format on purpose couldn't use the extension

## More Information

The phase plan and the decisions behind it were agreed on 2026-12-24 (Phase 3: older formats); the upgrade command's details on 2026-12-28.

## Links

* Builds on [ADR-0008](0008-tolerant-reader-and-edit-in-place-writer.md)
