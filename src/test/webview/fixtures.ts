/** ADRs the webview tests open: the pattern fixtures, and two shapes that exist only here. */
import * as fs from "fs";
import * as path from "path";
import { REPO } from "./bridge";

// As LF whatever the checkout (Git makes them CRLF on Windows), so every machine tests the same
// text; tests that need CRLF convert with `crlf`.
const fixture = (rel: string) => fs.readFileSync(path.join(REPO, "src/test/fixtures", rel), "utf8").replace(/\r\n/g, "\n");

/** The text with Windows line endings. */
export const crlf = (text: string) => text.replace(/\r?\n/g, "\r\n");

export const MADR4 = fixture("patterns/consequence-mix.md");
export const MADR4_TC = fixture("patterns/yaml-styles.md");
export const MADR3 = fixture("patterns/madr3-deciders.md");
export const MADR2 = fixture("patterns/madr2-metadata-bullets.md");
export const NYGARD = fixture("patterns/nygard.md");
export const GROUPED = fixture("patterns/grouped-options.md");
export const TECH_DEBT = fixture("patterns/known-tech-debt.md");
export const HARD_WRAPPED = fixture("patterns/hard-wrapped-bullets.md");
export const FENCES = fixture("patterns/code-fence-and-comments.md");
export const BOLD_LEAD_IN = fixture("patterns/bold-lead-in-outcome.md");
export const SAMPLE = fixture("samples/0001-use-repository-pattern.md");

/** Frontmatter with a YAML error: read-only fields, the rest editable. */
export const YAML_ERRORS = [
	"---",
	"status: accepted",
	"date: 2026-01-01",
	'decision-makers: [Sam, "Alex',
	"tc-benefit: broken",
	"---",
	"",
	"# Use YAML With Errors",
	"",
	"## Context and Problem Statement",
	"",
	"The frontmatter of this ADR is broken.",
	"",
	"## Considered Options",
	"",
	"* Alpha",
	"* Beta",
	"",
	"## Decision Outcome",
	"",
	'Chosen option: "Alpha", because it works.',
	"",
].join("\n");

/** Consequences written as a paragraph (edited as text). */
export const PROSE_CONSEQUENCES = [
	"# Use Prose Consequences",
	"",
	"## Context and Problem Statement",
	"",
	"Consequences can be written as a paragraph.",
	"",
	"## Considered Options",
	"",
	"* Alpha",
	"* Beta",
	"",
	"## Decision Outcome",
	"",
	'Chosen option: "Alpha", because it is simpler.',
	"",
	"### Consequences",
	"",
	"Builds get faster, and the release notes need one more line.",
	"",
].join("\n");
