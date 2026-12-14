/**
 * @jest-environment node
 */
import * as path from "path";
import fc from "fast-check";
import { differingFields } from "../../adr/compare";
import { AdrFields, Slot } from "../../adr/model";
import { readAdr } from "../../adr/read";
import { createAdr, IncomingFields, writeAdr } from "../../adr/write";
import { loadDir, variant, VARIANTS } from "../corpus/corpus";

const ROOT = path.join(__dirname, "..", "..", "..");
const FIXTURES = path.join(__dirname, "..", "fixtures");
const STUDY = path.join(ROOT, "docs", "evaluation", "material-during-study", "tasks", "Snackato Inc");
const CORPUS = [
	...loadDir(path.join(ROOT, "docs", "decisions"), "repo"),
	...["IT", "Marketing", "Procurement", "R&D"].flatMap((d) => loadDir(path.join(STUDY, d, "docs", "decisions"), d)),
	...loadDir(path.join(FIXTURES, "patterns"), "patterns"),
	...loadDir(path.join(FIXTURES, "extension-generated"), "extension"),
];

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const lines = (...l: string[]) => l.join("\n") + "\n";

/** Reads `text`, applies `change` to a copy of its fields, writes it back. */
function edit(text: string, change: (f: IncomingFields) => void) {
	const baseline = readAdr(text).fields;
	const incoming = clone(baseline) as IncomingFields;
	change(incoming);
	return writeAdr(text, baseline, incoming);
}

/** Lines of `before` that differ from `after` (by simple prefix/suffix trimming). */
function changedRegion(before: string, after: string) {
	const a = before.split("\n");
	const b = after.split("\n");
	let s = 0;
	while (s < a.length && s < b.length && a[s] === b[s]) {
		s++;
	}
	let e = 0;
	while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) {
		e++;
	}
	return { removed: a.slice(s, a.length - e), added: b.slice(s, b.length - e) };
}

/** Single-field edits applied to every corpus file; each one is verified by the writer itself. */
const MUTATIONS: [string, (f: IncomingFields) => void][] = [
	["status", (f) => (f.status = "superseded")],
	["date", (f) => (f.date = "2026-12-13")],
	["decision makers", (f) => (f.decisionMakers = [...f.decisionMakers, "New Person"])],
	["consulted cleared", (f) => (f.consulted = [])],
	["title", (f) => (f.title = "A brand new title")],
	["context appended", (f) => (f.contextAndProblemStatement += "\n\nOne more paragraph.")],
	["context cleared", (f) => (f.contextAndProblemStatement = "")],
	["driver added", (f) => f.decisionDrivers.push("A new driver")],
	["first driver removed", (f) => f.decisionDrivers.splice(0, 1)],
	["drivers reversed", (f) => f.decisionDrivers.reverse()],
	["drivers cleared", (f) => (f.decisionDrivers = [])],
	["first option renamed", (f) => f.consideredOptions.length && (f.consideredOptions[0].title = "Renamed option")],
	["last option removed", (f) => f.consideredOptions.pop()],
	[
		"option added with arguments",
		(f) => f.consideredOptions.push({ title: "Brand new option", description: "", args: [{ kind: "good", text: "it is new" }] }),
	],
	["option added bare", (f) => f.consideredOptions.push({ title: "Bare option", description: "", args: [] })],
	["first option argument added", (f) => f.consideredOptions[0]?.args.push({ kind: "bad", qualifier: "deferred", text: "later" })],
	["first option arguments cleared", (f) => f.consideredOptions[0] && (f.consideredOptions[0].args = [])],
	["first option description", (f) => f.consideredOptions[0] && (f.consideredOptions[0].description = "Described now.")],
	["options text", (f) => f.consideredOptionsText && (f.consideredOptionsText += "\n\nAnother option paragraph.")],
	["chosen option changed", (f) => f.consideredOptions[1] && (f.decisionOutcome.chosenOption = f.consideredOptions[1].title)],
	["chosen option cleared", (f) => (f.decisionOutcome.chosenOption = "")],
	["explanation changed", (f) => (f.decisionOutcome.explanation = "it was simply the best fit")],
	["explanation cleared", (f) => (f.decisionOutcome.explanation = "")],
	["consequence added", (f) => f.decisionOutcome.consequences.push({ kind: "good", text: "a new upside" })],
	["consequences cleared", (f) => (f.decisionOutcome.consequences = [])],
	["confirmation set", (f) => (f.decisionOutcome.confirmation = "Checked in review.")],
	["confirmation cleared", (f) => (f.decisionOutcome.confirmation = "")],
	["more information set", (f) => (f.moreInformation = "See the wiki.")],
	["more information cleared", (f) => (f.moreInformation = "")],
	["tech debt added", (f) => f.knownTechDebt.push("Retry logic is missing")],
	["links added", (f) => f.links.push("[Docs](https://example.com)")],
	["tc removed", (f) => (f.tc = null)],
	[
		"tc confidence",
		(f) =>
			(f.tc = {
				...(f.tc ?? { benefit: "b", category: "modularity", conditions: "c", signals: [], signalsNote: "", status: "anticipated", related: [] }),
				confidence: 4,
			}),
	],
];

describe("no-op save", () => {
	test.each(CORPUS.flatMap((f) => VARIANTS.map((v) => [f.id, v, variant(f, v)] as const)))("%s (%s) gives zero edits", (_, __, text) => {
		const parsed = readAdr(text);
		const result = writeAdr(text, parsed.fields, clone(parsed.fields));
		expect(result.edits).toEqual([]);
		expect(result.text).toBe(text);
	});
});

describe("single-field edits on every corpus file", () => {
	const cases = CORPUS.flatMap((f) => MUTATIONS.map(([name, change]) => [f.id, name, f.lf, change] as const));
	test.each(cases)("%s: %s", (_, __, text, change) => {
		const parsed = readAdr(text);
		const incoming = clone(parsed.fields) as IncomingFields;
		change(incoming);
		const result = writeAdr(text, parsed.fields, incoming);
		// Every changed field is written, or skipped for a reason this file's shape explains.
		const allowed = (field: string) =>
			parsed.format === "nygard" ||
			(field === "consideredOptions" && parsed.optionsShape === "freeform") ||
			(["status", "date", "decisionMakers", "consulted", "informed"].includes(field) && parsed.format === "madr2");
		expect(result.unsupported.filter((u) => !allowed(u.field))).toEqual([]);
		const handled = [...result.written, ...result.unsupported.map((u) => u.field)];
		expect(differingFields(parsed.fields, incoming as AdrFields).filter((f) => !handled.includes(f))).toEqual([]);
		expect(result.conflicts).toEqual([]);
		// writeAdr verifies by re-reading; reaching here means the file reads back as intended
		// (or the field was reported unsupported). A second save of the result changes nothing.
		const again = readAdr(result.text);
		expect(writeAdr(result.text, again.fields, clone(again.fields)).edits).toEqual([]);
	});

	test.each(CORPUS.flatMap((f) => ["crlf", "bom"].map((v) => [f.id, v, f] as const)))("%s (%s) edits keep EOL and BOM", (_, v, f) => {
		const text = variant(f, v as "crlf" | "bom");
		const result = edit(text, (x) => {
			x.status = "superseded";
			x.decisionDrivers.push("A new driver");
			x.moreInformation = "See the wiki.";
		});
		const lf = edit(f.lf, (x) => {
			x.status = "superseded";
			x.decisionDrivers.push("A new driver");
			x.moreInformation = "See the wiki.";
		});
		expect(result.text).toBe(variant({ id: "", lf: lf.text }, v as "crlf" | "bom"));
	});
});

describe("locality on every corpus file", () => {
	const withList = (slot: string) => CORPUS.filter((f) => readAdr(f.lf).slots[slot]?.kind === "list").map((f) => [f.id, f.lf] as const);

	test.each(withList("drivers"))("%s: adding a driver adds one line", (_, text) => {
		const r = edit(text, (f) => f.decisionDrivers.push("A new driver"));
		expect(changedRegion(text, r.text)).toEqual({ removed: [], added: [expect.stringMatching(/^\s*([*+-]|\d+[.)]) A new driver$/)] });
	});

	test.each(withList("outcome.consequences"))("%s: removing the first consequence removes only its lines", (_, text) => {
		const parsed = readAdr(text);
		const slot = parsed.slots["outcome.consequences"] as Extract<Slot, { kind: "list" }>;
		const first = parsed.doc.lines.slice(slot.items[0].start, slot.items[0].end).map((l) => l.text);
		const r = edit(text, (f) => f.decisionOutcome.consequences.splice(0, 1));
		const region = changedRegion(text, r.text);
		expect(region.added).toEqual([]);
		expect(region.removed.filter((l) => l.trim() !== "")).toEqual(first.filter((l) => l.trim() !== ""));
	});

	test.each(CORPUS.filter((f) => typeof readAdr(f.lf).fields.tc?.confidence === "number").map((f) => [f.id, f.lf] as const))(
		"%s: changing TC confidence changes one line",
		(_, text) => {
			const r = edit(text, (f) => (f.tc!.confidence = f.tc!.confidence === 1 ? 2 : 1));
			const region = changedRegion(text, r.text);
			expect([region.removed.length, region.added.length]).toEqual([1, 1]);
			expect(region.added[0]).toMatch(/^tc-confidence: [12]$/);
		}
	);
});

describe("random list edits (property)", () => {
	const listFiles = CORPUS.filter((f) => {
		const s = readAdr(f.lf).slots;
		return s.drivers?.kind === "list" && s["outcome.consequences"]?.kind === "list";
	});
	const arg = fc.record({
		kind: fc.constantFrom("good" as const, "neutral" as const, "bad" as const, "plain" as const),
		text: fc.stringOf(fc.constantFrom("a", "b", "c", " ", "x"), { minLength: 1, maxLength: 12 }).filter((t) => t.trim() !== ""),
	});
	/** Keeps some items (shuffled) and mixes in new ones. */
	const reshape = <T>(items: T[], extra: fc.Arbitrary<T>) =>
		fc
			.tuple(fc.shuffledSubarray(items), fc.array(extra, { maxLength: 3 }), fc.nat())
			.map(([kept, added, at]) => {
				const out = [...kept];
				added.forEach((a, k) => out.splice((at + k) % (out.length + 1), 0, a));
				return out;
			});

	test("any reshuffle of drivers and consequences writes, reads back, and is stable", () => {
		fc.assert(
			fc.property(fc.constantFrom(...listFiles), fc.constantFrom(...VARIANTS), fc.integer(), (file, v, seed) => {
				const text = variant(file, v);
				const base = readAdr(text).fields;
				const drivers = fc.sample(reshape(base.decisionDrivers, fc.constantFrom("new driver", "another one")), { numRuns: 1, seed })[0];
				const cons = fc.sample(reshape(base.decisionOutcome.consequences, arg), { numRuns: 1, seed })[0];
				const r = edit(text, (f) => {
					f.decisionDrivers = drivers;
					f.decisionOutcome.consequences = cons;
				});
				const again = readAdr(r.text);
				expect(writeAdr(r.text, again.fields, clone(again.fields)).edits).toEqual([]);
				// Unchanged items keep their original text, wrapping included.
				if (drivers.length > 0 && v === "lf") {
					const kept = readAdr(text).slots.drivers as Extract<Slot, { kind: "list" }>;
					const raw = kept.items.map((it) => readAdr(text).doc.lines.slice(it.start, it.end).map((l) => l.text).join("\n"));
					raw.filter((x, i) => drivers.includes(base.decisionDrivers[i])).forEach((x) => expect(r.text).toContain(x));
				}
			}),
			{ numRuns: 300 }
		);
	});
});

describe("locality", () => {
	const text = lines(
		"---",
		"status: proposed",
		"date: 2026-01-01",
		"---",
		"",
		"# Use a cache",
		"",
		"## Context and Problem Statement",
		"",
		"Search is slow.",
		"",
		"## Decision Drivers",
		"",
		"* speed",
		"* simplicity of the",
		"  whole thing",
		"",
		"## Considered Options",
		"",
		"* Redis",
		"* In-memory map",
		"",
		"## Decision Outcome",
		"",
		'Chosen option: "Redis", because it is shared.',
		"",
		"### Consequences",
		"",
		"* Good, because fast",
		"* Neutral, because another service",
		"* Bad, because ops",
		"",
		"## Pros and Cons of the Options",
		"",
		"### Redis",
		"",
		"* Good, because shared",
		"",
		"### In-memory map",
		"",
		"Simple.",
		"",
		"* Bad, because per-process",
		"",
		"## Follow-up: 2026-02",
		"",
		"Still fine.",
	);

	test("status changes one line", () => {
		const r = edit(text, (f) => (f.status = "accepted"));
		expect(changedRegion(text, r.text)).toEqual({ removed: ["status: proposed"], added: ["status: accepted"] });
		expect(r.written).toEqual(["status"]);
	});

	test("adding a driver keeps the wrapped item as written", () => {
		const r = edit(text, (f) => f.decisionDrivers.push("cost"));
		expect(changedRegion(text, r.text)).toEqual({ removed: [], added: ["* cost"] });
	});

	test("removing a consequence removes only its line; neutral stays in place", () => {
		const r = edit(text, (f) => f.decisionOutcome.consequences.splice(0, 1));
		expect(changedRegion(text, r.text)).toEqual({ removed: ["* Good, because fast"], added: [] });
	});

	test("changing the explanation keeps the chosen line's wording", () => {
		const r = edit(text, (f) => (f.decisionOutcome.explanation = "it is shared and fast."));
		expect(changedRegion(text, r.text)).toEqual({
			removed: ['Chosen option: "Redis", because it is shared.'],
			added: ['Chosen option: "Redis", because it is shared and fast.'],
		});
	});

	test("renaming an option renames its bullet, its Pros and Cons heading and the chosen option", () => {
		const r = edit(text, (f) => (f.consideredOptions[0].title = "Valkey"));
		expect(r.text).toContain("* Valkey\n* In-memory map");
		expect(r.text).toContain("### Valkey\n");
		expect(r.text).toContain('Chosen option: "Valkey", because it is shared.');
		expect(r.text.match(/Redis/g)).toBeNull();
	});

	test("removing an option removes its bullet and its Pros and Cons section", () => {
		const r = edit(text, (f) => f.consideredOptions.pop());
		expect(r.text).not.toContain("In-memory map");
		expect(r.text).toContain("* Good, because shared\n\n## Follow-up: 2026-02");
	});

	test("renaming an option while emptying its arguments removes its section", () => {
		const r = edit(text, (f) => {
			f.consideredOptions[0].title = "Valkey";
			f.consideredOptions[0].args = [];
		});
		expect(r.text).toContain("* Valkey\n* In-memory map");
		expect(r.text).toContain("## Pros and Cons of the Options\n\n### In-memory map");
	});

	test("removing the last option with a section removes the Pros and Cons section", () => {
		const r = edit(text, (f) => {
			f.consideredOptions = [{ title: "Redis", description: "", args: [] }];
		});
		expect(r.text).not.toContain("## Pros and Cons");
		expect(r.text).toContain("* Bad, because ops\n\n## Follow-up: 2026-02");
	});

	test("a new option gets a Pros and Cons section only when it has content", () => {
		const bare = edit(text, (f) => f.consideredOptions.push({ title: "Memcached", description: "", args: [] }));
		expect(changedRegion(text, bare.text)).toEqual({ removed: [], added: ["* Memcached"] });
		const full = edit(text, (f) =>
			f.consideredOptions.push({ title: "Memcached", description: "", args: [{ kind: "bad", text: "no persistence" }] })
		);
		expect(full.text).toContain("* Bad, because per-process\n\n### Memcached\n\n* Bad, because no persistence\n\n## Follow-up");
	});

	test("emptying a field removes its section; unrecognised sections stay", () => {
		const r = edit(text, (f) => (f.decisionDrivers = []));
		expect(r.text).toContain("Search is slow.\n\n## Considered Options");
		expect(r.text).toContain("## Follow-up: 2026-02\n\nStill fine.\n");
	});

	test("emptying a field next to other text removes only its lines, leaving one blank line", () => {
		const mixed = lines("# T", "", "## Decision Drivers", "", "Intro.", "", "* speed", "", "Outro.", "", "## Links", "", "* [a](b)");
		expect(edit(mixed, (f) => (f.decisionDrivers = [])).text).toBe(
			lines("# T", "", "## Decision Drivers", "", "Intro.", "", "Outro.", "", "## Links", "", "* [a](b)")
		);
		expect(edit(mixed, (f) => (f.links = [])).text).toBe(lines("# T", "", "## Decision Drivers", "", "Intro.", "", "* speed", "", "Outro."));
	});

	test("a new section is inserted at its MADR position", () => {
		const r = edit(text, (f) => (f.moreInformation = "See [the wiki](https://example.com)."));
		expect(r.text).toContain("* Bad, because per-process\n\n## More Information\n\nSee [the wiki](https://example.com).\n\n## Follow-up");
		const debt = edit(text, (f) => f.knownTechDebt.push("No eviction policy"));
		expect(debt.text).toContain("## Known Tech Debt\n\n* No eviction policy\n\n## Follow-up");
	});

	test("confirmation is added after consequences", () => {
		const r = edit(text, (f) => (f.decisionOutcome.confirmation = "Load test in CI."));
		expect(r.text).toContain("* Bad, because ops\n\n### Confirmation\n\nLoad test in CI.\n\n## Pros and Cons");
	});

	test("a chosen option containing double quotes gets other quotes", () => {
		const r = edit(text, (f) => {
			f.consideredOptions[0].title = 'Redis "cluster"';
			f.decisionOutcome.chosenOption = 'Redis "cluster"';
		});
		expect(r.text).toContain('Chosen option: \u201cRedis "cluster"\u201d, because it is shared.');
	});

	test("qualifiers are written back", () => {
		const r = edit(text, (f) => f.decisionOutcome.consequences.push({ kind: "bad", qualifier: "deferred", text: "no metrics" }));
		expect(r.text).toContain("* Bad, because ops\n* Bad/deferred, because no metrics\n");
	});
});

describe("free-form outcome", () => {
	const text = lines(
		"# Storage",
		"",
		"## Considered Options",
		"",
		"* SQLite",
		"* Files",
		"",
		"## Decision Outcome",
		"",
		"**Storage** — SQLite, for queries.",
		"",
		"**Sync** — later.",
	);

	test("picking an option inserts a Chosen option line and keeps the prose", () => {
		const r = edit(text, (f) => (f.decisionOutcome.chosenOption = "SQLite"));
		expect(r.text).toContain('## Decision Outcome\n\nChosen option: "SQLite"\n\n**Storage** — SQLite, for queries.');
		expect(readAdr(r.text).chosenOptionSource).toBe("explicit");
	});

	test("renaming an option in free-form Considered Options is refused, and the chosen option stays", () => {
		const grouped = lines(
			"# Storage",
			"",
			"## Considered Options",
			"",
			"**Local:**",
			"",
			"* SQLite",
			"",
			"**Remote:**",
			"",
			"* Postgres",
			"",
			"## Decision Outcome",
			"",
			'Chosen option: "SQLite", because it is local.'
		);
		const r = edit(grouped, (f) => (f.consideredOptions[0].title = "DuckDB"));
		expect(readAdr(grouped).optionsShape).toBe("freeform");
		expect(r.unsupported.map((u) => u.field)).toEqual(["consideredOptions"]);
		expect(r.text).toBe(grouped);
	});

	test("editing the prose leaves no Chosen option line", () => {
		const r = edit(text, (f) => (f.decisionOutcome.explanation = "**Storage** — SQLite."));
		expect(r.text).not.toContain("Chosen option");
		expect(r.text.endsWith("## Decision Outcome\n\n**Storage** — SQLite.\n")).toBe(true);
	});
});

describe("conflicts and unsupported formats", () => {
	const text = lines("---", "status: proposed", "---", "", "# T", "", "## Context and Problem Statement", "", "Old.");

	test("a field changed in the file since it was opened is skipped and reported", () => {
		const baseline = readAdr(text).fields;
		const now = text.replace("status: proposed", "status: rejected");
		const incoming = clone(baseline) as IncomingFields;
		incoming.status = "accepted";
		incoming.contextAndProblemStatement = "New.";
		const r = writeAdr(now, baseline, incoming);
		expect(r.conflicts).toEqual(["status"]);
		expect(r.written).toEqual(["contextAndProblemStatement"]);
		expect(r.text).toContain("status: rejected");
		expect(r.text).toContain("New.");
	});

	test("Nygard ADRs are read-only", () => {
		const nygard = lines("# 1. Record", "", "## Status", "", "Accepted", "", "## Context", "", "x", "", "## Decision", "", "y");
		const r = edit(nygard, (f) => (f.title = "Other"));
		expect(r.edits).toEqual([]);
		expect(r.unsupported.map((u) => u.field)).toEqual(["title"]);
	});

	test("MADR 2 metadata waits for Phase 3; the body can be edited", () => {
		const madr2 = lines("# Title", "", "* Status: proposed", "", "## Context and Problem Statement", "", "x");
		const r = edit(madr2, (f) => {
			f.status = "accepted";
			f.contextAndProblemStatement = "y";
		});
		expect(r.unsupported.map((u) => u.field)).toEqual(["status"]);
		expect(r.text).toContain("* Status: proposed");
		expect(r.text.endsWith("\n\ny\n")).toBe(true);
	});

	test("read-only frontmatter reports metadata as unsupported", () => {
		const anchored = lines("---", "status: &s proposed", "other: *s", "---", "", "# T");
		const r = edit(anchored, (f) => (f.status = "accepted"));
		expect(r.unsupported.map((u) => u.field)).toEqual(["status"]);
		expect(r.text).toBe(anchored);
	});
});

describe("createAdr", () => {
	const fields: AdrFields = {
		title: "Use Postgres for notes",
		status: "accepted",
		date: "2026-12-13",
		decisionMakers: ["Sam"],
		consulted: [],
		informed: ["Team"],
		contextAndProblemStatement: "Notes need durable storage.",
		decisionDrivers: ["durability", "cost"],
		consideredOptions: [
			{ title: "Postgres", description: "", args: [{ kind: "good", text: "mature" }] },
			{ title: "SQLite", description: "Embedded.", args: [{ kind: "bad", text: "single writer" }] },
			{ title: "Files", description: "", args: [] },
		],
		consideredOptionsText: "",
		decisionOutcome: {
			chosenOption: "Postgres",
			explanation: "it is mature and we run it already",
			consequences: [
				{ kind: "good", text: "one database" },
				{ kind: "neutral", text: "backups needed" },
			],
			confirmation: "Reviewed in the design meeting.",
		},
		moreInformation: "See the runbook.",
		knownTechDebt: ["No migration tooling yet"],
		links: ["[Postgres](https://www.postgresql.org)"],
		tc: {
			benefit: "Fewer storage engines",
			category: "modularity",
			conditions: "Team keeps Postgres skills",
			signals: ["reduced-change-scope"],
			signalsNote: "",
			confidence: 3,
			status: "anticipated",
			related: [],
		},
	};

	test("writes MADR 4.0 that reads back as the same fields", () => {
		const text = createAdr(fields as IncomingFields);
		expect(differingFields(readAdr(text).fields, fields)).toEqual([]);
		expect(text).toMatchSnapshot();
	});

	test("a title-only ADR is just its title", () => {
		const empty = readAdr("# x\n").fields;
		expect(createAdr({ ...clone(empty), title: "Only a title" } as IncomingFields)).toBe("# Only a title\n");
	});
});
