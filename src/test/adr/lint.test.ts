/**
 * @jest-environment node
 *
 * The ADR linter follows the reader and the authoring guide (audit 2026-12).
 */
import { lintAdr } from "../../adr/lint";
import { publicCorpus, variant } from "../corpus/corpus";

const lines = (...l: string[]) => l.join("\n") + "\n";
const codes = (text: string) => lintAdr(text).map((f) => f.code);
const at = (text: string, code: string) => lintAdr(text).filter((f) => f.code === code).map((f) => f.start.line + 1);
/** The text each finding with `code` marks (findings on one line). */
const marked = (text: string, code: string) =>
	lintAdr(text)
		.filter((f) => f.code === code)
		.map((f) => text.split("\n")[f.start.line].slice(f.start.character, f.end.character));

/** A MADR 4.0 ADR the guide is happy with. */
const GOOD = lines(
	"---",
	"status: accepted",
	"date: 2026-01-01",
	"tc-benefit: Notes can move to another tool without a migration",
	"tc-category: modularity",
	"tc-conditions: Holds while notes stay plain Markdown",
	"tc-signals:",
	"  - reduced-change-scope",
	"tc-confidence: 4",
	"tc-status: anticipated",
	"---",
	"",
	"# Use sentence case for titles",
	"",
	"## Context and problem statement",
	"",
	"Why.",
	"",
	"## Considered Options",
	"",
	"* Plain files — one Markdown file per note",
	"* A database",
	"",
	"## Decision Outcome",
	"",
	'Chosen option: "Plain files", because they diff well.',
	"",
	"### Consequences",
	"",
	"* Good, because simple",
	"* Neutral, because nothing changes for readers",
	"* Bad/deferred, because search comes later",
	"",
	"## Pros and Cons of the Options",
	"",
	"### Plain files",
	"",
	"* Good, because readable",
	"* Neutral, because familiar",
	"",
	"## Follow-up: review (2026-06)",
	"",
	"Anything goes here."
);

test("an ADR that follows the guide gets no findings (sentence case, Neutral, Bad/deferred, Name — description)", () => {
	expect(lintAdr(GOOD)).toEqual([]);
});

test("Windows line endings give the same findings as LF, for every corpus file", () => {
	for (const file of publicCorpus()) {
		expect([file.id, lintAdr(variant(file, "crlf"))]).toEqual([file.id, lintAdr(file.lf)]);
	}
});

describe("bullets", () => {
	test("a consequence or pro/con without Good/Neutral/Bad is marked, on its own line", () => {
		const text = GOOD.replace("* Neutral, because nothing changes for readers", "* nothing changes").replace("* Neutral, because familiar", "* familiar");
		expect(at(text, "madr-consequence-bullet-malformed")).toEqual([31]);
		expect(at(text, "madr-option-argument-bullet-malformed")).toEqual([39]);
	});

	test("MADR 2 Positive/Negative bullets carry no prefix and aren't marked", () => {
		const text = lines("# T", "", "* Status: accepted", "", "## Context and Problem Statement", "", "C", "", "## Considered Options", "", "* A", "",
			"## Decision Outcome", "", 'Chosen option: "A", because ok.', "", "### Positive Consequences", "", "* fast", "", "### Negative Consequences", "", "* slow");
		expect(lintAdr(text)).toEqual([]);
	});
});

describe("sections, by the ADR's own format", () => {
	test("a missing MADR section is marked", () => {
		expect(codes(GOOD.replace("## Considered Options", "## Options we looked at"))).toContain("madr-no-considered-options-subheader");
	});

	test("an empty section is marked; a comment alone counts as empty; an absent optional section isn't", () => {
		const text = lines("# T", "", "## Context and Problem Statement", "", "<!-- describe it -->", "", "## Considered Options", "", "* A", "",
			"## Decision Outcome", "", 'Chosen option: "A", because ok.', "", "### Confirmation", "");
		expect(codes(text).sort()).toEqual(["madr-no-confirmation-value", "madr-no-context-and-problem-statement-value"]);
	});

	test("a Nygard ADR is checked for Nygard's sections, and its plain consequences aren't marked", () => {
		const nygard = lines("# 1. Use A", "", "## Status", "", "Accepted", "", "## Context", "", "Why.", "", "## Decision", "", "We use A.", "", "## Consequences", "", "* it works");
		expect(lintAdr(nygard)).toEqual([]);
		expect(lintAdr(nygard.replace("## Consequences\n\n* it works\n", "")).map((f) => f.message)).toEqual([
			"ADR does not have a '## Consequences' section.",
		]);
	});
});

test("what the reader couldn't use is marked where it is, with a code for each kind: an unknown chosen option, a Pros and Cons heading that matches no option", () => {
	const text = GOOD.replace('Chosen option: "Plain files"', 'Chosen option: "Plain file"').replace("### Plain files", "### Plain-ish files");
	expect(at(text, "adr-chosen-option-unknown")).toEqual([26]);
	expect(at(text, "adr-pros-and-cons-unmatched")).toEqual([36]);
});

describe("frontmatter", () => {
	test("unknown Technical Credit values are flagged as information on the value itself; built-in ones aren't", () => {
		const text = GOOD.replace("tc-category: modularity", "tc-category: reliability").replace("  - reduced-change-scope", "  - reduced-change-scope\n  - fewer-pages").replace("tc-status: anticipated", "tc-status: maybe");
		const found = lintAdr(text).filter((f) => f.code === "tc-unknown-value");
		expect(found.map((f) => [f.severity, f.start.line + 1, f.message.split(" ")[0]])).toEqual([
			["information", 5, "'reliability'"],
			["information", 9, "'fewer-pages'"],
			["information", 11, "'maybe'"],
		]);
		expect(marked(text, "tc-unknown-value")).toEqual(["reliability", "fewer-pages", "maybe"]);
		expect(marked(GOOD.replace("tc-signals:\n  - reduced-change-scope", "tc-signals: [reduced-change-scope, fewer-pages]"), "tc-unknown-value")).toEqual(["fewer-pages"]);
	});

	test("a confidence that isn't a whole number from 1 to 5 is marked on its value", () => {
		expect(marked(GOOD.replace("tc-confidence: 4", "tc-confidence: 7"), "tc-confidence-out-of-range")).toEqual(["7"]);
		expect(marked(GOOD.replace("tc-confidence: 4", "tc-confidence: high"), "tc-confidence-out-of-range")).toEqual(["high"]);
	});

	test("a missing or empty required TC key is marked: on its line when empty, on the frontmatter's first line when absent", () => {
		const text = GOOD.replace("tc-benefit: Notes can move to another tool without a migration\n", "").replace("tc-conditions: Holds while notes stay plain Markdown", "tc-conditions:").replace("tc-confidence: 4", "tc-confidence: ''");
		const found = lintAdr(text).filter((f) => f.code === "tc-missing-required");
		expect(found.map((f) => [f.severity, f.start.line + 1, f.message.split(":")[0]])).toEqual([
			["warning", 1, "Technical Credit needs tc-benefit"],
			["warning", 5, "Technical Credit needs tc-conditions"],
			["warning", 8, "Technical Credit needs tc-confidence"],
		]);
		expect(codes(text)).not.toContain("tc-confidence-out-of-range");
	});

	test("an ADR without any tc-* key isn't asked for Technical Credit", () => {
		const noTc = GOOD.split("\n").filter((l) => !/^(tc-|  - )/.test(l)).join("\n");
		expect(lintAdr(noTc)).toEqual([]);
	});

	test("frontmatter the editor can't change (YAML anchors) is marked once", () => {
		expect(codes(GOOD.replace("date: 2026-01-01", "date: &d 2026-01-01\nupdated: *d"))).toEqual(["adr-frontmatter-read-only"]);
	});
});
