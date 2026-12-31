# Contributing to the TC-ADR Manager VS Code Extension

Thanks for your interest in contributing. This document covers everything you need to get a local development environment running, understand the repository layout, and submit a change.

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). By participating, you agree to uphold its terms.

## Getting started

### Prerequisites

* [Node.js](https://nodejs.org/) 22 or later (CI runs 22 and 24)
* Chrome or Edge, for the webview tests (or set `CHROME_PATH`)
* [Visual Studio Code](https://code.visualstudio.com/) 1.67+ for running the extension locally

### Local setup

```bash
git clone https://github.com/OwenSweetman/SummerSchool_MADR.git
cd SummerSchool_MADR
npm install
```

### Running the extension

1. Open the repository in VS Code.
2. Press `F5` (or run the `Run Extension` launch configuration). A new VS Code window opens with the extension loaded.
3. Open a folder containing an `ADR Directory` (default `docs/decisions`) and try the `Open ADR Manager` command from the Command Palette.

### Running the tests

```bash
npm test                         # builds, lints, type-checks (extension, webview, tests), then runs Jest
npx jest src/test/adr            # reader, writer and webview-mapping tests only
npx jest src/test/webview        # the editor pages in headless Chrome (needs a built webview: F5 or `npm run compile-web`)
npm run test:smoke               # opens every corpus ADR in a real VS Code, asserts nothing on disk changed
```

The webview tests run the built pages against the extension's real panel code and check the saved file. They fail with a message if the built pages are older than their sources. They read the sample ADRs with LF line endings whatever the checkout, and run the save tests with both LF and CRLF, so every machine tests the same thing.

`npm run test:local` runs the same corpus checks over your own private ADRs; see [src/test/corpus/README.md](src/test/corpus/README.md).

All tests must pass before opening a PR.

## Repository layout

```
src/
├── extension.ts              # Extension entry point — registers commands and views
├── extension-functions.ts    # Command implementations (create/save/view/rename ADRs)
├── WebPanel.ts               # Webview panel host (extension <-> webview message bridge)
├── TcDashboardProvider.ts    # TC Dashboard sidebar panel
├── adr/                      # Reading and writing ADRs — pure TypeScript, no `vscode` imports
│   ├── text.ts               # Line splitting (keeps each line's terminator), EOL and BOM handling
│   ├── scan.ts               # Fence- and comment-aware scanner; its spans partition the file exactly
│   ├── roles.ts              # Which heading is which section (Context, Considered Options, ...)
│   ├── frontmatter.ts        # YAML frontmatter read + per-key text splices (`yaml` v2)
│   ├── formats/detect.ts     # Which format a file is (MADR 4/3/2, Nygard)
│   ├── formats/body.ts       # Extracts each field and the exact lines it came from (its "slot"), for every format
│   ├── read.ts               # readAdr(text) — never throws; unreadable parts become warnings
│   ├── model.ts              # AdrFields, slots, sections, format traits
│   ├── normalise.ts          # The one normaliser shared by reader, writer and webview
│   ├── compare.ts            # Per-field "did this change?" checks and user-facing field names
│   ├── edits.ts              # VS Code-shaped TextEdits and applyEdits
│   ├── write.ts              # writeAdr (edit in place, then verify) and createAdr
│   ├── upgrade.ts            # Upgrade to MADR 4.0 (edits in place, verified like a save)
│   ├── lint.ts               # What the editor marks in an ADR file, from the same reading
│   ├── selection.ts          # Which option is chosen, kept across renames and drags
│   ├── editor-fields.ts      # The webview's field shapes
│   ├── webview.ts            # Mapping between AdrFields and the webview's shapes
│   └── webview-tc.ts         # The same for the Technical Credit fields
├── plugins/
│   ├── constants.ts          # Markdown templates for new ADRs
│   ├── tc-types.ts           # Technical Credit field types
│   ├── tc-validator.ts       # TC schema validation
│   └── utils.ts              # String helpers (slugifyTitle, createShortTitle, ...)
├── diagnostics/
│   └── diagnostics.ts        # Turns src/adr/lint.ts findings into VS Code diagnostics
├── upgrade-command.ts        # "Upgrade to MADR 4.0": diff preview, Apply / Cancel
├── webview-html.ts           # The webview page and its Content Security Policy
├── smoke/                    # `npm run test:smoke` — opens the corpus in a real VS Code
└── test/
    ├── adr/                  # Scanner, frontmatter, reader, writer, upgrade, linter and webview-mapping tests
    ├── corpus/               # Corpus definition, no-op save suites (public + your private ADRs)
    ├── fixtures/             # Corpus ADRs: patterns, extension-generated, samples, legacy-tests
    ├── host/                 # The extension's panel and commands against an in-memory VS Code (vscode-mock.ts)
    ├── webview/              # The editor pages in headless Chrome, connected to the real panel
    ├── docs.test.ts          # Names in the docs (files, scripts, settings, commands) still exist
    ├── tc-validator.test.ts  # TC schema validation tests
    └── utils.test.ts         # Utility function tests

web/                          # Vue 3 webview components rendered inside the extension panel
snippets/snippets.json        # IntelliSense snippets (basic-madr, professional-madr)
docs/                         # Research artifacts (Bachelor thesis + summer school programme)
```

## Workflow

### Branching

* `master` is the integration branch — all merged work lands here.
* Feature work happens on a topic branch off `master`. Convention used during the summer school programme: `track-a-*`, `track-b-*`, etc. For external contributors, any descriptive branch name is fine.

### Before pushing

```bash
npm test                # build, lint, type-checks and every Jest suite
```

### Fixing a bug

1. Write a test that shows the bug, and check that it fails on the code as it is.
2. Fix the bug, and check that the test now passes.
3. Test it where the user meets it: a bug in the editor gets a test in `src/test/webview/` that checks the saved file, not only the message the page sends.

A test that never failed proves nothing: it may not exercise the bug at all. The same goes for a new test of a new feature: break the code it covers on purpose, see the test fail, then put the code back.

If CI fails but the tests pass on your machine, reproduce it in a fresh clone before guessing (`git clone`, then `npm ci`, `npm run package` and `npx jest --ci`). A working copy can hide differences, such as line endings (Git checks text files out with CRLF on Windows) or files an earlier build left behind.

### Commits

Use clear, imperative commit messages (`Add foo`, `Fix bar`, `Refactor baz`). Squash trivial fix-up commits before opening a PR.

### Pull requests

Use the [PR template](.github/pull_request_template.md). Required:

* Description of the change
* Test plan (what you ran, what you verified)
* Linked issue if applicable

All PRs are run through [CI](.github/workflows/ci.yml) — tests + compile must be green before merge.

## Adding a MADR field

Adding a field (for example a new optional section) touches these places, in order:

1. **Model**: add it to `AdrFields` in `src/adr/model.ts`, and its slot kind (prose, list or yaml).
2. **Section role**: if it is a section, add a heading matcher in `src/adr/roles.ts`, and add its `HEADING` and its place in `SECTION_ORDER` in `src/adr/write.ts`.
3. **Reader**: in `src/adr/formats/body.ts`, fill the field and record its slot.
4. **Comparison**: add an entry to `FIELD_CHECKS` and `FIELD_LABELS` in `src/adr/compare.ts`. The writer only edits fields that this check says changed.
5. **Writer**: if one of the existing slot kinds fits, `writeAdr` in `src/adr/write.ts` needs only a dispatch line. `createAdr` also needs to emit the field. A save is always verified by reading the result again, so a writer bug shows up as a refused save, not a damaged file.
6. **Webview**: map the field in both directions in `src/adr/webview.ts`, so that `fromWebview(toWebview(f), f)` still equals `f`. Then add a form component under `web/`.
7. **Linting**: if the field has format requirements, add a rule in `src/adr/lint.ts`.
8. **Templates**: update `src/plugins/constants.ts`, `snippets/snippets.json` and `templates/adr-authoring-guide.md`.
9. **Tests**: add a fixture under `src/test/fixtures/patterns/` and explicit expectations in `src/test/adr/read.test.ts`. Add an edit to `MUTATIONS` and `PAIR_EDITS` in `src/test/adr/edit-cases.ts`, so the corpus sweeps exercise it. Then update the read snapshot (`npx jest -u src/test/adr/read.test.ts`) and review the diff.

## Code style

* TypeScript: strict where possible; the project's `tsconfig.json` is authoritative
* All source is TypeScript; `src/adr/` must not import `vscode`, so it stays testable in Jest and usable from the webview bundle
* Indentation: tabs in TS/JS files (matches existing style)
* Linting: `npm run lint` runs ESLint over `src/` and `web/` (TypeScript and Vue). Fix all errors before opening a PR; `any` is an error, so give real types (a file that needs loose types says why in an `eslint-disable` comment)

## Reporting bugs

Open an issue using the [bug report template](.github/ISSUE_TEMPLATE/bug_report.md). Please include:

* What you expected to happen
* What actually happened
* Steps to reproduce (including a minimal MADR file if relevant)
* VS Code version and extension version

## Requesting features

Open an issue using the [feature request template](.github/ISSUE_TEMPLATE/feature_request.md). Be specific about the use case.

## Questions

If something in this guide is unclear or out of date, open an issue tagged `documentation`.
