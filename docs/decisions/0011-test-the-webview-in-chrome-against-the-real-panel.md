---
status: accepted
date: 2026-12-29
decision-makers: [Naftali Caplan]
consulted: []
informed: []
tc-schema-version: 1
tc-benefit: A change to the editor pages, the panel or the writer is checked the way a user meets it (typing, clicking, saving, switching pages), so bugs like the lost scroll position or merged bullets are caught before release instead of by hand.
tc-category: automation
tc-conditions: Holds while the tests keep driving the real WebPanel and the built pages; a second copy of the extension's behaviour in the tests would drift, as the audit's harness did.
tc-signals: [defect-reduction]
tc-signals-note: Check after the pre-release; editor bugs reported by users should be ones no webview test covers, and each fixed one should get a test.
tc-confidence: 4
tc-status: anticipated
tc-related: [ADR-0006, ADR-0008]
---

# Test the Webview in Chrome Against the Real Panel

## Context and Problem Statement

The editor pages (`web/`, ADR-0006) had no automated tests. A scroll bug in the overview passed type-checking, the unit suites and the VS Code smoke test, and the audit of 2026-12-28 then found more page bugs by hand-driven runs in headless Chrome (merged bullets, a comma that couldn't be typed, a rename applied to the wrong option). That harness answered the page's messages with its own copy of `src/WebPanel.ts`, which drifted from the real one during the fixes.

How should the editor pages be tested from now on?

## Decision Drivers

* Test what a user does: type, click, drag, save, switch pages
* Check the file that is written, not only the message the page sends
* No second copy of the extension's behaviour to keep in step
* Run with `npm test` and on CI, on Windows, Linux and macOS, without downloading a browser

## Considered Options

* The built pages in headless Chrome, connected to the real WebPanel on the VS Code mock
* The built pages in headless Chrome, with a fake extension in the page
* Vue component tests in jsdom
* Tests in VS Code itself (the smoke test's approach)

## Decision Outcome

Chosen option: "The built pages in headless Chrome, connected to the real WebPanel on the VS Code mock", because it tests the pages, the panel and the writer together as a user meets them, and the only stand-in is the in-memory VS Code the host tests already use.

`src/test/webview/bridge.ts` loads the HTML the panel sets into Chrome (or Edge) with puppeteer-core, delivers the panel's messages to the page and the page's `vscode.postMessage` calls to the panel, and keeps `vscode.setState` across page loads as VS Code does. Messages for a page that has been replaced are dropped. The real Content Security Policy is used, so a blocked script or style fails the tests through the console errors they collect. Decisions that come with it:

* puppeteer-core 24, the last version with a CommonJS build: Jest 28 can't load the ESM-only 25+. It uses the installed Chrome or Edge (`CHROME_PATH` to choose one). Without a browser the tests are skipped locally and fail on CI.
* The tests need a built webview; they fail with a message if `dist/web` is older than its sources. CI builds before testing.
* Tests check the saved file: `single-edits.test.ts` reads it back and requires exactly the edited fields to differ.
* The audit's harness checks are ported (round trips, single edits, lists, titles, status and date, TC, older formats, Add ADR, the overview's scroll position).

### Consequences

* Good, because the bugs the audit found by hand now have tests, and two of them were shown to fail when their fix is taken out.
* Good, because checking the written file found a bug the harness's message checks had passed (turning grouped options into one plain list is refused).
* Neutral, because the webview suites take about 95 s of test time, which Jest spreads over its workers; the whole Jest run took 2 minutes on the maintainer's machine (2026-12-29).
* Bad, because the tests depend on CSS selectors in the pages, so restructuring a page means updating its tests.
* Bad, because puppeteer-core stays on version 24 until Jest is upgraded.

### Confirmation

The webview suites run in `npm test` and on CI. Taking out the overview's scroll restore and the basic editor's rename check made their tests fail (checked on 2026-12-29).

## Pros and Cons of the Options

### The built pages in headless Chrome, connected to the real WebPanel on the VS Code mock

* Good, because pages, panel and writer are tested together
* Good, because nothing in the tests copies the extension's behaviour
* Bad, because it needs a browser and a built webview

### The built pages in headless Chrome, with a fake extension in the page

* Good, because the pages can be tested without the extension's code
* Bad, because the fake must copy WebPanel's replies and drifts (it did during the audit)
* Bad, because it checks messages, not the file written

### Vue component tests in jsdom

* Good, because they are fast and need no browser
* Bad, because jsdom has no layout, scrolling or real drag and drop, which is where the bugs were
* Bad, because components are tested without the panel and the writer

### Tests in VS Code itself

* Good, because nothing is a stand-in
* Bad, because a webview's page can't be driven from a VS Code extension test, and each run starts VS Code

## More Information

The audit's harness was at `C:\dev\tc-audit\webview-dynamic\harness` (not in the repository).

## Links

* Tests the pages of [ADR-0006](0006-use-vue3-for-webview-ui.md) and the writer of [ADR-0008](0008-tolerant-reader-and-edit-in-place-writer.md)
