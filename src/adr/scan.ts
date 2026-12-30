/**
 * Fence- and comment-aware scanner for ADR Markdown.
 *
 * Core invariant: the scan PARTITIONS the file. Every line belongs to exactly one of
 * frontmatter, a block, or a heading, in source order, so nothing can be lost between them.
 * Later stages bind fields to these line ranges and rewrite only the ranges that changed.
 *
 * This is deliberately simpler than full CommonMark: it models what ADRs use (ATX headings
 * at column 0, bullet and ordered lists with wrapped and nested lines, fences, HTML comments).
 * Anything else becomes a paragraph, which later stages leave untouched.
 */
import { Line, splitLines } from "./text";

/** Half-open range of line indices: [start, end). */
export interface Range {
	start: number;
	end: number;
}

export interface Frontmatter extends Range {
	/** Lines between the `---` delimiters (YAML source). */
	content: Range;
}

export interface ListItem extends Range {
	/** Columns before the marker. */
	indent: number;
	/** The marker as written: `*`, `-`, `+`, `1.`, `2)`. */
	marker: string;
	/** Column where the item's content starts; continuation lines indented this far belong to it. */
	contentIndent: number;
	/**
	 * Character offset in the first line where `text` starts (after the marker and its gap). Not
	 * `contentIndent` when the gap holds a tab: `*\tText` has content at column 4, offset 2.
	 */
	contentStart: number;
	/** Content without the marker and without continuation indentation, lines joined by "\n". */
	text: string;
}

export type Block =
	| (Range & { kind: "blank" })
	| (Range & { kind: "paragraph" })
	| (Range & { kind: "fence" })
	| (Range & { kind: "comment" })
	| (Range & { kind: "list"; items: ListItem[] });

export interface Section extends Range {
	/** Heading level, 1 to 6. */
	level: number;
	/** Line index of the heading itself (equal to `start`). */
	heading: number;
	/** Heading text without `#` marks and surrounding whitespace. */
	title: string;
	/** Content between the heading and the first child section. */
	blocks: Block[];
	children: Section[];
}

export interface ScannedDoc {
	bom: boolean;
	lines: Line[];
	frontmatter: Frontmatter | null;
	/** Body content before the first heading. */
	preamble: Block[];
	/** Top-level sections; deeper headings nest inside the nearest shallower one. */
	sections: Section[];
}

const HEADING = /^(#{1,6})(?:[ \t]+|$)(.*)$/;
const FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})(.*)$/;
const COMMENT_OPEN = /^ {0,3}<!--/;
const LIST_MARKER = /^( {0,3})([*+-]|\d{1,9}[.)])([ \t]+|$)/;
const FRONTMATTER_OPEN = /^---[ \t]*$/;
const FRONTMATTER_CLOSE = /^(?:---|\.\.\.)[ \t]*$/;

const isBlank = (text: string) => /^[ \t]*$/.test(text);

/** Leading whitespace width in columns, with tabs advancing to the next multiple of 4. */
/** Columns of `text`'s leading whitespace, starting at column `from` (tabs stop every 4 columns). */
function indentOf(text: string, from = 0): number {
	let col = from;
	for (const ch of text) {
		if (ch === " ") {
			col++;
		} else if (ch === "\t") {
			col += 4 - (col % 4);
		} else {
			break;
		}
	}
	return col - from;
}

/** Removes up to `columns` columns of leading whitespace. */
function stripIndent(text: string, columns: number): string {
	let col = 0;
	let i = 0;
	while (i < text.length && col < columns && (text[i] === " " || text[i] === "\t")) {
		col += text[i] === "\t" ? 4 - (col % 4) : 1;
		i++;
	}
	return text.slice(i);
}

function headingOf(text: string): { level: number; title: string } | null {
	const m = HEADING.exec(text);
	if (!m) {
		return null;
	}
	const title = m[2]
		.replace(/[ \t]+#+[ \t]*$/, "")
		.replace(/^#+[ \t]*$/, "")
		.trim();
	return { level: m[1].length, title };
}

/** Index just past the fence that opens at `start` (to EOF when it never closes). */
function fenceEnd(lines: Line[], start: number, strip: number): number {
	const open = FENCE_OPEN.exec(stripIndent(lines[start].text, strip));
	if (!open || (open[2][0] === "`" && open[3].includes("`"))) {
		return -1;
	}
	const char = open[2][0];
	const length = open[2].length;
	for (let i = start + 1; i < lines.length; i++) {
		const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(stripIndent(lines[i].text, strip));
		if (close && close[1][0] === char && close[1].length >= length) {
			return i + 1;
		}
	}
	return lines.length;
}

/** Index just past the HTML comment that opens at `start` (to EOF when it never closes). */
function commentEnd(lines: Line[], start: number): number {
	const first = lines[start].text;
	if (first.indexOf("-->", first.indexOf("<!--") + 4) !== -1) {
		return start + 1;
	}
	for (let i = start + 1; i < lines.length; i++) {
		if (lines[i].text.includes("-->")) {
			return i + 1;
		}
	}
	return lines.length;
}

function sameListKind(a: string, b: string): boolean {
	const ordered = (m: string) => /\d/.test(m);
	if (ordered(a) !== ordered(b)) {
		return false;
	}
	return ordered(a) ? a[a.length - 1] === b[b.length - 1] : a === b;
}

/** True when `text` starts a block that ends a paragraph or a lazy continuation line. */
function interrupts(lines: Line[], i: number): boolean {
	const text = lines[i].text;
	if (headingOf(text) || COMMENT_OPEN.test(text) || fenceEnd(lines, i, 0) !== -1) {
		return true;
	}
	const list = LIST_MARKER.exec(text);
	// An ordered list can only interrupt a paragraph when it starts at 1 (CommonMark rule).
	return list !== null && (!/\d/.test(list[2]) || /^1[.)]$/.test(list[2]));
}

/** Scans one list item starting at `start`; returns the item (trailing blanks excluded). */
function scanItem(lines: Line[], start: number): ListItem {
	const m = LIST_MARKER.exec(lines[start].text)!;
	const indent = m[1].length; // spaces only, so also a column
	const marker = m[2];
	// Content starts after the marker and its gap, measured from the marker's end (a tab there
	// reaches the next tab stop); an empty item or a 5+ column gap (indented code inside the
	// item) counts as one space, as in CommonMark.
	const gap = indentOf(m[3], indent + marker.length);
	const gapWidth = m[3].length === 0 || gap > 4 ? 1 : gap;
	const contentIndent = indent + marker.length + gapWidth;

	let lastContent = start;
	let i = start + 1;
	while (i < lines.length) {
		const text = lines[i].text;
		if (isBlank(text)) {
			i++;
			continue;
		}
		const afterBlank = i > lastContent + 1;
		if (indentOf(text) >= contentIndent) {
			const fence = fenceEnd(lines, i, contentIndent);
			i = fence !== -1 ? fence : i + 1;
			lastContent = i - 1;
			continue;
		}
		if (afterBlank || LIST_MARKER.test(text) || interrupts(lines, i)) {
			break;
		}
		lastContent = i; // lazy continuation of the item's paragraph
		i++;
	}

	const itemLines = lines.slice(start, lastContent + 1).map((l, k) =>
		k === 0 ? l.text.slice(m[0].length) : stripIndent(l.text, Math.min(contentIndent, indentOf(l.text)))
	);
	return { start, end: lastContent + 1, indent, marker, contentIndent, contentStart: m[0].length, text: itemLines.join("\n") };
}

function scanList(lines: Line[], start: number): Block {
	const items: ListItem[] = [];
	let i = start;
	for (;;) {
		const item = scanItem(lines, i);
		items.push(item);
		let next = item.end;
		while (next < lines.length && isBlank(lines[next].text)) {
			next++;
		}
		const m = next < lines.length ? LIST_MARKER.exec(lines[next].text) : null;
		if (!m || !sameListKind(m[2], item.marker)) {
			break;
		}
		i = next; // blank lines between items stay inside the list's range
	}
	return { kind: "list", start, end: items[items.length - 1].end, items };
}

type Entry = Block | { kind: "heading"; line: number; level: number; title: string };

function scanBody(lines: Line[], from: number): Entry[] {
	const entries: Entry[] = [];
	let i = from;
	while (i < lines.length) {
		const text = lines[i].text;
		if (isBlank(text)) {
			const start = i;
			while (i < lines.length && isBlank(lines[i].text)) {
				i++;
			}
			entries.push({ kind: "blank", start, end: i });
			continue;
		}
		const heading = headingOf(text);
		if (heading) {
			entries.push({ kind: "heading", line: i, ...heading });
			i++;
			continue;
		}
		const fence = fenceEnd(lines, i, 0);
		if (fence !== -1) {
			entries.push({ kind: "fence", start: i, end: fence });
			i = fence;
			continue;
		}
		if (COMMENT_OPEN.test(text)) {
			const end = commentEnd(lines, i);
			entries.push({ kind: "comment", start: i, end });
			i = end;
			continue;
		}
		if (LIST_MARKER.test(text)) {
			const list = scanList(lines, i);
			entries.push(list);
			i = list.end;
			continue;
		}
		const start = i++;
		while (i < lines.length && !isBlank(lines[i].text) && !interrupts(lines, i)) {
			i++;
		}
		entries.push({ kind: "paragraph", start, end: i });
	}
	return entries;
}

function scanFrontmatter(lines: Line[]): Frontmatter | null {
	if (lines.length === 0 || !FRONTMATTER_OPEN.test(lines[0].text)) {
		return null;
	}
	for (let i = 1; i < lines.length; i++) {
		if (FRONTMATTER_CLOSE.test(lines[i].text)) {
			return { start: 0, end: i + 1, content: { start: 1, end: i } };
		}
	}
	return null;
}

export function scan(source: string): ScannedDoc {
	const { bom, lines } = splitLines(source);
	const frontmatter = scanFrontmatter(lines);
	const preamble: Block[] = [];
	const sections: Section[] = [];
	const open: Section[] = [];

	for (const entry of scanBody(lines, frontmatter ? frontmatter.end : 0)) {
		if (entry.kind !== "heading") {
			(open.length > 0 ? open[open.length - 1].blocks : preamble).push(entry);
			continue;
		}
		while (open.length > 0 && open[open.length - 1].level >= entry.level) {
			open.pop()!.end = entry.line;
		}
		const section: Section = {
			start: entry.line,
			end: lines.length,
			level: entry.level,
			heading: entry.line,
			title: entry.title,
			blocks: [],
			children: [],
		};
		(open.length > 0 ? open[open.length - 1].children : sections).push(section);
		open.push(section);
	}
	for (const section of open) {
		section.end = lines.length;
	}
	return { bom, lines, frontmatter, preamble, sections };
}
