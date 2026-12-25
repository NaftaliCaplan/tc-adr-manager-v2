/**
 * The one normaliser shared by the reader, the writer and (from step 5) the webview.
 * The writer compares field values with these functions, so the same text read twice, or
 * round-tripped through the webview, never counts as a change.
 */
import type { Arg, ArgKind } from "./model";

const LIST_MARKER = /^([*+-]|\d{1,9}[.)])[ \t]/;
const FENCE = /^(`{3,}|~{3,})/;

/**
 * Display text of a list item, from the scanner's item text (marker and continuation
 * indentation already removed). Hard-wrapped continuation lines join with a space;
 * nested bullets, code fences and blank-line paragraphs keep their line breaks.
 */
export function itemText(scanned: string): string {
	const lines = scanned.split("\n");
	let out = lines[0].trim();
	let inFence = FENCE.test(lines[0].trim());
	for (let i = 1; i < lines.length; i++) {
		const line = lines[i];
		const trimmed = line.trim();
		const startsBlock = trimmed === "" || lines[i - 1].trim() === "" || LIST_MARKER.test(trimmed) || FENCE.test(trimmed);
		if (inFence || startsBlock) {
			out += "\n" + line.replace(/[ \t]+$/, "");
		} else {
			out += " " + trimmed;
		}
		if (FENCE.test(trimmed)) {
			inFence = !inFence;
		}
	}
	return out.replace(/\n+$/, "");
}

const ARG_PREFIX = /^(good|neutral|bad)(?:\/([^,\n]+?))?[ \t]*,[ \t]*because\b[ \t]*/i;

/**
 * Splits a `Good, because …` / `Neutral, because …` / `Bad, because …` item; anything else is plain.
 * A qualifier after a slash is kept: `Bad/deferred, because …` is Bad with qualifier "deferred",
 * so it counts as Bad and the writer can put "/deferred" back.
 */
export function parseArg(text: string): Arg {
	const m = ARG_PREFIX.exec(text);
	if (!m) {
		return { kind: "plain", text };
	}
	const arg: Arg = { kind: m[1].toLowerCase() as ArgKind, text: text.slice(m[0].length) };
	if (m[2]) {
		arg.qualifier = m[2].trim();
	}
	return arg;
}

/**
 * Canonical form of a text value for comparison only: LF line endings, trimmed,
 * whitespace inside a paragraph collapsed (so hard-wrapping doesn't count as a change),
 * paragraph breaks kept.
 */
export function comparable(text: string): string {
	return text
		.replace(/\r\n?/g, "\n")
		.split(/\n[ \t]*\n/)
		.map((para) => para.replace(/\s+/g, " ").trim())
		.filter((para) => para !== "")
		.join("\n\n");
}

export function sameText(a: string, b: string): boolean {
	return comparable(a) === comparable(b);
}

/** People lists (decision-makers, consulted, informed) compare as sets. */
export function samePeople(a: string[], b: string[]): boolean {
	const set = (xs: string[]) => [...new Set(xs.map(comparable).filter((x) => x !== ""))].sort().join("\u0000");
	return set(a) === set(b);
}

const OPTION_SEPARATORS = [" — ", " – ", " - ", ": ", ", ", " ("];

/**
 * Index of the option that `name` refers to, or -1. Used to match `### Heading`s in Pros and
 * Cons and the `Chosen option:` name to Considered Options items, which are often longer
 * (`Silent tagging — camera captures, …` vs `### Silent tagging`).
 * Tries, in order: exact, item starts with name + separator, then both case-insensitively.
 */
export function matchOption(name: string, titles: string[]): number {
	// Compare what a reader sees: `[MADR](https://…)` is the option "MADR".
	const visible = (s: string) => comparable(s).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
	if (visible(name) === "") {
		return -1;
	}
	const rules = [
		(title: string, n: string) => title === n,
		(title: string, n: string) => OPTION_SEPARATORS.some((sep) => title.startsWith(n + sep)),
	];
	for (const fold of [(s: string) => s, (s: string) => s.toLowerCase()]) {
		const n = fold(visible(name));
		const candidates = titles.map((t) => fold(visible(t)));
		for (const rule of rules) {
			const i = candidates.findIndex((title) => rule(title, n));
			if (i !== -1) {
				return i;
			}
		}
	}
	return -1;
}

/** People written as one comma-separated string (the editor's field, a MADR 2 `* Deciders:` bullet) as a list. */
export function splitPeople(people: string): string[] {
	return people
		.split(",")
		.map((p) => p.trim())
		.filter(Boolean);
}
