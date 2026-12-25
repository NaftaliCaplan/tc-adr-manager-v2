/**
 * @jest-environment node
 */
import * as fs from "fs";
import * as path from "path";
import fc from "fast-check";
import { Position } from "../../adr/edits";
import { ParsedAdr, Slot } from "../../adr/model";
import { comparable, itemText, matchOption, parseArg, samePeople } from "../../adr/normalise";
import { readAdr } from "../../adr/read";
import { scan } from "../../adr/scan";
import { publicCorpus, variant, VARIANTS } from "../corpus/corpus";

const ROOT = path.join(__dirname, "..", "..", "..");
const FIXTURES = path.join(__dirname, "..", "fixtures");
const fixture = (dir: string, name: string) => readAdr(fs.readFileSync(path.join(FIXTURES, dir, name), "utf8"));
const unrecognised = (adr: ParsedAdr) => adr.sections.filter((s) => s.role === null).map((s) => s.title);
const kinds = (args: { kind: string }[]) => args.map((a) => a.kind);

const spanText = (adr: ParsedAdr, slot: Slot | undefined): string => {
	if (!slot || slot.kind !== "span") {
		throw new Error(`not a span: ${JSON.stringify(slot)}`);
	}
	const out: string[] = [];
	for (let l = slot.start.line; l <= slot.end.line; l++) {
		const t = adr.doc.lines[l].text;
		out.push(t.slice(l === slot.start.line ? slot.start.character : 0, l === slot.end.line ? slot.end.character : t.length));
	}
	return out.join("\n");
};

const adr = (...lines: string[]) => readAdr(lines.join("\n") + "\n");

describe("normalise", () => {
	test("itemText joins wrapped lines but keeps nested bullets, fences and paragraphs", () => {
		expect(itemText("Good, because one\ntwo\nthree")).toBe("Good, because one two three");
		expect(itemText("parent\n- child one\n  continued\n- child two")).toBe("parent\n- child one continued\n- child two");
		expect(itemText("intro\n\nsecond paragraph")).toBe("intro\n\nsecond paragraph");
		expect(itemText("code:\n```\nkeep  this\nas is\n```")).toBe("code:\n```\nkeep  this\nas is\n```");
	});

	test("parseArg reads Good/Neutral/Bad prefixes in any case; anything else is plain", () => {
		expect(parseArg("Good, because it is fast")).toEqual({ kind: "good", text: "it is fast" });
		expect(parseArg("neutral, because meh")).toEqual({ kind: "neutral", text: "meh" });
		expect(parseArg("BAD, because slow")).toEqual({ kind: "bad", text: "slow" });
		expect(parseArg("The index lives in the cache")).toEqual({ kind: "plain", text: "The index lives in the cache" });
	});

	test("parseArg keeps a qualifier after a slash", () => {
		expect(parseArg("Bad/deferred, because skin tone isn't handled yet")).toEqual({
			kind: "bad",
			qualifier: "deferred",
			text: "skin tone isn't handled yet",
		});
		expect(parseArg("Good/partial , because mostly")).toEqual({ kind: "good", qualifier: "partial", text: "mostly" });
		expect(parseArg("Bad/, because x")).toEqual({ kind: "plain", text: "Bad/, because x" });
		expect(parseArg("Bad tags silently corrupt results")).toEqual({ kind: "plain", text: "Bad tags silently corrupt results" });
	});

	test("comparable ignores wrapping, CRLF and edge whitespace but keeps paragraphs", () => {
		expect(comparable("  one\r\ntwo  \n\n three ")).toBe("one two\n\nthree");
		expect(samePeople(["Sam", "Alex"], ["Alex", " Sam "])).toBe(true);
		expect(samePeople(["Sam"], ["Sam", "Alex"])).toBe(false);
	});

	test("matchOption: exact, then prefix before a separator, then case-insensitive", () => {
		const titles = ["Silent tagging — camera captures, AI tags", "Full monochrome terminal: single accent", "YAML", "Plain JSON"];
		expect(matchOption("Silent tagging", titles)).toBe(0);
		expect(matchOption("Full monochrome terminal", titles)).toBe(1);
		expect(matchOption("plain json", titles)).toBe(3);
		expect(matchOption("MADR", ["[MADR](https://adr.github.io/madr/)", "Other"])).toBe(0);
		expect(matchOption("Plain", titles)).toBe(-1);
		expect(matchOption("", titles)).toBe(-1);
	});
});

describe("readAdr: pattern fixtures", () => {
	test("hard-wrapped bullets: chosen option, joined consequences", () => {
		const r = fixture("patterns", "hard-wrapped-bullets.md");
		expect(r).toMatchObject({ format: "madr4", chosenOptionSource: "explicit", outcomeShape: "standard", warnings: [] });
		expect(r.fields.decisionOutcome.chosenOption).toBe("One Merge Module Behind a Plain Function");
		expect(r.fields.decisionOutcome.explanation).toMatch(/^it keeps the sync loop independent of\nnote types/);
		expect(kinds(r.fields.decisionOutcome.consequences)).toEqual(["good", "good", "bad", "bad"]);
		expect(r.fields.decisionOutcome.consequences[0].text).toBe(
			"`merge(base, ours, theirs)` is a pure function, so it is tested with plain fixtures and never needs a network or a database"
		);
		expect(r.fields.decisionDrivers).toHaveLength(3);
		expect(r.fields.tc).toMatchObject({ category: "abstraction", signals: ["reduced-change-scope", "interface-stability"] });
	});

	test("bold lead-in outcome: free-form, nothing inferred", () => {
		const r = fixture("patterns", "bold-lead-in-outcome.md");
		expect(r).toMatchObject({ chosenOptionSource: "none", outcomeShape: "freeform", warnings: [] });
		expect(r.fields.decisionOutcome.chosenOption).toBe("");
		expect(r.fields.decisionOutcome.explanation).toMatch(/^\*\*Storage\*\* — migrated/);
		expect(r.fields.decisionOutcome.explanation).toMatch(/"Retake Photo"\.$/);
		expect(kinds(r.fields.decisionOutcome.consequences)).toEqual(["good", "bad", "neutral"]);
	});

	test("known tech debt is a field; Follow-ups are left alone", () => {
		const r = fixture("patterns", "known-tech-debt.md");
		expect(r.fields.knownTechDebt).toHaveLength(3);
		expect(r.fields.knownTechDebt[0]).toMatch(/— resolved in ADR-0012$/);
		expect(unrecognised(r)).toEqual([
			"Follow-up: spacing consistency pass (2026-05-21)",
			"Follow-up: on-device feedback (2026-05-22)",
		]);
		expect(r.fields.consideredOptions.map((o) => o.args.length)).toEqual([2, 2, 2]);
	});

	test("neutral and unprefixed consequences keep their place; More Information before Pros and Cons", () => {
		const r = fixture("patterns", "consequence-mix.md");
		expect(kinds(r.fields.decisionOutcome.consequences)).toEqual(["good", "neutral", "bad", "plain"]);
		expect(r.fields.moreInformation).toMatch(/^This decision should be revisited/);
		expect(kinds(r.fields.consideredOptions[0].args)).toEqual(["good", "neutral", "bad"]);
		expect(r.fields.decisionMakers).toEqual(["Sam Rivera, Alex Kim"]); // a scalar is never split
	});

	test("YAML styles: scalar signals become a list; unknown keys are ignored", () => {
		const r = fixture("patterns", "yaml-styles.md");
		expect(r.fields.tc).toMatchObject({ signals: ["user-research-integration"], related: ["ADR-0003"], confidence: 2 });
		expect(r.fields.decisionMakers).toEqual(["Sam Rivera", "Alex Kim"]);
		expect(r.slots["yaml.nav_order"]).toEqual({ kind: "yaml", key: "nav_order" });
	});

	test("code fences stay in Context; unknown sections are listed", () => {
		const r = fixture("patterns", "code-fence-and-comments.md");
		expect(r.fields.contextAndProblemStatement).toMatch(/```markdown\n## feat: add checklist notes/);
		expect(unrecognised(r)).toEqual(["Rollout notes", "Week 1", "Week 2"]);
	});

	test("grouped options are free-form", () => {
		const r = fixture("patterns", "grouped-options.md");
		expect(r).toMatchObject({ optionsShape: "freeform", outcomeShape: "freeform" });
		expect(r.fields.consideredOptions.map((o) => o.title)).toHaveLength(4);
		expect(r.slots.options.kind).toBe("span");
	});

	test("formats are detected", () => {
		expect(fixture("patterns", "madr2-metadata-bullets.md").format).toBe("madr2");
		expect(fixture("patterns", "madr3-deciders.md").format).toBe("madr3");
		expect(fixture("patterns", "nygard.md").format).toBe("nygard");
		expect(fixture("patterns", "consequence-mix.md").format).toBe("madr4");
	});
});

describe("readAdr: older formats", () => {
	const people = (r: ParsedAdr) => [r.fields.decisionMakers, r.fields.consulted, r.fields.informed];

	test("MADR 2: metadata bullets, a wrapped Deciders bullet and Technical Story", () => {
		const r = fixture("patterns", "madr2-technical-story.md");
		expect(r.traits).toEqual({ metadata: "bullets", consequences: "split", decidersKey: "decision-makers" });
		expect(r.fields.status).toBe("proposed");
		expect(r.fields.date).toBe("2024-03-18");
		expect(people(r)).toEqual([["Priya Natarajan", "Tomás Ortega", "Lee Wong", "Dana Okafor"], [], []]);
		expect(spanText(r, r.slots["meta.status"])).toBe("proposed");
		expect(spanText(r, r.slots["meta.decisionMakers"])).toBe("Priya Natarajan, Tomás Ortega, Lee Wong,\n  Dana Okafor");
		expect(spanText(r, r.slots.technicalStory)).toMatch(/^Technical Story: Opening a large folder/);
		expect(unrecognised(r)).toEqual([]);
		expect(r.warnings).toEqual([]);
	});

	test("MADR 2: Positive/Negative Consequences are good and bad, in file order, with no prefix", () => {
		const r = fixture("patterns", "madr2-technical-story.md");
		expect(r.fields.decisionOutcome.consequences).toEqual([
			{ kind: "bad", text: "The cache grows until it is pruned." },
			{ kind: "good", text: "Large folders open in under a second after the first visit." },
			{ kind: "good", text: "Moving a file does not invalidate its thumbnail." },
		]);
		expect(r.slots["outcome.consequences.bad"].kind).toBe("list");
		expect(r.slots["outcome.consequences.good"].kind).toBe("list");
		expect(r.slots["outcome.consequences"]).toBeUndefined();
	});

	test("MADR 2: other bullets and repeated labels in the metadata list are left alone", () => {
		const r = adr("# T", "", "* Status: accepted", "* Tags: storage", "* Status: rejected", "* Neutral, because x");
		expect(r.fields.status).toBe("accepted");
		expect(Object.keys(r.slots).filter((k) => k.startsWith("meta."))).toEqual(["meta.status"]);
	});

	test("mixed: Jekyll frontmatter with Positive/Negative Consequences keeps metadata in the frontmatter", () => {
		const r = fixture("legacy-tests", "jabref-03-use-plain-junit5-for-advanced-test-assertions.md");
		expect(r.traits).toEqual({ metadata: "frontmatter", consequences: "split", decidersKey: "decision-makers" });
		expect(r.format).toBe("madr2");
		expect(kinds(r.fields.decisionOutcome.consequences)).toContain("good");
	});

	test("a Consequences section wins over Positive/Negative sections beside it", () => {
		const r = adr("# T", "", "## Decision Outcome", "", "x", "", "### Positive Consequences", "", "* a", "", "### Consequences", "", "* Good, because b");
		expect(r.traits.consequences).toBe("prefixed");
		expect(r.fields.decisionOutcome.consequences).toEqual([{ kind: "good", text: "b" }]);
		expect(unrecognised(r)).toEqual(["Positive Consequences"]);
		expect(r.warnings.map((w) => w.message)).toEqual(['"Positive Consequences" ignored: this ADR has a Consequences section']);
	});

	test("MADR 3: `deciders` in the frontmatter are the decision makers", () => {
		const r = fixture("patterns", "madr3-deciders.md");
		expect(r.traits).toEqual({ metadata: "frontmatter", consequences: "prefixed", decidersKey: "deciders" });
		// A single YAML value is never split on commas (same rule as `decision-makers`).
		expect(people(r)).toEqual([["Morgan Lee, Avi Shah"], ["Platform team"], ["Support", "Docs"]]);
		expect(r.warnings).toEqual([]);
	});

	test("both `decision-makers` and `deciders`: `decision-makers` is used, with a warning", () => {
		const r = adr("---", "decision-makers: [Ana]", "deciders: [Ben]", "---", "# T");
		expect(r.traits.decidersKey).toBe("decision-makers");
		expect(r.fields.decisionMakers).toEqual(["Ana"]);
		expect(r.warnings.map((w) => w.message)).toEqual(["The frontmatter has both `decision-makers` and `deciders`; `deciders` is ignored"]);
	});

	test("Nygard: numbered title, Date line, Status, Context, Decision and prose Consequences", () => {
		const r = fixture("patterns", "nygard.md");
		expect(r.traits.metadata).toBe("sections");
		expect(r.fields.title).toBe("Use a Single Repository for App and Server");
		expect(spanText(r, r.slots.title)).toBe("Use a Single Repository for App and Server");
		expect(r.fields.date).toBe("2025-09-12");
		expect(r.fields.status).toBe("Accepted");
		expect(r.fields.contextAndProblemStatement).toMatch(/^The app and the server change together/);
		expect(r).toMatchObject({ outcomeShape: "freeform", chosenOptionSource: "none" });
		expect(r.fields.decisionOutcome.explanation).toMatch(/^We will move the server/);
		expect(r.fields.decisionOutcome.consequences).toEqual([]);
		expect(r.fields.decisionOutcome.consequencesText).toMatch(/^Features land in one pull request\./);
		expect(unrecognised(r)).toEqual([]);
		expect(r.warnings).toEqual([]);
	});

	test("Nygard: a Superseded status, no Date line and bulleted Consequences", () => {
		const r = fixture("patterns", "nygard-superseded.md");
		expect(r.fields.title).toBe("Poll the Payment Provider for Status");
		expect(r.fields.status).toBe("Superseded by [9. Use Payment Webhooks](0009-use-payment-webhooks.md)");
		expect(r.fields.date).toBe("");
		expect(kinds(r.fields.decisionOutcome.consequences)).toEqual(["plain", "plain"]);
	});

	test("MADR 4: prose Consequences are read as text and still warned about", () => {
		const r = adr("# T", "", "## Decision Outcome", "", "x", "", "### Consequences", "", "It gets faster.");
		expect(r.fields.decisionOutcome.consequencesText).toBe("It gets faster.");
		expect(r.warnings.map((w) => w.message)).toEqual(["Consequences is not a bulleted list, so it can't be edited as one"]);
	});
});

describe("readAdr: files written by the v0.2.4 extension", () => {
	test("basic editor output", () => {
		const r = fixture("extension-generated", "0001-use-postgres-for-notes.md");
		expect(r).toMatchObject({ format: "madr4", optionsShape: "list", outcomeShape: "standard", warnings: [] });
		expect(r.fields).toMatchObject({ title: "Use Postgres for Notes", tc: null });
		expect(r.fields.decisionOutcome.chosenOption).toBe("Postgres");
	});

	test("professional editor output with every field", () => {
		const r = fixture("extension-generated", "0004-store-attachments-in-object-storage.md");
		expect(r.warnings).toEqual([]);
		expect(r.fields.decisionOutcome.explanation).toBe("* backups get fast\n* storage costs drop");
		expect(r.fields.consideredOptions[0]).toEqual({
			title: "Object storage",
			description: "Store files in an S3-compatible bucket and keep only keys in the database.",
			args: [
				{ kind: "good", text: "backups shrink to the metadata" },
				{ kind: "good", text: "storage is cheap" },
				{ kind: "neutral", text: "needs a second set of credentials" },
				{ kind: "bad", text: "two systems must stay in step" },
			],
		});
		expect(r.fields.moreInformation).toBe("Revisit if we move away from S3-compatible storage. See ADR-0001.");
		expect(r.fields.links).toEqual(["Refines [ADR-0001](0001-use-postgres-for-notes.md)"]);
		expect(r.fields.tc).toEqual({
			benefit: "Backups stay fast as attachments grow, and storage can't fill the database",
			category: "abstraction",
			conditions: "Holds while the bucket and the database are only linked by keys",
			signals: ["reduced-change-scope", "interface-stability"],
			signalsNote: "Watch backup duration monthly",
			confidence: 4,
			status: "anticipated",
			related: ["ADR-0001"],
		});
	});
});

describe("readAdr: Chosen option line", () => {
	const outcome = (...lines: string[]) =>
		adr("# T", "## Considered Options", "* Alpha", "* Beta two", "## Decision Outcome", ...lines);

	test.each([
		['Chosen option: "Alpha", because it is fast.', "Alpha", "it is fast."],
		['Chosen option: "Alpha" — one accent everywhere', "Alpha", "one accent everywhere"],
		['Chosen option: "Alpha". It ran both models.', "Alpha", "It ran both models."],
		['Chosen option: "Alpha"', "Alpha", ""],
		["Chosen option: 'Alpha', because x", "Alpha", "x"],
		["Chosen option: `Alpha`, because x", "Alpha", "x"],
		["Chosen option: **Alpha**, because x", "Alpha", "x"],
		["Chosen option: “Alpha”, because x", "Alpha", "x"],
		["Chosen option: Alpha, because x", "Alpha", "x"],
		["chosen option:Beta two", "Beta two", ""],
	])("%s", (line, name, explanation) => {
		const r = outcome(line);
		expect(r.fields.decisionOutcome).toMatchObject({ chosenOption: name, explanation });
		expect(spanText(r, r.slots["outcome.chosen"])).toBe(name);
		expect(r.warnings).toEqual([]);
	});

	test("a wrapped line and following blocks are all explanation", () => {
		const r = outcome('Chosen option: "Alpha", because it is', "fast and small.", "", "* first", "* second", "### Consequences", "* Good, because ok");
		expect(r.fields.decisionOutcome.explanation).toBe("it is\nfast and small.\n\n* first\n* second");
		expect(kinds(r.fields.decisionOutcome.consequences)).toEqual(["good"]);
	});

	test("a chosen option that isn't a considered option is a warning", () => {
		expect(outcome('Chosen option: "Gamma"').warnings.map((w) => w.message)).toEqual([
			'Chosen option "Gamma" is not one of the considered options',
		]);
	});
});

describe("readAdr: tolerance and warnings", () => {
	test("headings match loosely and in any order", () => {
		const r = adr("# T", "## decision outcome", "Free text.", "## CONTEXT", "Why.", "## Considered options", "* A");
		expect(r.fields.contextAndProblemStatement).toBe("Why.");
		expect(r.fields.consideredOptions.map((o) => o.title)).toEqual(["A"]);
		expect(r.outcomeShape).toBe("freeform");
	});

	test("no title, a second section with the same role, and non-list sections are warnings", () => {
		const r = adr("## Context and Problem Statement", "One.", "## Context", "Two.", "## Decision Drivers", "Just prose.");
		expect(r.fields.contextAndProblemStatement).toBe("One.");
		expect(r.warnings.map((w) => w.message)).toEqual([
			"The ADR has no title (a line starting with '# ')",
			'Second "Context" section ignored',
			"Decision Drivers is not a bulleted list, so it can't be edited as one",
		]);
	});

	test("unmatched and duplicate Pros and Cons headings are left alone with a warning", () => {
		const r = adr("# T", "## Considered Options", "* A", "## Pros and Cons of the Options", "### A", "* Good, because x", "### Z", "### A", "");
		expect(r.fields.consideredOptions[0].args).toEqual([{ kind: "good", text: "x" }]);
		expect(r.warnings.map((w) => w.message)).toEqual([
			'"Z" in Pros and Cons doesn\'t match any considered option',
			'Second Pros and Cons section for "A" ignored',
		]);
	});

	test("a trailing list in More Information is Links only when every item is a link", () => {
		const links = adr("# T", "## More Information", "Text.", "", "* See [ADR-1](0001-x.md)", "* https://example.com");
		expect(links.fields).toMatchObject({ moreInformation: "Text.", links: ["See [ADR-1](0001-x.md)", "https://example.com"] });
		const bullets = adr("# T", "## More Information", "Text.", "", "* step 3.4b", "* See [ADR-1](0001-x.md)");
		expect(bullets.fields).toMatchObject({ moreInformation: "Text.\n\n* step 3.4b\n* See [ADR-1](0001-x.md)", links: [] });
	});

	test("read-only frontmatter is reported, and the body is still read", () => {
		const r = readAdr("---\na: &x 1\n---\n# T\n## Context and Problem Statement\nWhy.\n");
		expect(r.warnings[0].message).toMatch(/^The YAML frontmatter can't be edited safely/);
		expect(r.fields.contextAndProblemStatement).toBe("Why.");
	});
});

/** Every slot lies inside the document, slots never overlap, and span text matches the field. */
function slotProblems(r: ParsedAdr): string[] {
	const problems: string[] = [];
	const n = r.doc.lines.length;
	const ranges: [string, Position, Position][] = [];
	for (const [name, slot] of Object.entries(r.slots)) {
		if (slot.kind === "span") {
			const { start, end } = slot;
			const inside = (p: Position) => p.line < n && p.character <= r.doc.lines[p.line].text.length;
			if (!inside(start) || !inside(end) || start.line > end.line || (start.line === end.line && start.character > end.character)) {
				problems.push(`${name}: span out of range`);
			}
			ranges.push([name, start, end]);
		} else if (slot.kind === "list") {
			const scanned = scan(r.doc.lines.map((l) => l.text + l.eol).join(""));
			const lists: { start: number; end: number; items: { start: number; end: number }[] }[] = [];
			const walk = (blocks: typeof scanned.preamble) => blocks.forEach((b) => b.kind === "list" && lists.push(b));
			walk(scanned.preamble);
			const visit = (s: typeof scanned.sections[number]) => (walk(s.blocks), s.children.forEach(visit));
			scanned.sections.forEach(visit);
			const match = lists.find((l) => l.start === slot.range.start && l.end === slot.range.end);
			if (!match || JSON.stringify(match.items.map((i) => [i.start, i.end])) !== JSON.stringify(slot.items.map((i) => [i.start, i.end]))) {
				problems.push(`${name}: list slot doesn't match a scanned list`);
			}
			ranges.push([name, { line: slot.range.start, character: 0 }, { line: slot.range.end, character: 0 }]);
		}
	}
	const before = (a: Position, b: Position) => a.line < b.line || (a.line === b.line && a.character <= b.character);
	ranges.sort((a, b) => a[1].line - b[1].line || a[1].character - b[1].character);
	for (let i = 1; i < ranges.length; i++) {
		if (!before(ranges[i - 1][2], ranges[i][1])) {
			problems.push(`${ranges[i - 1][0]} overlaps ${ranges[i][0]}`);
		}
	}
	const expectText = (name: string, value: string) => {
		if (r.slots[name] && spanText(r, r.slots[name]).trim() !== value) {
			problems.push(`${name}: span text differs from the field`);
		}
	};
	expectText("title", r.fields.title);
	expectText("outcome.chosen", r.fields.decisionOutcome.chosenOption);
	expectText("outcome.explanation", r.fields.decisionOutcome.explanation);
	expectText("context", r.fields.contextAndProblemStatement);
	return problems;
}

const CORPUS = publicCorpus();

describe("readAdr: corpus", () => {
	for (const file of CORPUS) {
		test.each(VARIANTS)(`${file.id} (%s): slots are valid`, (v) => {
			const r = readAdr(variant(file, v));
			expect(slotProblems(r)).toEqual([]);
			expect(r.fields).toEqual(readAdr(file.lf).fields); // line endings and BOM don't change what's read
		});
	}

	test("snapshot of what is read from every public ADR", () => {
		const summary = Object.fromEntries(
			CORPUS.map((file) => {
				const r = readAdr(file.lf);
				return [
					file.id,
					{
						format: r.format,
						shapes: [r.chosenOptionSource, r.optionsShape, r.outcomeShape].join(" / "),
						fields: r.fields,
						slots: Object.entries(r.slots)
							.map(([name, s]) =>
								s.kind === "span"
									? `${name} ${s.start.line}:${s.start.character}-${s.end.line}:${s.end.character}`
									: s.kind === "list"
									? `${name} [${s.range.start},${s.range.end}) x${s.items.length}`
									: name
							)
							.sort(),
						unrecognised: unrecognised(r),
						warnings: r.warnings,
					},
				];
			})
		);
		expect(summary).toMatchSnapshot();
	});
});

describe("readAdr: properties", () => {
	const LINE = fc.constantFrom(
		"",
		"# Title",
		"## Context and Problem Statement",
		"## Decision Drivers",
		"## Considered Options",
		"## Decision Outcome",
		"### Consequences",
		"### Confirmation",
		"## Pros and Cons of the Options",
		"### Option A",
		"### Option B",
		"## More Information",
		"## Known tech debt / open items",
		"## Links",
		"## Follow-up: later",
		"* Option A",
		"* Option B — with detail",
		"* Good, because fast",
		"* Neutral, because fine",
		"* Bad, because slow",
		"* [link](0001-x.md)",
		"  wrapped continuation",
		'Chosen option: "Option A", because it is',
		'Chosen option: "Option C". Missing.',
		"Chosen option: ",
		"Chosen option: **unclosed",
		"**Bold** — lead-in prose",
		"plain prose",
		"<!-- comment -->",
		"```",
		"---",
		"status: accepted"
	);
	const DOC = fc.array(fc.tuple(LINE, fc.constantFrom("\n", "\r\n")), { maxLength: 40 }).map((ls) => ls.map(([t, e]) => t + e).join(""));

	test("any document reads without throwing and with valid, non-overlapping slots", () => {
		fc.assert(
			fc.property(DOC, (source) => {
				expect(slotProblems(readAdr(source))).toEqual([]);
			}),
			{ numRuns: 2000 }
		);
	});
});
