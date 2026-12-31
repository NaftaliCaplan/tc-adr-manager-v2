# Changelog

* Unreleased - Tolerant reader and edit-in-place saving
  * Fixed (audit, 2026-12): a save could be written into another ADR when you switched ADRs while the rename question was open. The rename is now asked after the save, and the editor is updated only if it still shows that ADR
  * Fixed: replacing a bullet's text in Decision Drivers, Links or an option's pros and cons merged it into the next bullet
  * Fixed: clearing an option's title deleted the option on save; Save is now off until it has a title
  * Fixed: a save VS Code couldn't write (e.g. a read-only file) was reported as saved
  * Fixed: the upgrade could drop Nygard Status text that wasn't a paragraph, crash on some files, and refused Nygard ADRs with Links, More Information or Known Tech Debt sections
  * Fixed: the editor's format note stayed out of date after an upgrade that changed no field
  * Fixed: you couldn't type a comma in TC Related Decisions. The professional editor also gains the TC signals note
  * Fixed: Add ADR could create duplicates and stayed on the form; it now returns to the overview. It never overwrites an existing file
  * Status is free text with suggestions (kept as typed), and a date that isn't YYYY-MM-DD is shown as text instead of being cleared
  * The linter reads ADRs the same way as the editor: the same findings for Windows (CRLF) and Unix line endings, each format checked as written (MADR 2/3 and Nygard are no longer flagged), unknown TC values marked as information. The title-case rule and its quick fix are removed, since the authoring guide accepts any heading case
  * The linter marks a missing or empty `tc-benefit`, `tc-category`, `tc-conditions` or `tc-confidence` in an ADR with Technical Credit, and marks TC values on the value itself (each signal on its own) instead of the whole line. Frontmatter the editor can't change is marked once, not twice. The unused `validateTcAnnotation` is removed
  * Fixed: replacing grouped Considered Options (bold group labels) with one plain list in the editor's text box was refused; it is now saved, and the options can then be edited one by one
  * Fixed: the professional editor labelled More Information "Technical Story" (with a hint about ticket links), though its text is saved under `## More Information`. It is now labelled More Information, and "Deciders" is now "Decision-makers", as in MADR 4.0. More Information moved to where it is in the file, after the Decision Outcome
  * Fixed: hovering the title or an option in the editor showed its text as a tooltip
  * "Initialize ADR Directory" no longer overwrites an existing `README.md`, `adr-template.md` or 0000 ADR; it keeps them and says so
  * New ADR reader (`src/adr/`) replaces the ANTLR parser: every ADR in the ADR Directory now opens, including hand-written ones with hard-wrapped bullets, extra sections, free-form outcomes or MADR 2.x/Nygard layouts. There is no more non-conforming rejection
  * Saving edits the file in place: only fields you changed are rewritten, everything else (wrapping, comments, unknown sections such as `## Follow-up`, YAML style, line endings, BOM) stays byte for byte. Each save is verified by reading the result again and is refused rather than written if it doesn't match
  * Saves go through a VS Code `WorkspaceEdit`, so if the ADR is open in a text editor, Undo there reverts them. If the ADR has unsaved edits in a text editor, you are asked first
  * If the file changed on disk since it was opened in the ADR Manager, fields changed in both places are skipped. A warning names them and offers "Reload from file"
  * New setting `adrManager.renameOnTitleChange` (`ask` / `always` / `never`, default `ask`); the ADR number is kept when renaming, and an existing file is never overwritten
  * Neutral and unprefixed option arguments, consequence order and qualifiers are kept on save
  * Fixed: the ADR status was title-cased on every save
  * Fixed: a TC annotation could not be removed by emptying its fields
  * Fixed: a title with characters like `?` or `:` produced a file name the ADR list never showed. File names now come from one `slugifyTitle()`
  * Fixed: `deactivate()` threw on shutdown
  * Fixed: the TC Dashboard crashed on a `tc-confidence` outside 1–5; such values are now shown as off-scale
  * Fixed: the dashboard and ADR list did not always refresh after creating an ADR
  * Fixed: an ADR whose title contained `/`, `:` or `?` could not be saved from the editor. Titles may now contain any character; only the file name is cleaned
  * Fixed: a folder holding only subfolders (e.g. just `docs/`) was treated as a folder of projects, so its own ADRs were not listed
  * The ADR Manager header is now a theme-coloured "TC-ADR Manager" title instead of the old "ADR-Manager" image
  * Fixed: opening an ADR whose `Chosen option:` line names an option in short (e.g. "YAML frontmatter" for "YAML frontmatter (`tc-*` keys …)") and saving rewrote the line to the option's full title. Clicking inside the chosen option, dragging or deleting other options no longer changes it either
  * Fixed: ADRs without a `Chosen option:` line, or whose chosen option doesn't exactly match an option title, could not be saved from the editor. An existing ADR now only requires the fields its file already has
  * The "not shown in basic mode" note lists the right fields under their MADR 4.0 names and no longer overlaps the header
  * Sections the editor can't split into fields are now edited as text: a Considered Options section that isn't one plain list (e.g. options grouped under bold labels), and a Decision Outcome with no `Chosen option:` line. Saving replaces only that section's text. Picking an option for such an outcome adds a `Chosen option:` line above it
  * The professional editor shows consequences as Good / Neutral / Bad lists. Consequence bullets without a label are kept as written, with a note saying so
  * New Known Tech Debt section in the professional editor. An existing section keeps its own heading (e.g. `## Known tech debt / open items`); a new one is added as `## Known Tech Debt`
  * New "Remove TC annotation" button: empties the Technical Credit fields, and saving then removes every `tc-*` key from the frontmatter
  * When the open ADR's file changes outside the editor (text editor, git, another tool), the editor reloads it if you have no unsaved edits there; otherwise a banner offers Reload or Keep editing. If the file is deleted or renamed, a banner says so and saving is turned off
  * Security: the editor page has a Content Security Policy (only the extension's own scripts, with a per-page cryptographic nonce, and its own styles and fonts) and may load only the extension's files. Files named in the editor's messages (open, open in text editor, delete, save) must be one of the workspace's ADRs or the ADR being edited; anything else is refused
  * The panel title shows the ADR number every time an ADR is opened (it was left out when one ADR was opened while another was shown)
  * Opening a Markdown file that isn't an ADR no longer clears the diagnostics of every ADR
  * When you agree to save into an ADR that has unsaved text-editor changes, the file is now saved even if the ADR Manager has nothing of its own to write (it was left unsaved)
  * Older ADR formats are edited in their own format, never converted: MADR 2.x `* Status:` / `* Deciders:` / `* Date:` bullets and Positive / Neutral / Negative Consequences sections, and MADR 3.x's `deciders` frontmatter key. A note in the editor names the format
  * Nygard ADRs (Status / Context / Decision / Consequences) are shown read-only, with their text as written
  * Consequences written as a paragraph instead of bullets are shown and edited as text
  * New command "Upgrade to MADR 4.0" (command palette, editor and explorer context menus, and a button in the editor's format note): converts one MADR 2.x, 3.x or Nygard ADR to MADR 4.0 in place. A diff shows every change before you Apply; nothing else in the file changes, and the result is checked before it is shown. Files with shapes it doesn't handle are refused with the reason
  * The TC Status prompt in the professional editor now says it is not the ADR status
  * Fixed: creating an ADR from the basic editor dropped the values typed in the professional editor before switching (status, decision drivers, consequences and the rest)
  * Removed the "non-conforming" screen: every ADR opens in the editor. If the frontmatter has YAML errors, a banner says so and its fields are read-only until it is fixed in the text editor
  * Removed dependencies: `antlr4`, `js-yaml`, `rollup-plugin-copy`; the extension bundle is ~40 KB smaller
  * Moved the five example ADRs (0001–0005) from `docs/decisions` to `src/test/fixtures/samples`; ADR 0008 supersedes ADR 0007

* 0.2.4 - Parser and YAML serialization fixes
  * Fixed codicons (icons) not loading in packaged release — font files now bundled in assets/
  * Fixed drag-to-reorder in basic mode broken in packaged release — replaced Vue reactive class with CSS-only opacity hover approach
  * Replaced hand-rolled YAML metadata parser with js-yaml (CORE_SCHEMA) — fixes date quoting, array element quoting (e.g. ['23']), and all edge cases
  * Fixed decision-makers, consulted, and informed values gaining unnecessary single quotes on each save
  * Fixed date field not appearing in YAML frontmatter on save
  * Fixed non-conforming ADR error screen not showing in packaged release (codicons fix)
  * Added example ADRs: 0006-use-vue3-for-webview-ui and 0007-regex-post-processing-for-madr-sections
  * Added ADR Status label rename to distinguish from TC Status

* 0.2.3 - Full data persistence and parser robustness
  * Fixed status, date, decision-makers, consulted, and informed fields not appearing in YAML frontmatter when saving
  * Fixed parse failures caused by 'Good, because' / 'Bad, because' tokens in Consequences, Confirmation, and More Information sections — all three now extracted via regex, bypassing ANTLR token conflicts
  * Added Confirmation textarea to professional editor
  * Added Consulted and Informed fields to professional editor
  * Added Neutral arguments section to professional option editor
  * Links now serialized into More Information section — no longer silently discarded
  * Links and plain text in More Information now correctly separated on reload
  * All fields (tc, consulted, informed, confirmation, neutral) now preserved across basic↔professional mode switches
  * TC annotations without a benefit field but with other TC fields now correctly recognised and categorised
  * TC Dashboard now refreshes immediately after every create/save
  * TC Dashboard correctly separates annotated-but-uncategorised ADRs from unannotated ones
  * ADRs now default to opening in basic mode (setting: viewAdrEditorMode default changed from 'sufficient' to 'basic')
  * Fixed drag-to-reorder broken in basic mode (visibility: hidden instead of display: none)
  * Fixed ADR Status label to distinguish it from TC Status in professional editor

* 0.2.2 - README update
  * Updated README for marketplace listing

* 0.2.1 - Marketplace publication and polish
  * Renamed extension to TC-ADR Manager
  * Updated README with improved description for marketplace listing
  * Fixed edit/view button logic and non-conforming ADR error screen

* 0.2.0 - MADR 4.0 migration and Technical Credit annotation support
  * Migrated parser and data model from MADR 2.1.2 to MADR 4.0 (updated grammar, YAML frontmatter for status/date/decision-makers, unified Consequences section, More Information section replacing Links)
  * Added TC annotation data model: `TcAnnotation` interface with 6 fields stored as `tc-*` YAML frontmatter keys
  * Added `parseTcFromYaml` and `serializeTcToYaml` for automatic TC field read/write on every parse and save
  * Added mode-aware serialisation: pro-only fields (`tc-status`, `tc-related`) only written in professional mode
  * Added `tc-schema-version` key for future schema migration support
  * Added `validateTcAnnotation()` — validates all 6 TC field types with per-field error messages
  * Added TC annotation form fields in professional editor mode (UI)
  * Added TC inventory sidebar showing all annotated constructs with confidence indicators

* 0.1.8 - Updated project repository, added introduction repository to extension description
* 0.1.7 - Fixed bug where option description boxes after the first option were not auto-growing
* 0.1.6 - Fixed spelling error in UI
* 0.1.5 - Several bugfixes
* 0.1.4 - Several bugfixes
* 0.1.3 - Bugfix for wrongfully determining highest ADR number when the current highest number is 0
* 0.1.2 - Bugfix specifically for detecting title case headings
* 0.1.1 - Several bugfixes
* 0.1.0 - Ready for evaluation: Added more diagnostics, added snippets for generating basic and professional ADRs, ADRs may now contain '#' in their titles, bugfixes
* 0.0.4 - Added some basic linting rules using diagnostics, UI changes
* 0.0.3 - Several UI changes, loosened criteria for detecting ADRs 
* 0.0.2 - Added explorer context menu entries for ADR Directory and potential ADR files, added support for ADRs containing YAML Front Matter, user can now click an "Edit" button to open the native Markdown editor with the non-conforming ADR, fixed broken styling of webviews
* 0.0.1 - Initial release