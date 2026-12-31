/**
 * YAML frontmatter: read it with `yaml` v2, and write changes as minimal text edits.
 *
 * The YAML is never re-dumped. A changed value has only its own characters replaced,
 * in the style it was written in (plain, quoted, folded, flow `[a, b]` or block `- a`)
 * when that style can hold the new value, otherwise double-quoted. Removing a key deletes
 * only its own lines. New keys go in canonical MADR/TC order. Keys this module is not
 * asked to change, comments and blank lines are never touched.
 *
 * Frontmatter that can't be edited safely (YAML errors, duplicate keys, anchors/aliases,
 * explicit tags, a root that isn't a plain `key: value` map) is read-only: it is still read
 * where possible, but any attempt to change it throws `FrontmatterReadOnlyError`.
 */
import { isAlias, isMap, isNode, isScalar, isSeq, parseDocument, Scalar, visit } from "yaml";
import { insert, pos, Position, replace, TextEdit } from "./edits";
import { ScannedDoc } from "./scan";

export type FrontmatterValue = string | number | boolean | string[];
/** Changes to apply: a value sets the key, `null` removes it, `undefined` leaves it alone. */
export type FrontmatterChanges = Record<string, FrontmatterValue | null | undefined>;

/** MADR 4.0 metadata, then the TC annotation keys, in the order new keys are inserted. */
export const CANONICAL_KEYS = [
	"status",
	"date",
	"decision-makers",
	"consulted",
	"informed",
	"tc-schema-version",
	"tc-benefit",
	"tc-category",
	"tc-conditions",
	"tc-signals",
	"tc-signals-note",
	"tc-confidence",
	"tc-status",
	"tc-related",
];

type Style = "empty" | "plain" | "single" | "double" | "literal" | "folded" | "flow" | "block" | "other";

interface Entry {
	key: string;
	style: Style;
	/** Line of the key (always column 0). */
	keyLine: number;
	/** Last line holding any of the value. */
	lastLine: number;
	/** The value's own text: replacing just this keeps the key, spacing and any trailing comment. */
	valueStart: Position;
	valueEnd: Position;
	/** Indentation of block list items or block scalar content. */
	indent: string;
	/** Where each item of a list value (flow or block) is, in order; null for an item that isn't
	 * a plain node. Empty for other values. */
	items: ({ start: Position; end: Position } | null)[];
}

export interface Frontmatter {
	present: boolean;
	editable: boolean;
	/** Why the frontmatter is read-only (empty when editable). */
	problems: string[];
	/** Parsed values; dates stay strings. Best effort when read-only. */
	data: Record<string, unknown>;
	entries: Entry[];
}

export class FrontmatterReadOnlyError extends Error {
	constructor(problems: string[]) {
		super(`The YAML frontmatter can't be edited safely: ${problems.join("; ")}`);
		this.name = "FrontmatterReadOnlyError";
	}
}

/** Builds offset <-> position mapping for the YAML source between the `---` lines. */
function yamlSource(doc: ScannedDoc) {
	const { content } = doc.frontmatter!;
	const lines = doc.lines.slice(content.start, content.end);
	const starts: number[] = [];
	let text = "";
	for (const line of lines) {
		starts.push(text.length);
		text += line.text + line.eol;
	}
	const toPosition = (offset: number): Position => {
		let i = starts.length - 1;
		while (i > 0 && starts[i] > offset) {
			i--;
		}
		return pos(content.start + i, offset - (starts[i] ?? 0));
	};
	return { text, toPosition };
}

export function readFrontmatter(doc: ScannedDoc): Frontmatter {
	if (!doc.frontmatter) {
		return { present: false, editable: true, problems: [], data: {}, entries: [] };
	}
	const { text, toPosition } = yamlSource(doc);
	const yamlDoc = parseDocument(text);
	const problems = yamlDoc.errors.map((e) => e.message.split("\n")[0]);
	const entries: Entry[] = [];

	visit(yamlDoc, (_key, node) => {
		if (isAlias(node)) {
			problems.push("uses an alias (*name)");
		} else if (isNode(node) && node.anchor) {
			problems.push(`uses an anchor (&${node.anchor})`);
		} else if (isNode(node) && node.tag) {
			problems.push(`uses an explicit tag (${node.tag})`);
		}
	});

	const root = yamlDoc.contents;
	if (root !== null && !(isScalar(root) && root.value === null)) {
		if (!isMap(root) || root.flow) {
			problems.push("is not a block of `key: value` lines");
		} else {
			for (const pair of root.items) {
				const key = pair.key;
				if (!isScalar(key) || typeof key.value !== "string" || !key.range) {
					problems.push("has a key that is not plain text");
					continue;
				}
				const keyStart = toPosition(key.range[0]);
				if (keyStart.character !== 0) {
					problems.push(`key "${key.value}" does not start at column 0`);
					continue;
				}
				const value = pair.value;
				let style: Style = "other";
				let range = isNode(value) ? value.range : undefined;
				if (isScalar(value)) {
					style = scalarStyle(value);
				} else if (isSeq(value)) {
					style = value.flow ? "flow" : "block";
				}
				if (!range) {
					// `key:` with nothing after it: the value position is just after the colon.
					const colon = text.indexOf(":", key.range[1]);
					range = [colon + 1, colon + 1, colon + 1];
					style = "empty";
				}
				// Stop before a trailing line break so the edit stays on the value's own lines.
				let end = range[1];
				while (end > range[0] && (text[end - 1] === "\n" || text[end - 1] === "\r")) {
					end--;
				}
				const valueStart = toPosition(range[0]);
				const valueEnd = toPosition(end);
				// A node's range[1] is where its value ends, before any comment or line break.
				const items = isSeq(value)
					? value.items.map((item) => (isNode(item) && item.range ? { start: toPosition(item.range[0]), end: toPosition(item.range[1]) } : null))
					: [];
				let indent = "";
				if (style === "block") {
					indent = " ".repeat(valueStart.character);
				} else if (style === "literal" || style === "folded") {
					const contentLine = doc.lines[valueStart.line + 1]?.text ?? "";
					indent = /^[ \t]*/.exec(contentLine)![0] || "  ";
				}
				entries.push({
					key: key.value,
					style,
					keyLine: keyStart.line,
					lastLine: end > range[0] ? toPosition(end - 1).line : keyStart.line,
					valueStart,
					valueEnd,
					indent,
					items,
				});
			}
		}
	}

	let data: Record<string, unknown> = {};
	try {
		const js = yamlDoc.toJS();
		data = js && typeof js === "object" && !Array.isArray(js) ? js : {};
	} catch {
		// Leave data empty; `problems` already explains why.
	}
	return { present: true, editable: problems.length === 0, problems: [...new Set(problems)], data, entries };
}

function scalarStyle(scalar: Scalar): Style {
	switch (scalar.type) {
		case Scalar.QUOTE_SINGLE:
			return "single";
		case Scalar.QUOTE_DOUBLE:
			return "double";
		case Scalar.BLOCK_LITERAL:
			return "literal";
		case Scalar.BLOCK_FOLDED:
			return "folded";
		default:
			return scalar.value === null ? "empty" : "plain";
	}
}

/** True when `yaml` reads `source` (one `k: ...` document) back as exactly `expected`. */
function readsAs(source: string, expected: unknown): boolean {
	const parsed = parseDocument(source);
	if (parsed.errors.length > 0 || parsed.warnings.length > 0) {
		return false;
	}
	try {
		return sameValue(parsed.toJS()?.k, expected);
	} catch {
		return false; // e.g. plain `*x` reads as an alias to a missing anchor
	}
}

function sameValue(a: unknown, b: unknown): boolean {
	if (Array.isArray(a) && Array.isArray(b)) {
		return a.length === b.length && a.every((x, i) => x === b[i]);
	}
	return a === b;
}

const singleQuoted = (s: string) => `'${s.replace(/'/g, "''")}'`;
const doubleQuoted = (s: string) => JSON.stringify(s); // JSON strings are valid YAML double-quoted scalars

/** Renders a scalar for use after `key: `, keeping `preferred` style when it can hold the value. */
function renderScalar(value: string | number | boolean, preferred: Style, indent: string): string {
	if (typeof value !== "string") {
		return String(value);
	}
	const candidates: string[] = [];
	if (preferred === "literal" || preferred === "folded") {
		// Folded style turns single line breaks into spaces, so text with breaks uses literal.
		const header = preferred === "folded" && !value.includes("\n") ? ">-" : "|-";
		if (value !== "" && !/^\s|\s$/.test(value)) {
			candidates.push(`${header}\n${value.split("\n").map((l) => (l ? indent + l : l)).join("\n")}`);
		}
	}
	if (preferred === "single") {
		candidates.push(singleQuoted(value));
	}
	if (preferred !== "double") {
		candidates.push(value);
	}
	candidates.push(doubleQuoted(value));
	return candidates.find((c) => !(c === value && value.includes("\n")) && readsAs(`k: ${c}\n`, value))!;
}

/** Renders a list item inside a flow sequence `[...]` or after `- `. */
function renderItem(item: string, flow: boolean): string {
	const plainOk = flow ? readsAs(`k: [${item}]\n`, [item]) : readsAs(`k:\n  - ${item}\n`, [item]);
	return plainOk && !item.includes("\n") ? item : doubleQuoted(item);
}

/** Renders everything after `key:` (including the separating space or line break). */
function renderValue(value: FrontmatterValue, style: Style, indent: string): string {
	if (Array.isArray(value)) {
		if (value.length === 0) {
			return " []";
		}
		if (style === "flow") {
			return ` [${value.map((v) => renderItem(v, true)).join(", ")}]`;
		}
		return value.map((v) => `\n${indent}- ${renderItem(v, false)}`).join("");
	}
	return ` ${renderScalar(value, style, indent || "  ")}`;
}

/**
 * Turns `changes` into minimal edits of the frontmatter (creating or removing the whole
 * block when needed). Changes equal to the current value produce no edit.
 */
export function frontmatterEdits(doc: ScannedDoc, fm: Frontmatter, changes: FrontmatterChanges): TextEdit[] {
	const wanted = Object.entries(changes).filter(
		([key, value]) => value !== undefined && !(value === null ? !(key in fm.data) : sameValue(fm.data[key], value))
	) as [string, FrontmatterValue | null][];
	if (wanted.length === 0) {
		return [];
	}
	if (!fm.editable) {
		throw new FrontmatterReadOnlyError(fm.problems);
	}

	const edits: TextEdit[] = [];
	const byKey = new Map(fm.entries.map((e) => [e.key, e]));
	const removed = new Set(wanted.filter(([, v]) => v === null).map(([k]) => k));
	const listStyle: Style = fm.entries.some((e) => e.style === "flow") && !fm.entries.some((e) => e.style === "block")
		? "flow"
		: "block";
	const listIndent = fm.entries.find((e) => e.style === "block")?.indent ?? "  ";

	// The whole block goes when every key is removed and nothing else (such as a comment) is in it.
	const remaining = fm.entries.filter((e) => !removed.has(e.key));
	const additions = wanted.filter(([k, v]) => v !== null && !byKey.has(k)) as [string, FrontmatterValue][];
	if (fm.present && remaining.length === 0 && additions.length === 0) {
		const { content } = doc.frontmatter!;
		const owned = new Set(fm.entries.flatMap((e) => lineSpan(e.keyLine, e.lastLine + 1)));
		const onlyKeys = lineSpan(content.start, content.end).every((l) => owned.has(l) || /^\s*$/.test(doc.lines[l].text));
		if (onlyKeys) {
			// The blank line that separated the block from the title goes with it.
			const { start, end } = doc.frontmatter!;
			const blankAfter = end < doc.lines.length && /^\s*$/.test(doc.lines[end].text);
			return [replace(pos(start), pos(blankAfter ? end + 1 : end), "")];
		}
	}

	for (const [key, value] of wanted) {
		const entry = byKey.get(key);
		if (!entry) {
			continue; // additions are handled below
		}
		const isList = Array.isArray(value);
		const scalarStyles: Style[] = ["empty", "plain", "single", "double", "literal", "folded"];
		if (value === null) {
			edits.push(replace(pos(entry.keyLine), pos(entry.lastLine + 1), ""));
		} else if (isList && (entry.style === "flow" || entry.style === "block")) {
			// List stays a list in its own style. Block lists are spliced from the first `-`,
			// which already has its indent, so the rendered text drops its leading break + indent.
			const rendered = renderValue(value, entry.style, entry.indent);
			const text = entry.style === "block" ? rendered.replace(/^\n[ \t]*/, "") : rendered.slice(1);
			edits.push(replace(entry.valueStart, entry.valueEnd, text));
		} else if (!isList && scalarStyles.includes(entry.style)) {
			// Scalar stays a scalar in its own style. An empty value is spliced right after the colon.
			const rendered = renderValue(value, entry.style, entry.indent);
			edits.push(replace(entry.valueStart, entry.valueEnd, entry.style === "empty" ? rendered : rendered.slice(1)));
		} else {
			// The kind changes (scalar <-> list, or a nested map): rewrite just this key's lines.
			const text = `${key}:${renderValue(value, isList ? listStyle : "plain", listIndent)}\n`;
			edits.push(replace(pos(entry.keyLine), pos(entry.lastLine + 1), text));
		}
	}

	if (additions.length > 0) {
		const rank = (k: string) => {
			const i = CANONICAL_KEYS.indexOf(k);
			return i === -1 ? CANONICAL_KEYS.length : i;
		};
		const groups = new Map<number, string[]>();
		for (const [key, value] of additions.sort((a, b) => rank(a[0]) - rank(b[0]))) {
			const line = fm.present ? insertionLine(doc, fm, key, rank, removed) : 0;
			const text = `${key}:${renderValue(value, Array.isArray(value) ? listStyle : "plain", listIndent)}\n`;
			groups.set(line, [...(groups.get(line) ?? []), text]);
		}
		groups.forEach((texts, line) => {
			const body = texts.join("");
			// A new block is separated from the title by a blank line, as in the MADR template.
			const gap = doc.lines.length > 0 && !/^\s*$/.test(doc.lines[0].text) ? "\n" : "";
			edits.push(insert(pos(line), fm.present ? body : `---\n${body}---\n${gap}`));
		});
	}
	return edits;
}

/** Line before which a new key goes: after the nearest earlier canonical key, else before the nearest later one. */
function insertionLine(
	doc: ScannedDoc,
	fm: Frontmatter,
	key: string,
	rank: (k: string) => number,
	removed: Set<string>
): number {
	const existing = fm.entries.filter((e) => !removed.has(e.key) && CANONICAL_KEYS.includes(e.key));
	const before = existing.filter((e) => rank(e.key) < rank(key)).sort((a, b) => rank(b.key) - rank(a.key))[0];
	if (before) {
		return before.lastLine + 1;
	}
	const after = existing.filter((e) => rank(e.key) > rank(key)).sort((a, b) => rank(a.key) - rank(b.key))[0];
	return after ? after.keyLine : doc.frontmatter!.content.end;
}

function lineSpan(start: number, end: number): number[] {
	return Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i);
}
