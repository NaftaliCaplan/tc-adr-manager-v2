/**
 * @jest-environment node
 */
import * as path from "path";
import fc from "fast-check";
import { Block, Range, scan, ScannedDoc, Section } from "../../adr/scan";
import { dominantEol, joinLines, splitLines } from "../../adr/text";
import { loadDir, variant, VARIANTS } from "../corpus/corpus";

/**
 * Checks the scanner's core invariant: frontmatter, blocks and headings cover every line
 * exactly once, in order; sections nest by level; list items lie inside their list, in order.
 * Returns a list of problems (empty when the scan is a valid partition).
 */
function partitionProblems(doc: ScannedDoc): string[] {
	const problems: string[] = [];
	const owned: Range[] = [];
	const checkItems = (block: Block) => {
		if (block.kind !== "list") {
			return;
		}
		let prev = block.start;
		block.items.forEach((item, k) => {
			if (item.start < prev || item.end <= item.start || item.end > block.end) {
				problems.push(`list ${block.start}: item ${k} [${item.start},${item.end}) out of order or range`);
			}
			prev = item.end;
		});
		if (block.items[0].start !== block.start || block.items[block.items.length - 1].end !== block.end) {
			problems.push(`list ${block.start}: items don't span the list`);
		}
	};
	const visit = (section: Section, parentLevel: number) => {
		if (section.level <= parentLevel) {
			problems.push(`section "${section.title}" (h${section.level}) nested under h${parentLevel}`);
		}
		owned.push({ start: section.heading, end: section.heading + 1 });
		section.blocks.forEach((b) => (owned.push(b), checkItems(b)));
		section.children.forEach((c) => visit(c, section.level));
		const last = section.children.length
			? section.children[section.children.length - 1].end
			: section.blocks.length
			? section.blocks[section.blocks.length - 1].end
			: section.heading + 1;
		if (section.start !== section.heading || section.end !== last) {
			problems.push(`section "${section.title}" range [${section.start},${section.end}) != content end ${last}`);
		}
	};
	if (doc.frontmatter) {
		owned.push(doc.frontmatter);
	}
	doc.preamble.forEach((b) => (owned.push(b), checkItems(b)));
	doc.sections.forEach((s) => visit(s, 0));

	let next = 0;
	for (const r of owned) {
		if (r.start !== next || r.end <= r.start) {
			problems.push(`gap or overlap at line ${next}: next range is [${r.start},${r.end})`);
			return problems;
		}
		next = r.end;
	}
	if (next !== doc.lines.length) {
		problems.push(`lines ${next}..${doc.lines.length} are not owned by anything`);
	}
	return problems;
}

const titles = (sections: Section[]): unknown[] =>
	sections.map((s) => (s.children.length ? [s.title, titles(s.children)] : s.title));
const blockKinds = (doc: ScannedDoc, i = 0) => doc.sections[i].blocks.map((b) => b.kind);
const lists = (doc: ScannedDoc): Extract<Block, { kind: "list" }>[] => {
	const all: Block[] = [...doc.preamble];
	const walk = (s: Section) => (all.push(...s.blocks), s.children.forEach(walk));
	doc.sections.forEach(walk);
	return all.filter((b): b is Extract<Block, { kind: "list" }> => b.kind === "list");
};

describe("splitLines", () => {
	test.each([
		["", 0],
		["a", 1],
		["a\n", 1],
		["a\r\nb\rc\n", 3],
		["﻿# t\r\n\r\n", 2],
	])("round-trips %j", (source, count) => {
		const split = splitLines(source);
		expect(split.lines).toHaveLength(count);
		expect(joinLines(split)).toBe(source);
	});

	test("dominantEol picks the most common terminator, preferring LF on ties", () => {
		expect(dominantEol(splitLines("a\r\nb\r\nc\n").lines)).toBe("\r\n");
		expect(dominantEol(splitLines("a\r\nb\n").lines)).toBe("\n");
		expect(dominantEol(splitLines("a").lines)).toBe("\n");
	});
});

describe("scan: corpus partition", () => {
	const ROOT = path.join(__dirname, "..", "..", "..");
	const STUDY = path.join(ROOT, "docs", "evaluation", "material-during-study", "tasks", "Snackato Inc");
	const files = [
		...loadDir(path.join(ROOT, "docs", "decisions"), "repo"),
		...["IT", "Marketing", "Procurement", "R&D"].flatMap((d) => loadDir(path.join(STUDY, d, "docs", "decisions"), d)),
		...loadDir(path.join(__dirname, "..", "fixtures", "patterns"), "patterns"),
		...loadDir(path.join(__dirname, "..", "fixtures", "extension-generated"), "extension"),
	];
	for (const file of files) {
		test.each(VARIANTS)(`${file.id} (%s)`, (v) => {
			const source = variant(file, v);
			const doc = scan(source);
			expect(partitionProblems(doc)).toEqual([]);
			expect(joinLines(doc)).toBe(source);
		});
	}
});

describe("scan: structure", () => {
	test("frontmatter is found only at line 0 and only when closed", () => {
		expect(scan("---\na: 1\n---\n# T\n").frontmatter).toEqual({ start: 0, end: 3, content: { start: 1, end: 2 } });
		expect(scan("---\r\na: 1\r\n...\r\n").frontmatter?.end).toBe(3);
		expect(scan("---\na: 1\n# never closed\n").frontmatter).toBeNull();
		expect(scan("\n---\na: 1\n---\n").frontmatter).toBeNull();
	});

	test("headings nest by level; #hashtags and indented # are not headings", () => {
		const doc = scan("# Title\n## A\n### A1\n## B\n#hashtag\n    # code\n# Second\n");
		expect(titles(doc.sections)).toEqual([["Title", [["A", ["A1"]], "B"]], "Second"]);
		expect(doc.sections[0].children[1].blocks.map((b) => b.kind)).toEqual(["paragraph"]);
	});

	test("closing #s are dropped from titles", () => {
		expect(scan("## Links ##\n").sections[0].title).toBe("Links");
		expect(scan("##\n").sections[0].title).toBe("");
	});

	test("## inside a code fence or HTML comment is not a heading", () => {
		const doc = scan(
			"# T\n```md\n## Not a heading\n```\n<!--\n## Nor this\n-->\n~~~~\n## Unclosed fence runs to EOF\n"
		);
		expect(titles(doc.sections)).toEqual(["T"]);
		expect(blockKinds(doc)).toEqual(["fence", "comment", "fence"]);
	});

	test("a fence only closes on the same character with at least the same length", () => {
		const doc = scan("# T\n````\n```\n~~~~\n````\n## After\n");
		expect(titles(doc.sections)).toEqual([["T", ["After"]]]);
		expect(blockKinds(doc)).toEqual(["fence"]);
	});

	test("a one-line comment is its own block", () => {
		const doc = scan("# T\n<!-- optional -->\ntext\n");
		expect(blockKinds(doc)).toEqual(["comment", "paragraph"]);
	});
});

describe("scan: lists", () => {
	test("hard-wrapped items keep their continuation lines", () => {
		const [list] = lists(scan("# T\n* Good, because one\n  two\n* Bad, because three\n"));
		expect(list.items.map((i) => i.text)).toEqual(["Good, because one\ntwo", "Bad, because three"]);
	});

	test("lazy continuation lines (no indent) belong to the item", () => {
		const [list] = lists(scan("* first\nstill first\n* second\n"));
		expect(list.items.map((i) => [i.start, i.end])).toEqual([
			[0, 2],
			[2, 3],
		]);
	});

	test("nested bullets and indented paragraphs stay inside their item", () => {
		const [list] = lists(scan("- a\n  - a.1\n  - a.2\n\n  more a\n- b\n"));
		expect(list.items).toHaveLength(2);
		expect(list.items[0].text).toBe("a\n- a.1\n- a.2\n\nmore a");
	});

	test("blank lines between items keep one loose list; trailing blanks are not part of it", () => {
		const doc = scan("# T\n* a\n\n* b\n\nafter\n");
		expect(blockKinds(doc)).toEqual(["list", "blank", "paragraph"]);
		expect(lists(doc)[0].items.map((i) => i.text)).toEqual(["a", "b"]);
	});

	test("a different bullet character starts a new list", () => {
		expect(lists(scan("* a\n- b\n")).map((l) => l.items.length)).toEqual([1, 1]);
	});

	test("ordered lists, and a heading ends a list", () => {
		const doc = scan("# T\n1. one\n2) two\n10. ten\n## Next\n");
		expect(lists(doc).map((l) => l.items.map((i) => i.marker))).toEqual([["1."], ["2)"], ["10."]]);
		expect(titles(doc.sections)).toEqual([["T", ["Next"]]]);
	});

	test("a bullet interrupts a paragraph; an ordered item only when it starts at 1", () => {
		expect(blockKinds(scan("# T\ntext\n* item\n"))).toEqual(["paragraph", "list"]);
		expect(blockKinds(scan("# T\nyear\n2026. was good\n"))).toEqual(["paragraph"]);
	});

	test("a code fence inside an item may contain heading-like lines", () => {
		const doc = scan("# T\n* item\n  ```\n  ## not a heading\n  ```\n* next\n");
		expect(titles(doc.sections)).toEqual(["T"]);
		expect(lists(doc)[0].items).toHaveLength(2);
	});

	test("thematic breaks and bold labels are paragraphs, not list items", () => {
		expect(blockKinds(scan("# T\n---\n***\n**Where to resize**\n"))).toEqual(["paragraph"]);
	});
});

describe("scan: properties", () => {
	const LINE = fc.constantFrom(
		"",
		"   ",
		"# Title",
		"## Section",
		"### Sub",
		"#tag",
		"---",
		"...",
		"* item",
		"- item",
		"+ item",
		"1. item",
		"2) item",
		"  continued",
		"    deep",
		"\tTabbed",
		"```",
		"~~~",
		"```js",
		"<!--",
		"-->",
		"<!-- one -->",
		"text",
		"Chosen option: \"X\"",
		"status: accepted",
		"*",
		"-",
		"﻿"
	);
	const EOL = fc.constantFrom("\n", "\r\n", "\r");
	const DOC = fc
		.tuple(fc.boolean(), fc.array(fc.tuple(LINE, EOL), { maxLength: 40 }), fc.boolean())
		.map(([bom, lines, finalEol]) => {
			const body = lines.map(([text, eol]) => text + eol).join("");
			const trimmed = finalEol || body.length === 0 ? body : body.replace(/(\r\n|\n|\r)$/, "");
			return (bom ? "﻿" : "") + trimmed;
		});

	test("any input scans without throwing, partitions every line, and joins back exactly", () => {
		fc.assert(
			fc.property(DOC, (source) => {
				const doc = scan(source);
				expect(partitionProblems(doc)).toEqual([]);
				expect(joinLines(doc)).toBe(source);
			}),
			{ numRuns: 3000 }
		);
	});
});
