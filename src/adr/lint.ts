/**
 * The ADR linter: what the editor marks in an ADR file, worked out from the same reading the
 * ADR Manager uses (`readAdr`), so it agrees with what the editor shows and with the authoring
 * guide (templates/adr-authoring-guide.md). Each ADR is checked against its own format: a
 * Nygard ADR is expected to have Nygard's sections, not MADR's.
 * Pure and dependency-free: src/diagnostics turns findings into VS Code diagnostics.
 */
import { VALID_CATEGORIES, VALID_SIGNALS, VALID_STATUSES } from "../plugins/tc-types";
import type { Position } from "./edits";
import type { Arg, ParsedAdr, Role } from "./model";
import { readAdr } from "./read";
import type { Section } from "./scan";

export type LintSeverity = "error" | "warning" | "information";

export interface LintFinding {
	code: string;
	severity: LintSeverity;
	message: string;
	start: Position;
	end: Position;
}

/** A section the format expects: its role, and its heading as the format writes it. */
type Expected = [Role, string, string];

const MADR_REQUIRED: Expected[] = [
	["context", "## Context and Problem Statement", "contextAndProblemStatement"],
	["options", "## Considered Options", "consideredOptions"],
	["outcome", "## Decision Outcome", "decisionOutcome"],
];
const NYGARD_REQUIRED: Expected[] = [
	["status", "## Status", "status"],
	["context", "## Context", "context"],
	["outcome", "## Decision", "decision"],
	["consequences", "## Consequences", "consequences"],
];
/** Optional sections that are marked only when present and empty. */
const OPTIONAL: Expected[] = [
	["consequences", "### Consequences", "consequences"],
	["confirmation", "### Confirmation", "confirmation"],
	["moreInformation", "## More Information", "moreInformation"],
];

/** The Technical Credit keys the authoring guide expects, with what each one says. */
const TC_REQUIRED: [string, string][] = [
	["tc-benefit", "what this decision makes cheaper or safer later"],
	["tc-category", "the kind of benefit, such as modularity"],
	["tc-conditions", "when the benefit holds, and what would break it"],
	["tc-confidence", "how sure you are, from 1 (guess) to 5 (proven)"],
];

const PREFIXES = "'Good, because', 'Neutral, because' or 'Bad, because'";

/** Everything the linter marks in `text`, in no particular order. */
export function lintAdr(text: string): LintFinding[] {
	const parsed = readAdr(text);
	const lines = parsed.doc.lines.map((l) => l.text);
	const findings: LintFinding[] = [];
	const lineEnd = (line: number) => ({ line, character: Math.max(lines[line]?.length ?? 0, 1) });
	const onLine = (line: number) => ({ start: { line, character: 0 }, end: lineEnd(line) });
	const add = (code: string, severity: LintSeverity, message: string, range: { start: Position; end: Position }) =>
		findings.push({ code, severity, message, ...range });

	// What the reader couldn't use: ignored sections, lists it can't edit, an unknown chosen option,
	// frontmatter it can't edit, …; each kind has its own code, for quick fixes to go by.
	for (const warning of parsed.warnings) {
		add(warning.code, "warning", `${warning.message}.`, onLine(warning.line ?? 0));
	}

	// Sections: present (as the ADR's own format names them) and not empty.
	const nygard = parsed.format === "nygard";
	const sectionOf = (role: Role) => parsed.sections.find((s) => s.role === role);
	for (const [role, heading, code] of nygard ? NYGARD_REQUIRED : MADR_REQUIRED) {
		const info = sectionOf(role);
		if (!info) {
			add(`madr-no-${kebab(code)}-subheader`, "warning", `ADR does not have a '${heading}' section.`, onLine(0));
		} else {
			checkEmpty(info.heading, heading.replace(/^#+ /, ""), code);
		}
	}
	for (const [role, heading, code] of OPTIONAL) {
		const info = sectionOf(role);
		if (info && !(nygard && role === "consequences")) {
			checkEmpty(info.heading, heading.replace(/^#+ /, ""), code);
		}
	}

	function checkEmpty(headingLine: number, name: string, code: string) {
		const section = scannedSection(parsed, headingLine);
		if (section && !section.blocks.some((b) => b.kind !== "blank" && b.kind !== "comment")) {
			const last = Math.min(Math.max(section.end - 1, headingLine + 1), lines.length - 1);
			add(`madr-no-${kebab(code)}-value`, "warning", `The section '${name}' is empty.`, {
				start: { line: Math.min(headingLine + 1, lines.length - 1), character: 0 },
				end: lineEnd(last),
			});
		}
	}

	// Consequences and Pros and Cons bullets: Good / Neutral / Bad, a qualifier allowed (the guide).
	// MADR 2's Positive/Negative sections and Nygard's Consequences carry no prefix by design, and
	// aren't checked.
	const bullets = (slotName: string, args: Arg[], code: string, what: string) => {
		const slot = parsed.slots[slotName];
		if (nygard || slot?.kind !== "list") {
			return;
		}
		slot.items.forEach((item, i) => {
			if (args[i]?.kind === "plain") {
				add(code, "warning", `${what} should start with ${PREFIXES}; without it, it isn't counted as good, neutral or bad.`, {
					start: { line: item.start, character: 0 },
					end: lineEnd(item.end - 1),
				});
			}
		});
	};
	bullets("outcome.consequences", parsed.fields.decisionOutcome.consequences, "madr-consequence-bullet-malformed", "A consequence");
	parsed.fields.consideredOptions.forEach((option, i) =>
		bullets(`options.${i}.args`, option.args, "madr-option-argument-bullet-malformed", "A pro or con")
	);

	// Technical Credit, checked only in an ADR that has any tc-* key: the guide's required keys,
	// and values the guide doesn't list (allowed, but flagged so a built-in one is used when it fits).
	const tc = parsed.fields.tc;
	if (tc) {
		const { data, entries } = parsed.frontmatter;
		const entry = (key: string) => entries.find((e) => e.key === key);
		/** The key's value; the key's line when it has none; the frontmatter's first line when it's absent. */
		const valueRange = (key: string) => {
			const e = entry(key);
			return !e ? onLine(parsed.doc.frontmatter?.start ?? 0) : e.style === "empty" ? onLine(e.keyLine) : { start: e.valueStart, end: e.valueEnd };
		};
		const blank = (key: string) => data[key] === undefined || data[key] === null || String(data[key]).trim() === "";
		for (const [key, what] of TC_REQUIRED) {
			if (blank(key)) {
				add("tc-missing-required", "warning", `Technical Credit needs ${key}: ${what}.`, valueRange(key));
			}
		}
		const unknown = (key: string, value: string, known: readonly string[], range = valueRange(key)) =>
			add("tc-unknown-value", "information", `'${value}' isn't a built-in ${key} value (${known.join(", ")}).`, range);
		if (tc.category && !VALID_CATEGORIES.includes(tc.category as (typeof VALID_CATEGORIES)[number])) {
			unknown("tc-category", tc.category, VALID_CATEGORIES);
		}
		tc.signals.forEach((signal, i) => {
			if (!VALID_SIGNALS.includes(signal as (typeof VALID_SIGNALS)[number])) {
				unknown("tc-signals", signal, VALID_SIGNALS, entry("tc-signals")?.items[i] ?? valueRange("tc-signals"));
			}
		});
		if (tc.status && !VALID_STATUSES.includes(tc.status as (typeof VALID_STATUSES)[number])) {
			unknown("tc-status", tc.status, VALID_STATUSES);
		}
		const confidence = tc.confidence;
		if (!blank("tc-confidence") && !(confidence !== null && Number.isInteger(confidence) && confidence >= 1 && confidence <= 5)) {
			add("tc-confidence-out-of-range", "warning", `tc-confidence should be a whole number from 1 (guess) to 5 (proven).`, valueRange("tc-confidence"));
		}
	}

	return findings;
}

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** The scanned section whose heading is on `line`. */
function scannedSection(parsed: ParsedAdr, line: number): Section | undefined {
	const visit = (sections: Section[]): Section | undefined => {
		for (const s of sections) {
			if (s.heading === line) {
				return s;
			}
			const inner = visit(s.children);
			if (inner) {
				return inner;
			}
		}
		return undefined;
	};
	return visit(parsed.doc.sections);
}
