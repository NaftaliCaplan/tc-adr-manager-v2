/**
 * @jest-environment node
 */
import * as path from "path";
import fc from "fast-check";
import { differingFields } from "../../adr/compare";
import { AdrFields, Slot } from "../../adr/model";
import { readAdr } from "../../adr/read";
import { createAdr, IncomingFields, writeAdr } from "../../adr/write";
import { publicCorpus, variant, VARIANTS } from "../corpus/corpus";
import { MUTATIONS, PAIR_EDITS } from "./edit-cases";

const CORPUS = publicCorpus();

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
			// Consequences are either a list or text: the other form can't be written next to it.
			(field === "consequences" && parsed.fields.decisionOutcome.consequencesText !== "") ||
			(field === "consequencesText" && parsed.fields.decisionOutcome.consequences.length > 0);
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

describe("pairs of edits on every corpus file", () => {
	const tripleBlanks = (t: string) => (t.match(/\n[ \t]*\n[ \t]*\n/g) ?? []).length;
	const crampedHeadings = (t: string) => t.split("\n").filter((l, i, a) => /^#{2,3} /.test(l) && i > 0 && a[i - 1].trim() !== "").length;
	const files = CORPUS.filter((f) => readAdr(f.lf).format !== "nygard");

	// Two edits in one save can remove and insert around the same lines; each pair must still
	// write, read back as intended, stay tidy (no new triple blank line, no heading without a
	// blank line before it) and be stable.
	test.each(files.map((f) => [f.id, f.lf] as const))("%s", (_, text) => {
		for (let a = 0; a < PAIR_EDITS.length; a++) {
			for (let b = a + 1; b < PAIR_EDITS.length; b++) {
				const label = `${PAIR_EDITS[a][0]} + ${PAIR_EDITS[b][0]}`;
				const r = edit(text, (f) => (PAIR_EDITS[a][1](f), PAIR_EDITS[b][1](f)));
				expect([label, tripleBlanks(r.text) <= tripleBlanks(text)]).toEqual([label, true]);
				expect([label, crampedHeadings(r.text) <= crampedHeadings(text)]).toEqual([label, true]);
				const again = readAdr(r.text);
				expect([label, writeAdr(r.text, again.fields, clone(again.fields)).edits]).toEqual([label, []]);
			}
		}
	});
});

describe("locality on every corpus file", () => {
	const withList = (slot: string) =>
		CORPUS.filter((f) => {
			const parsed = readAdr(f.lf);
			return parsed.format !== "nygard" && parsed.slots[slot]?.kind === "list";
		}).map((f) => [f.id, f.lf] as const);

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

	test("a numbered list in sequence is renumbered; other numbering is left alone", () => {
		const numbered = (...items: string[]) => lines("# T", "", "## Decision Drivers", "", ...items);
		const reorder = (text: string) => edit(text, (f) => f.decisionDrivers.reverse()).text;
		const add = (text: string) => edit(text, (f) => f.decisionDrivers.splice(1, 0, "new")).text;
		expect(reorder(numbered("1. a", "2. b", "3. c"))).toBe(numbered("1. c", "2. b", "3. a"));
		expect(add(numbered("1. a", "2. b"))).toBe(numbered("1. a", "2. new", "3. b"));
		expect(add(numbered("3) a", "4) b"))).toBe(numbered("3) a", "4) new", "5) b"));
		expect(add(numbered("1. a", "1. b"))).toBe(numbered("1. a", "1. new", "1. b"));
		expect(reorder(numbered("1. a", "5. b"))).toBe(numbered("5. b", "1. a"));
		expect(add(numbered("1. a", "   wrapped", "2. b"))).toBe(numbered("1. a", "   wrapped", "2. new", "3. b"));
	});

	test("an unquoted chosen option stays unquoted unless the new name needs quotes", () => {
		const unquoted = lines("# T", "", "## Considered Options", "", "* A", "* B. Or C", "* D", "", "## Decision Outcome", "", "Chosen option: A, because x.");
		expect(edit(unquoted, (f) => (f.decisionOutcome.chosenOption = "D")).text).toContain("Chosen option: D, because x.");
		expect(edit(unquoted, (f) => (f.decisionOutcome.chosenOption = "B. Or C")).text).toContain('Chosen option: "B. Or C", because x.');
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

	test("a MADR 3 file's decision makers are written to its `deciders` key", () => {
		const madr3 = lines("---", "status: accepted", "deciders: [Ana]", "---", "", "# T");
		const r = edit(madr3, (f) => f.decisionMakers.push("Ben"));
		expect(r.written).toEqual(["decisionMakers"]);
		expect(r.text).toBe(lines("---", "status: accepted", "deciders: [Ana, Ben]", "---", "", "# T"));
	});

	test("read-only frontmatter reports metadata as unsupported", () => {
		const anchored = lines("---", "status: &s proposed", "other: *s", "---", "", "# T");
		const r = edit(anchored, (f) => (f.status = "accepted"));
		expect(r.unsupported.map((u) => u.field)).toEqual(["status"]);
		expect(r.text).toBe(anchored);
	});
});

describe("text the writer has no reason to change (audit 2026-12)", () => {
	test("a tab after a MADR 2 metadata bullet marker", () => {
		const text = lines("# T", "", "*\tStatus: accepted", "", "## Context and Problem Statement", "", "C");
		expect(edit(text, (f) => (f.status = "rejected")).text).toBe(lines("# T", "", "*\tStatus: rejected", "", "## Context and Problem Statement", "", "C"));
	});

	test("clearing a section keeps a comment in it, and so its heading", () => {
		const text = lines("# T", "", "## Context and Problem Statement", "", "Some context.", "", "<!-- reviewed by legal -->", "", "## Considered Options", "", "* A");
		expect(edit(text, (f) => (f.contextAndProblemStatement = "")).text).toBe(
			lines("# T", "", "## Context and Problem Statement", "", "<!-- reviewed by legal -->", "", "## Considered Options", "", "* A")
		);
	});

	test("an unquoted chosen option renamed to a name that starts with a quote gets quotes", () => {
		const text = lines("# T", "", "## Considered Options", "", "* A", '* "Big" option', "", "## Decision Outcome", "", "Chosen option: A, because it is best.");
		const result = edit(text, (f) => (f.decisionOutcome.chosenOption = '"Big" option'));
		expect(result.text).toContain('Chosen option: “"Big" option”, because it is best.');
		expect(readAdr(result.text).fields.decisionOutcome.chosenOption).toBe('"Big" option');
	});
});

describe("an option without a title (audit 2026-12)", () => {
	const text = lines(
		"# T",
		"",
		"## Considered Options",
		"",
		"* Alpha",
		"* Beta",
		"",
		"## Pros and Cons of the Options",
		"",
		"### Alpha",
		"",
		"* Good, because a",
		"",
		"### Beta",
		"",
		"* Good, because b"
	);

	test("an option whose title was cleared but still has content is reported, and nothing is deleted", () => {
		const r = edit(text, (f) => (f.consideredOptions[1].title = ""));
		expect(r.unsupported.map((u) => u.field)).toEqual(["consideredOptions"]);
		expect(r.text).toBe(text);
	});

	test("a blank option row (no title, description or arguments) is still no option at all", () => {
		const r = edit(text, (f) => f.consideredOptions.push({ title: "", description: "", args: [] }));
		expect(r.edits).toEqual([]);
		expect(r.unsupported).toEqual([]);
	});
});

describe("MADR 2 metadata bullets", () => {
	const madr2 = lines("# Title", "", "* Status: proposed", "* Deciders: Ana, Ben", "* Tags: storage", "", "Technical Story: #12", "", "## Context and Problem Statement", "", "x");
	const meta = (text: string) => text.split("\n").slice(2, text.split("\n").indexOf("Technical Story: #12") - 1);

	test("a changed value replaces only the text after its label", () => {
		const r = edit(madr2, (f) => (f.status = "accepted"));
		expect(r.written).toEqual(["status"]);
		expect(meta(r.text)).toEqual(["* Status: accepted", "* Deciders: Ana, Ben", "* Tags: storage"]);
	});

	test("new fields get bullets in Status, Deciders, Date, Consulted, Informed order; other bullets stay", () => {
		const r = edit(madr2, (f) => {
			f.date = "2026-12-27";
			f.informed = ["Ops"];
		});
		expect(meta(r.text)).toEqual(["* Status: proposed", "* Deciders: Ana, Ben", "* Date: 2026-12-27", "* Informed: Ops", "* Tags: storage"]);
		const first = edit(lines("# T", "", "* Date: 2026-01-01", "", "## Context and Problem Statement", "", "x"), (f) => (f.status = "accepted"));
		expect(first.text).toContain("* Status: accepted\n* Date: 2026-01-01\n");
	});

	test("people are joined with commas, and a cleared field loses its bullet", () => {
		const r = edit(madr2, (f) => {
			f.decisionMakers = ["Ana", "Ben", "Cy"];
			f.status = "";
		});
		expect(meta(r.text)).toEqual(["* Deciders: Ana, Ben, Cy", "* Tags: storage"]);
	});

	test("clearing every bullet removes the list; Technical Story stays", () => {
		const only = lines("# T", "", "* Status: proposed", "", "Technical Story: #12", "", "## Context and Problem Statement", "", "x");
		const r = edit(only, (f) => (f.status = ""));
		expect(r.text).toBe(lines("# T", "", "Technical Story: #12", "", "## Context and Problem Statement", "", "x"));
	});

	test("a name containing a comma is reported, not split", () => {
		const r = edit(madr2, (f) => (f.decisionMakers = ["Doe, Jane"]));
		expect(r.unsupported.map((u) => u.field)).toEqual(["decisionMakers"]);
		expect(r.text).toBe(madr2);
	});

	test("TC fields still go to the frontmatter", () => {
		const r = edit(madr2, (f) => (f.tc = { benefit: "b", category: "modularity", conditions: "", signals: [], signalsNote: "", confidence: 3, status: "", related: [] }));
		expect(r.text.startsWith("---\n")).toBe(true);
		expect(meta(r.text.slice(r.text.indexOf("# Title")))).toEqual(["* Status: proposed", "* Deciders: Ana, Ben", "* Tags: storage"]);
	});
});

describe("MADR 2 Positive/Negative Consequences", () => {
	const split = lines(
		"# T",
		"",
		"## Decision Outcome",
		"",
		'Chosen option: "A", because x.',
		"",
		"### Positive Consequences",
		"",
		"* fast",
		"",
		"### Negative Consequences",
		"",
		"* costly",
		"",
		"## Links",
		"",
		"* [l](u)"
	);

	test("a consequence goes into its kind's list, without a prefix", () => {
		const r = edit(split, (f) => f.decisionOutcome.consequences.push({ kind: "bad", text: "slow" }));
		expect(r.written).toEqual(["consequences"]);
		expect(changedRegion(split, r.text)).toEqual({ removed: [], added: ["* slow"] });
	});

	test("a neutral consequence gets its own section between Positive and Negative", () => {
		const r = edit(split, (f) => f.decisionOutcome.consequences.push({ kind: "neutral", text: "a side effect" }));
		expect(changedRegion(split, r.text).added).toEqual(["### Neutral Consequences", "", "* a side effect", ""]);
		expect(r.text.indexOf("### Neutral")).toBeLessThan(r.text.indexOf("### Negative"));
	});

	test("emptying a kind removes its section; a missing kind is created in order", () => {
		const r = edit(split, (f) => (f.decisionOutcome.consequences = [{ kind: "bad", text: "costly" }]));
		expect(r.text).not.toContain("Positive");
		const back = edit(r.text, (f) => f.decisionOutcome.consequences.push({ kind: "good", text: "fast" }));
		expect(back.text).toBe(split);
	});

	test("an unlabelled or qualified consequence is reported", () => {
		const plain = edit(split, (f) => f.decisionOutcome.consequences.push({ kind: "plain", text: "x" }));
		const qualified = edit(split, (f) => f.decisionOutcome.consequences.push({ kind: "bad", qualifier: "deferred", text: "x" }));
		for (const r of [plain, qualified]) {
			expect(r.unsupported.map((u) => u.field)).toEqual(["consequences"]);
			expect(r.text).toBe(split);
		}
	});

	test("an empty Positive heading is filled, not repeated", () => {
		const empty = split.replace("* fast\n\n", "");
		const r = edit(empty, (f) => f.decisionOutcome.consequences.unshift({ kind: "good", text: "fast" }));
		expect(r.text).toBe(split);
	});
});

describe("Considered Options written as text", () => {
	const text = lines("# T", "", "## Considered Options", "", "**Group**", "", "* A", "* B", "", "## Decision Outcome", "", "A.");

	test("text that stays grouped is written", () => {
		const r = edit(text, (f) => (f.consideredOptionsText = "**Group**\n\n* A\n* C"));
		expect(r.text).toContain("**Group**\n\n* A\n* C\n\n## Decision Outcome");
	});

	// Found by src/test/webview/single-edits.test.ts (2026-12): this was refused, because the section
	// reads back as options rather than as text.
	test("text that becomes one plain list is written, and then reads as options", () => {
		const r = edit(text, (f) => (f.consideredOptionsText = "* A\n* B"));
		expect(r.text).toBe(lines("# T", "", "## Considered Options", "", "* A", "* B", "", "## Decision Outcome", "", "A."));
		const after = readAdr(r.text).fields;
		expect(after.consideredOptionsText).toBe("");
		expect(after.consideredOptions.map((o) => o.title)).toEqual(["A", "B"]);
	});
});

describe("Consequences written as text", () => {
	const prose = lines("# T", "", "## Decision Outcome", "", "x", "", "### Consequences", "", "Builds get faster.", "", "### Confirmation", "", "y");

	test("the text is edited in place", () => {
		const r = edit(prose, (f) => (f.decisionOutcome.consequencesText = "Builds get slower."));
		expect(r.written).toEqual(["consequencesText"]);
		expect(changedRegion(prose, r.text)).toEqual({ removed: ["Builds get faster."], added: ["Builds get slower."] });
	});

	test("adding a list item is reported instead of failing verification", () => {
		const r = edit(prose, (f) => f.decisionOutcome.consequences.push({ kind: "good", text: "new" }));
		expect(r.unsupported.map((u) => u.field)).toEqual(["consequences"]);
		expect(r.text).toBe(prose);
	});

	test("clearing the text removes the section", () => {
		const r = edit(prose, (f) => (f.decisionOutcome.consequencesText = ""));
		expect(r.text).toBe(lines("# T", "", "## Decision Outcome", "", "x", "", "### Confirmation", "", "y"));
	});

	test("text is refused where Consequences is a list, and accepted where there are none", () => {
		const list = prose.replace("Builds get faster.", "* Good, because fast");
		expect(edit(list, (f) => (f.decisionOutcome.consequencesText = "z")).unsupported.map((u) => u.field)).toEqual(["consequencesText"]);
		const none = lines("# T", "", "## Decision Outcome", "", "x");
		expect(edit(none, (f) => (f.decisionOutcome.consequencesText = "z")).text).toBe(lines("# T", "", "## Decision Outcome", "", "x", "", "### Consequences", "", "z"));
	});

	test("an empty Consequences heading gets a list, not a second heading", () => {
		const empty = lines("# T", "", "## Decision Outcome", "", "x", "", "### Consequences", "", "### Confirmation", "", "y");
		const r = edit(empty, (f) => f.decisionOutcome.consequences.push({ kind: "good", text: "fast" }));
		expect(r.text.match(/### Consequences/g)).toHaveLength(1);
		expect(r.text).toContain("### Consequences\n\n* Good, because fast\n\n### Confirmation");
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
			consequencesText: "",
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
