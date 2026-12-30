/**
 * @jest-environment node
 */
import { readAdr } from "../../adr/read";
import { afterBecause, madrStatus, upgradeToMadr4, UpgradeResult } from "../../adr/upgrade";
import { writeAdr } from "../../adr/write";
import { publicCorpus, variant } from "../corpus/corpus";

const CORPUS = publicCorpus();
const lines = (...l: string[]) => l.join("\n") + "\n";
const file = (id: string) => CORPUS.find((f) => f.id === id)!.lf;

function upgraded(text: string): string {
	const r = upgradeToMadr4(text);
	if (r.kind !== "upgraded") {
		throw new Error(`expected an upgrade, got ${JSON.stringify(r)}`);
	}
	return r.text;
}

const refusal = (r: UpgradeResult) => (r.kind === "refused" ? r.reason : `not refused: ${r.kind}`);

describe("every older-format ADR in the corpus", () => {
	const older = CORPUS.filter((f) => readAdr(f.lf).format !== "madr4");

	test("the corpus has older-format ADRs to upgrade", () => {
		expect(older.length).toBeGreaterThanOrEqual(5);
	});

	// The upgrade verifies itself (MADR 4.0, same fields); these check what comes after it.
	test.each(older.map((f) => [f.id, f.lf] as const))("%s upgrades, then reads, saves and upgrades as MADR 4.0", (_, text) => {
		const result = upgradeToMadr4(text);
		expect(result.kind).toBe("upgraded");
		const after = (result as Extract<UpgradeResult, { kind: "upgraded" }>).text;
		const parsed = readAdr(after);
		expect(writeAdr(after, parsed.fields, parsed.fields).edits).toEqual([]);
		expect(upgradeToMadr4(after)).toEqual({ kind: "already" });
	});

	test.each(older.flatMap((f) => (["crlf", "bom"] as const).map((v) => [f.id, v, f] as const)))(
		"%s (%s) keeps its line endings and BOM",
		(_, v, f) => {
			expect(upgraded(variant(f, v))).toBe(variant({ id: "", lf: upgraded(f.lf) }, v));
		}
	);

	test("MADR 4.0 ADRs are already upgraded", () => {
		for (const f of CORPUS.filter((c) => readAdr(c.lf).format === "madr4")) {
			expect(upgradeToMadr4(f.lf)).toEqual({ kind: "already" });
		}
	});
});

describe("what the upgrade writes", () => {
	test.each([
		"patterns/madr2-metadata-bullets.md",
		"patterns/madr2-technical-story.md",
		"patterns/madr3-deciders.md",
		"patterns/nygard.md",
		"patterns/nygard-superseded.md",
		"legacy/jabref-03-use-plain-junit5-for-advanced-test-assertions.md",
	])("%s", (id) => {
		expect(upgraded(file(id))).toMatchSnapshot();
	});

	test("unknown MADR 2 bullets stay under the title", () => {
		const text = lines("# T", "", "* Status: accepted", "* Tags: storage", "", "## Context and Problem Statement", "", "x");
		expect(upgraded(text)).toBe(lines("---", "status: accepted", "---", "", "# T", "", "* Tags: storage", "", "## Context and Problem Statement", "", "x"));
	});

	test("Nygard Consequences that don't follow Decision move under it", () => {
		const text = lines(
			"# 2. T",
			"",
			"## Status",
			"",
			"Accepted",
			"",
			"## Decision",
			"",
			"We do it.",
			"",
			"## Context",
			"",
			"Why.",
			"",
			"## Consequences",
			"",
			"It works."
		);
		expect(upgraded(text)).toBe(
			lines(
				"---",
				"status: accepted",
				"---",
				"",
				"# T",
				"",
				"## Decision Outcome",
				"",
				"We do it.",
				"",
				"### Consequences",
				"",
				"It works.",
				"",
				"## Context and Problem Statement",
				"",
				"Why."
			)
		);
	});

	test("moved lines go after existing More Information text, before a v0.2.4 link list", () => {
		const text = lines(
			"# T",
			"",
			"* Status: accepted",
			"",
			"Technical Story: #7",
			"",
			"## More Information",
			"",
			"See the wiki.",
			"",
			"* [Docs](https://example.com)"
		);
		const after = upgraded(text);
		expect(after).toContain("See the wiki.\n\nTechnical Story: #7\n\n* [Docs](https://example.com)\n");
		expect(readAdr(after).fields.links).toEqual(["[Docs](https://example.com)"]);
	});
});

describe("nothing is lost (audit 2026-12)", () => {
	test("Nygard Status content that isn't the status paragraph moves to More Information", () => {
		const after = upgraded(lines("# T", "", "## Status", "", "* Accepted 2020", "", "## Context", "", "C", "", "## Decision", "", "D"));
		expect(after).toContain("## More Information\n\n* Accepted 2020\n");
	});

	test("a comment in Nygard Status is kept, and the paragraph after it is still the status", () => {
		const after = upgraded(
			lines("# T", "", "## Status", "", "<!-- by board vote -->", "Accepted", "", "## Context", "", "C", "", "## Decision", "", "D")
		);
		expect(readAdr(after).fields.status).toBe("accepted");
		expect(after).toContain("<!-- by board vote -->");
	});

	test("split consequences at the end of a file without a final newline", () => {
		const text = "# T\n\n## Decision Outcome\n\n### Positive Consequences\n\n* Fast\n\n### Negative Consequences\n\n* Slow";
		expect(upgraded(text)).toBe(
			"# T\n\n## Decision Outcome\n\n### Consequences\n\n* Good, because fast\n* Bad, because slow"
		);
	});

	test("split consequences at the end of a file leave no extra blank line", () => {
		const text = "# T\n\n## Decision Outcome\n\n### Positive Consequences\n\n* Fast\n\n### Negative Consequences\n\n* Slow\n";
		expect(upgraded(text)).toMatch(/\* Bad, because slow\n$/);
	});

	test.each([
		["metadata bullets separated by a blank line", "# T\n\n* Status: x\n\n* Date: 2020\n"],
		["a Technical Story line before the metadata bullets", "# T\n\nTechnical Story: T\n\n* Status: x\n"],
	])("%s", (_name, text) => {
		const after = upgraded(text);
		expect(readAdr(after).format).toBe("madr4");
		expect(after).toMatch(/^---\n/);
	});
});

describe("what older files hold besides their format (audit 2026-12)", () => {
	test("comments in MADR 2 consequence sections go above the merged list, in order", () => {
		const text = lines(
			"# T", "", "## Decision Outcome", "", "### Positive Consequences", "", "<!-- measured in CI -->", "* Fast", "",
			"### Negative Consequences", "", "<!-- see #12 -->", "", "* Slow"
		);
		expect(upgraded(text)).toBe(
			lines("# T", "", "## Decision Outcome", "", "### Consequences", "", "<!-- measured in CI -->", "", "<!-- see #12 -->", "", "* Good, because fast", "* Bad, because slow")
		);
	});

	test("a Nygard ADR keeps its Decision Drivers, More Information and Links sections", () => {
		const text = lines(
			"# T", "", "## Status", "", "Accepted", "", "## Context", "", "C", "", "## Decision Drivers", "", "* speed", "",
			"## Decision", "", "We do it.", "", "## More Information", "", "M", "", "## Links", "", "* x"
		);
		const after = readAdr(upgraded(text)).fields;
		expect(after.decisionDrivers).toEqual(["speed"]);
		expect(after.decisionOutcome.explanation).toBe("We do it.");
		expect(after.moreInformation).toBe("M");
		expect(after.links).toEqual(["x"]);
	});

	test("a tab after a bullet marker is kept", () => {
		const text = lines("# T", "", "## Decision Outcome", "", "### Positive Consequences", "", "*\tFast builds");
		expect(upgraded(text)).toBe(lines("# T", "", "## Decision Outcome", "", "### Consequences", "", "*\tGood, because fast builds"));
	});
});

describe("refusals", () => {
	test("metadata in both the frontmatter and the body", () => {
		const text = lines("---", "status: proposed", "---", "", "# T", "", "* Status: accepted");
		expect(refusal(upgradeToMadr4(text))).toMatch(/already has status/);
	});

	test("frontmatter that can't be edited safely", () => {
		const text = lines("---", "a: &x 1", "b: *x", "---", "", "# T", "", "* Status: accepted");
		expect(refusal(upgradeToMadr4(text))).toMatch(/can't be edited safely/);
	});

	test("a Positive Consequences section with text besides its list", () => {
		const text = lines("# T", "", "## Decision Outcome", "", "x", "", "### Positive Consequences", "", "Intro.", "", "* fast");
		expect(refusal(upgradeToMadr4(text))).toMatch(/more than one bulleted list/);
	});

	test("a numbered Positive Consequences list", () => {
		const text = lines("# T", "", "## Decision Outcome", "", "x", "", "### Positive Consequences", "", "1. fast");
		expect(refusal(upgradeToMadr4(text))).toMatch(/numbered list/);
	});

	test("frontmatter with a YAML syntax error", () => {
		const text = lines("---", "status: [accepted", "---", "", "# T", "", "* Status: accepted");
		expect(refusal(upgradeToMadr4(text))).toMatch(/can't be edited safely/);
	});

	const nygard = (...extra: string[]) =>
		lines("# 1. Use X", "", "## Status", "", "Accepted", "", "## Context", "", "Why.", "", ...extra);

	test("a Nygard Status section with subsections", () => {
		const text = lines("# 1. Use X", "", "## Status", "", "Accepted", "", "### History", "", "Proposed first.", "", "## Context", "", "Why.", "", "## Decision", "", "X.");
		expect(refusal(upgradeToMadr4(text))).toMatch(/Status section has subsections/);
	});

	test("a Nygard Consequences section with subsections", () => {
		const text = nygard("## Decision", "", "X.", "", "## Consequences", "", "### Later", "", "More work.");
		expect(refusal(upgradeToMadr4(text))).toMatch(/Consequences section has subsections/);
	});

	// Without a Decision section the file isn't read as Nygard (formats/detect.ts), so there is nothing to upgrade.
	test("Status, Context and Consequences without Decision are not read as Nygard", () => {
		const text = nygard("## Consequences", "", "Faster builds.");
		expect(readAdr(text).format).toBe("madr4");
		expect(upgradeToMadr4(text).kind).toBe("already");
	});
});

describe("text rules", () => {
	test("afterBecause lowercases only an ordinary capitalised first word", () => {
		expect(afterBecause("Editors highlight mistakes")).toBe("editors highlight mistakes");
		expect(afterBecause("A cache is added")).toBe("a cache is added");
		expect(afterBecause("JSON has no comments")).toBe("JSON has no comments");
		expect(afterBecause("iOS needs a new build")).toBe("iOS needs a new build");
		expect(afterBecause("I think so")).toBe("I think so");
		expect(afterBecause("faster builds")).toBe("faster builds");
	});

	test("madrStatus maps Nygard statuses", () => {
		expect(madrStatus("Accepted")).toBe("accepted");
		expect(madrStatus("Deprecated.")).toBe("deprecated");
		expect(madrStatus("Superseded by [9. Webhooks](0009-webhooks.md)")).toBe("superseded");
		expect(madrStatus("On hold until Q3")).toBe("On hold until Q3");
	});
});
