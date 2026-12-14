/**
 * @jest-environment node
 */
import * as path from "path";
import fc from "fast-check";
import { applyEdits } from "../../adr/edits";
import {
	FrontmatterChanges,
	frontmatterEdits,
	FrontmatterReadOnlyError,
	FrontmatterValue,
	readFrontmatter,
} from "../../adr/frontmatter";
import { scan } from "../../adr/scan";
import { loadDir } from "../corpus/corpus";

const read = (source: string) => readFrontmatter(scan(source));
const edit = (source: string, changes: FrontmatterChanges) => {
	const doc = scan(source);
	return applyEdits(source, frontmatterEdits(doc, readFrontmatter(doc), changes));
};
const fm = (...lines: string[]) => `---\n${lines.join("\n")}\n---\n\n# Title\n`;

describe("readFrontmatter", () => {
	test("reads values; dates stay strings; no frontmatter is empty and editable", () => {
		const result = read(fm("status: accepted", "date: 2026-01-30", "tc-confidence: 3", "tc-signals: [a, b]"));
		expect(result).toMatchObject({ present: true, editable: true, problems: [] });
		expect(result.data).toEqual({ status: "accepted", date: "2026-01-30", "tc-confidence": 3, "tc-signals": ["a", "b"] });
		expect(read("# Title\n")).toMatchObject({ present: false, editable: true, data: {} });
		expect(read("---\n---\n# T\n")).toMatchObject({ present: true, editable: true, data: {} });
	});

	test.each([
		["an anchor", fm("a: &x 1", "b: 2")],
		["an alias", fm("a: &x 1", "b: *x")],
		["an explicit tag", fm("a: !!str 5")],
		["a duplicate key", fm("a: 1", "a: 2")],
		["a syntax error", fm("a: [1, 2", "b: 3")],
		["a flow map root", fm("{a: 1, b: 2}")],
		["a list root", fm("- a", "- b")],
		["an indented map", fm("  a: 1", "  b: 2")],
	])("is read-only with %s, and refuses edits but not no-ops", (_why, source) => {
		const result = read(source);
		expect(result.editable).toBe(false);
		expect(result.problems.length).toBeGreaterThan(0);
		expect(() => edit(source, { status: "accepted" })).toThrow(FrontmatterReadOnlyError);
		expect(edit(source, {})).toBe(source);
	});
});

describe("frontmatterEdits: changing values", () => {
	test("a plain value changes in place; the key, spacing and a trailing comment stay", () => {
		expect(edit(fm("status:   proposed # todo", "date: 2026-01-30"), { status: "accepted" })).toBe(
			fm("status:   accepted # todo", "date: 2026-01-30")
		);
	});

	test("setting a key to its current value produces no edit", () => {
		const doc = scan(fm("status: accepted", "tc-signals: [a, b]", "tc-confidence: 3"));
		expect(
			frontmatterEdits(doc, readFrontmatter(doc), { status: "accepted", "tc-signals": ["a", "b"], "tc-confidence": 3 })
		).toEqual([]);
	});

	test.each([
		["single quotes stay single", "a: 'x'", "it's", "a: 'it''s'"],
		["double quotes stay double", 'a: "x"', "plain", 'a: "plain"'],
		["plain stays plain when it can", "a: x", "Sam Rivera, Alex Kim", "a: Sam Rivera, Alex Kim"],
		["plain falls back to double quotes", "a: x", "key: value", 'a: "key: value"'],
		["a number-like string is quoted", "a: x", "3", 'a: "3"'],
		["a comment-like string is quoted", "a: x", "# not a comment", 'a: "# not a comment"'],
		["an empty string is quoted", "a: x", "", 'a: ""'],
		["a line break forces double quotes", "a: x", "one\ntwo", 'a: "one\\ntwo"'],
		["folded stays folded", "a: >-\n  old text", "new text", "a: >-\n  new text"],
		["folded text with breaks becomes literal", "a: >-\n  old", "one\ntwo", "a: |-\n  one\n  two"],
		["literal keeps its indentation", "a: |-\n    old", "new", "a: |-\n    new"],
	])("%s", (_why, before, value, after) => {
		expect(edit(fm(before, "z: 1"), { a: value })).toBe(fm(after, "z: 1"));
	});

	test("numbers and booleans are written plain", () => {
		expect(edit(fm("tc-confidence: 3"), { "tc-confidence": 5 })).toBe(fm("tc-confidence: 5"));
		expect(edit(fm("a: 'x'"), { a: true })).toBe(fm("a: true"));
	});

	test("flow lists stay flow; items are quoted only when needed", () => {
		expect(edit(fm('a: [x, "y"]'), { a: ["x", "y", "a, b", "z"] })).toBe(fm('a: [x, y, "a, b", z]'));
		expect(edit(fm("a: [x]"), { a: [] })).toBe(fm("a: []"));
	});

	test("block lists stay block with their own indentation", () => {
		expect(edit(fm("a:", "  - x", "  - y", "b: 1"), { a: ["x", "z", "w"] })).toBe(
			fm("a:", "  - x", "  - z", "  - w", "b: 1")
		);
		expect(edit(fm("a:", "- x", "b: 1"), { a: ["y", "z"] })).toBe(fm("a:", "- y", "- z", "b: 1"));
	});

	test("an empty value is filled in after the colon", () => {
		expect(edit(fm("consulted:", "b: 1"), { consulted: "Jordan Lee" })).toBe(fm("consulted: Jordan Lee", "b: 1"));
	});

	test("changing kind rewrites only that key's lines, using the file's list style", () => {
		const block = fm("tc-signals: one", "tc-related:", "  - ADR-0001");
		expect(edit(block, { "tc-signals": ["one", "two"] })).toBe(
			fm("tc-signals:", "  - one", "  - two", "tc-related:", "  - ADR-0001")
		);
		const flow = fm("tc-signals: one", "decision-makers: [Sam]");
		expect(edit(flow, { "tc-signals": ["one", "two"] })).toBe(fm("tc-signals: [one, two]", "decision-makers: [Sam]"));
		expect(edit(fm("a:", "  - x", "b: 1"), { a: "x" })).toBe(fm("a: x", "b: 1"));
	});
});

describe("frontmatterEdits: removing and adding keys", () => {
	test("removing a key deletes only its lines; comments and other keys stay", () => {
		const before = fm("status: accepted", "tc-signals:", "  - a", "  - b", "# about confidence", "tc-confidence: 3");
		expect(edit(before, { "tc-signals": null })).toBe(fm("status: accepted", "# about confidence", "tc-confidence: 3"));
		expect(edit(before, { missing: null })).toBe(before);
	});

	test("new keys go in canonical order", () => {
		const daw = fm("status: accepted", "date: 2026-03-02", "tc-benefit: b", "tc-confidence: 3", "tc-related: [ADR-0001]");
		expect(edit(daw, { "tc-status": "anticipated", "tc-schema-version": 1, "decision-makers": "Sam" })).toBe(
			fm(
				"status: accepted",
				"date: 2026-03-02",
				"decision-makers: Sam",
				"tc-schema-version: 1",
				"tc-benefit: b",
				"tc-confidence: 3",
				"tc-status: anticipated",
				"tc-related: [ADR-0001]"
			)
		);
	});

	test("a new key goes before the nearest later canonical key, and unknown keys go last", () => {
		expect(edit(fm("nav_order: 7", "date: 2026-01-01"), { status: "proposed", extra: "x" })).toBe(
			fm("nav_order: 7", "status: proposed", "date: 2026-01-01", "extra: x")
		);
	});

	test("a key replaced in the same change keeps its place", () => {
		expect(edit(fm("status: a", "date: d"), { status: null, "decision-makers": "Sam" })).toBe(
			fm("date: d", "decision-makers: Sam")
		);
	});

	test("frontmatter is created when missing, after any BOM, with a blank line before the title", () => {
		expect(edit("\uFEFF# Title\n", { status: "proposed", "tc-signals": ["a"] })).toBe(
			"\uFEFF---\nstatus: proposed\ntc-signals:\n  - a\n---\n\n# Title\n"
		);
		expect(edit("\n# Title\n", { status: "proposed" })).toBe("---\nstatus: proposed\n---\n\n# Title\n");
	});

	test("frontmatter is removed when its last key goes, unless it holds a comment", () => {
		expect(edit(fm("tc-benefit: b", "tc-confidence: 3"), { "tc-benefit": null, "tc-confidence": null })).toBe(
			"# Title\n"
		);
		expect(edit(fm("# keep me", "tc-benefit: b"), { "tc-benefit": null })).toBe(fm("# keep me"));
	});

	test("CRLF files get CRLF in new and changed lines", () => {
		const crlf = fm("status: accepted", "tc-signals:", "  - a").replace(/\n/g, "\r\n");
		const result = edit(crlf, { "tc-signals": ["a", "b"], "tc-status": "partial" });
		expect(result).toBe(fm("status: accepted", "tc-signals:", "  - a", "  - b", "tc-status: partial").replace(/\n/g, "\r\n"));
	});
});

describe("frontmatterEdits: corpus locality", () => {
	const ROOT = path.join(__dirname, "..", "..", "..");
	const files = [
		...loadDir(path.join(ROOT, "docs", "decisions"), "repo"),
		...loadDir(path.join(__dirname, "..", "fixtures", "patterns"), "patterns"),
	].filter((f) => read(f.lf).present && read(f.lf).editable);

	const changed = (value: unknown): FrontmatterValue =>
		Array.isArray(value)
			? [...value.map(String), "added item"]
			: typeof value === "number"
			? value + 1
			: `${value ?? ""} (changed: it's "new")`;

	test("the corpus has editable frontmatter to test", () => {
		expect(files.length).toBeGreaterThanOrEqual(10);
	});

	for (const file of files) {
		test(`${file.id}: editing one key changes only that key's lines`, () => {
			const before = read(file.lf);
			const lines = file.lf.split("\n");
			for (const entry of before.entries) {
				const value = changed(before.data[entry.key]);
				const after = edit(file.lf, { [entry.key]: value });
				expect(read(after).data).toEqual({ ...before.data, [entry.key]: value });
				const out = after.split("\n");
				const tail = lines.length - entry.lastLine - 1;
				expect(out.slice(0, entry.keyLine)).toEqual(lines.slice(0, entry.keyLine));
				expect(out.slice(out.length - tail)).toEqual(lines.slice(lines.length - tail));
			}
		});
	}
});

describe("frontmatterEdits: properties", () => {
	const STYLES = ["a: x", "a: 'x'", 'a: "x"', "a: >-\n  x", "a: |-\n  x", "a:", "a: [x]", "a:\n  - x"];
	const TEXT = fc.oneof(
		fc.string(),
		fc.fullUnicodeString(),
		fc.constantFrom("yes", "null", "~", "3.0", "0x1F", "- item", "[x]", "{x}", "a #b", "'q'", '"q"', "x\\y", " lead", "trail ", "\t", "@x", "`x`", "%x", "!x", "&x", "*x", "|", ">")
	);

	test("any text or list written to any style reads back exactly", () => {
		fc.assert(
			fc.property(fc.constantFrom(...STYLES), fc.oneof(TEXT, fc.array(TEXT, { maxLength: 4 })), (style, value) => {
				const after = edit(fm(style, "z: 1"), { a: value });
				const result = read(after);
				expect(result.editable).toBe(true);
				expect(result.data).toEqual({ a: value, z: 1 });
			}),
			{ numRuns: 3000 }
		);
	});
});
