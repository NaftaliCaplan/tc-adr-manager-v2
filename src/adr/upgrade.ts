/**
 * "Upgrade to MADR 4.0": rewrites one MADR 2/3 or Nygard ADR in MADR 4.0, editing the file in
 * place (ADR-0009). Text the upgrade has no reason to touch keeps its exact form: wording,
 * wrapping, comments, unknown sections, Pros and Cons.
 *
 * - Metadata moves into frontmatter: MADR 2's `* Status:` bullets, Nygard's Status section and
 *   `Date:` line, MADR 3's `deciders` key (renamed `decision-makers`). Other bullets stay put.
 * - MADR 2's Positive/Neutral/Negative Consequences become one `### Consequences` list of
 *   `Good, because …` bullets.
 * - Nygard's headings get their MADR names, the number leaves the title, and Consequences moves
 *   under Decision Outcome. No Considered Options or `Chosen option:` line is invented.
 * - MADR 2's `Technical Story:` line and Nygard's other Status lines (`Supersedes …`) move to
 *   More Information.
 *
 * The result is read back: it must read as MADR 4.0 with every field as before (apart from the
 * changes above), or the upgrade is refused with the reason, and nothing is written.
 *
 * Works in three passes, each on the text the previous one produced: the body's structure,
 * then More Information, then the frontmatter.
 */
import { differingFields, FIELD_LABELS } from "./compare";
import { applyEdits, insert, pos, replace, TextEdit } from "./edits";
import { FrontmatterChanges, frontmatterEdits, FrontmatterValue } from "./frontmatter";
import type { AdrFields, AdrFormat, Arg, ParsedAdr, Role, Slot } from "./model";
import { readAdr } from "./read";
import type { Block, Section } from "./scan";

export type UpgradeResult =
	| { kind: "already" }
	| { kind: "refused"; reason: string }
	| { kind: "upgraded"; from: AdrFormat; text: string };

class UpgradeRefused extends Error {}

const refuse = (reason: string): never => {
	throw new UpgradeRefused(reason);
};

export function upgradeToMadr4(source: string): UpgradeResult {
	const before = readAdr(source);
	if (before.format === "madr4") {
		return { kind: "already" };
	}
	try {
		return { kind: "upgraded", from: before.format, text: new Upgrade(source, before).run() };
	} catch (e) {
		if (e instanceof UpgradeRefused) {
			return { kind: "refused", reason: e.message };
		}
		throw e;
	}
}

const SPLIT_KIND: Partial<Record<Role, Exclude<Arg["kind"], "plain">>> = {
	positiveConsequences: "good",
	neutralConsequences: "neutral",
	negativeConsequences: "bad",
};
const PREFIX = { good: "Good", neutral: "Neutral", bad: "Bad" };
/** Frontmatter keys the body's metadata moves to; a file that already has one is refused. */
const METADATA_KEYS = ["status", "date", "decision-makers", "deciders", "consulted", "informed"];
const STATUS_WORDS = ["proposed", "accepted", "rejected", "deprecated", "superseded"];
const SUPERSEDED_BY = /^superseded by\b/i;

const isBlank = (text: string) => /^[ \t]*$/.test(text);
const isContent = (b: Block) => b.kind !== "blank" && b.kind !== "comment";

/**
 * A MADR 2 consequence after `Good, because`: an ordinary capitalised first word is lowercased
 * ("Editors highlight" → "editors highlight"); acronyms and mixed case ("JSON", "iOS") and "I" stay.
 */
export function afterBecause(text: string): string {
	return /^(A|[A-Z][a-z]+)(?=[\s,.;:!?)]|$)/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

/** MADR 4 status for a Nygard status: a known word in lower case, `superseded` for "Superseded by …". */
export function madrStatus(status: string): string {
	const word = status.trim().replace(/\.$/, "");
	if (STATUS_WORDS.includes(word.toLowerCase())) {
		return word.toLowerCase();
	}
	return SUPERSEDED_BY.test(word) ? "superseded" : status.trim();
}

class Upgrade {
	private readonly expected: AdrFields;
	private readonly frontmatter: FrontmatterChanges = {};
	/** Paragraphs that move to More Information, in order. */
	private readonly moreInformation: string[] = [];

	constructor(private readonly source: string, private readonly before: ParsedAdr) {
		this.expected = JSON.parse(JSON.stringify(before.fields));
	}

	run(): string {
		const fm = this.before.frontmatter;
		if (!fm.editable) {
			refuse(`the YAML frontmatter can't be edited safely (${fm.problems.join("; ")}); fix it first`);
		}
		const body = new LineEdits(this.before);
		this.metadata(body);
		this.technicalStory(body);
		if (this.before.traits.consequences === "split") {
			this.mergeConsequences(body);
		}
		if (this.before.format === "nygard") {
			this.nygardSections(body);
		}
		let text = applyEdits(this.source, body.edits());
		text = this.addMoreInformation(text);
		const parsed = readAdr(text);
		text = applyEdits(text, frontmatterEdits(parsed.doc, parsed.frontmatter, this.frontmatter));
		this.verify(text);
		return text;
	}

	// ---- metadata --------------------------------------------------------------------------

	private metadata(body: LineEdits) {
		const { traits, frontmatter, fields, slots } = this.before;
		if (traits.metadata !== "frontmatter") {
			const clash = METADATA_KEYS.filter((k) => k in frontmatter.data);
			if (clash.length > 0) {
				refuse(`the frontmatter already has ${clash.join(", ")}, and the body has metadata too; keep one and remove the other first`);
			}
			const list = (values: string[]): FrontmatterValue | null => (values.length > 0 ? values : null);
			const text = (value: string) => (value.trim() ? value.trim() : null);
			Object.assign(this.frontmatter, {
				status: text(this.before.format === "nygard" ? madrStatus(fields.status) : fields.status),
				date: text(fields.date),
				"decision-makers": list(fields.decisionMakers),
				consulted: list(fields.consulted),
				informed: list(fields.informed),
			});
			this.expected.status = this.before.format === "nygard" ? madrStatus(fields.status) : fields.status;
			if (traits.metadata === "bullets") {
				// The bullets that hold a field go; other bullets (`* Tags: …`) stay under the title.
				for (const field of ["status", "decisionMakers", "date", "consulted", "informed"]) {
					const slot = slots[`meta.${field}`];
					if (slot?.kind === "span") {
						body.remove(slot.start.line, slot.end.line + 1);
					}
				}
			} else if (slots["meta.date"]?.kind === "span") {
				body.remove((slots["meta.date"] as Extract<Slot, { kind: "span" }>).start.line, (slots["meta.date"] as Extract<Slot, { kind: "span" }>).start.line + 1);
			}
		} else if (traits.decidersKey === "deciders") {
			// MADR 3 → 4: the key is renamed; its value (a list, or one plain line) is kept as it is.
			const value = frontmatter.data.deciders;
			this.frontmatter.deciders = null;
			this.frontmatter["decision-makers"] =
				typeof value === "string" ? value : fields.decisionMakers.length > 0 ? fields.decisionMakers : null;
		}
	}

	private technicalStory(body: LineEdits) {
		const slot = this.before.slots.technicalStory;
		if (slot?.kind === "span") {
			this.moreInformation.push(body.text(slot.start.line, slot.end.line + 1));
			body.remove(slot.start.line, slot.end.line + 1);
		}
	}

	// ---- MADR 2 consequences ---------------------------------------------------------------

	/**
	 * Positive/Neutral/Negative sections → one `### Consequences` list in their place, in file
	 * order. Their HTML comments go above the list, in order: between items they'd split the list.
	 */
	private mergeConsequences(body: LineEdits) {
		const split = this.before.sections.filter((s) => s.role && SPLIT_KIND[s.role]);
		const items: string[] = [];
		const comments: string[] = [];
		let marker: string | undefined;
		for (const info of split) {
			const section = body.section(info.heading);
			section.blocks.filter((b) => b.kind === "comment").forEach((b) => comments.push(body.text(b.start, b.end)));
			const content = section.blocks.filter(isContent);
			if (section.children.length > 0 || content.some((b) => b.kind !== "list") || content.length > 1) {
				refuse(`"${section.title}" holds more than one bulleted list; merge it into Consequences by hand`);
			}
			const list = content[0] as Extract<Block, { kind: "list" }> | undefined;
			for (const item of list?.items ?? []) {
				if (/\d/.test(item.marker)) {
					refuse(`"${section.title}" is a numbered list; make it a bulleted list first`);
				}
				marker = marker ?? item.marker;
				const lines = body.lines(item.start, item.end);
				const first = lines[0];
				const rest = first.slice(item.contentStart);
				lines[0] = first.slice(0, item.indent) + marker + first.slice(item.indent + item.marker.length, item.contentStart) + `${PREFIX[SPLIT_KIND[info.role!]!]}, because ${afterBecause(rest)}`;
				items.push(lines.join("\n"));
			}
		}
		this.expected.decisionOutcome.consequences = this.before.fields.decisionOutcome.consequences.map((a) => ({
			...a,
			text: afterBecause(a.text),
		}));
		const [first, ...others] = split.map((s) => body.section(s.heading));
		others.forEach((s) => body.remove(s.start, s.end));
		const parts = [...comments, ...(items.length > 0 ? [items.join("\n")] : [])];
		const block = parts.length > 0 ? `### Consequences\n\n${parts.join("\n\n")}\n` : "";
		body.replace(first.start, first.end, block);
	}

	// ---- Nygard ------------------------------------------------------------------------------

	private nygardSections(body: LineEdits) {
		const role = (r: Role) => this.before.sections.find((s) => s.role === r && s.level === 2);
		const title = this.before.slots.title;
		if (title?.kind === "span") {
			const h1 = this.before.doc.lines[title.start.line].text;
			const number = /^#[ \t]+(\d+\.[ \t]+)/.exec(h1);
			if (number) {
				body.replaceText(title.start.line, number[0].length - number[1].length, number[0].length, "");
			}
		}
		const status = role("status");
		if (status) {
			const section = body.section(status.heading);
			if (section.children.length > 0) {
				refuse(`the Status section has subsections; move them first`);
			}
			// The reader's status is the section's first paragraph (formats/body.ts). Everything else in the
			// section, comments included, moves to More Information in order, and so does a "Superseded by" link.
			const statusBlock = section.blocks.find((b) => b.kind === "paragraph");
			for (const b of section.blocks.filter((b) => b.kind !== "blank")) {
				const text = body.text(b.start, b.end);
				if (b !== statusBlock || SUPERSEDED_BY.test(text)) {
					this.moreInformation.push(text);
				}
			}
			body.remove(section.start, section.end);
		}
		const context = role("context");
		if (context) {
			body.replaceHeading(context.heading, "## Context and Problem Statement");
		}
		const decision = role("outcome");
		if (decision) {
			body.replaceHeading(decision.heading, "## Decision Outcome");
		}
		const consequences = role("consequences");
		if (consequences) {
			const section = body.section(consequences.heading);
			if (section.children.length > 0) {
				refuse(`the Consequences section has subsections; move them first`);
			}
			const top = this.before.sections.filter((s) => s.level === 2);
			const previous = top[top.indexOf(consequences) - 1];
			if (decision && previous === decision) {
				// Right after Decision: one level down puts it under Decision Outcome.
				body.replaceHeading(section.heading, "### Consequences");
			} else if (decision) {
				const content = body.lines(section.heading + 1, section.end);
				while (content.length > 0 && isBlank(content[content.length - 1])) {
					content.pop();
				}
				body.remove(section.start, section.end);
				body.insertAfter(body.section(decision.heading).end, ["### Consequences", ...content].join("\n"));
			} else {
				// Not reached today: a file is read as Nygard only with a Decision section (formats/detect.ts).
				refuse("the ADR has Consequences but no Decision section to put them under");
			}
		}
	}

	// ---- More Information --------------------------------------------------------------------

	/** Appends the moved paragraphs to More Information, adding the section (before Known Tech Debt / Links) if needed. */
	private addMoreInformation(text: string): string {
		if (this.moreInformation.length === 0) {
			return text;
		}
		const parsed = readAdr(text);
		const added = this.moreInformation.join("\n\n");
		// What the section will read as, by the reader's own prose rules (a lone comment reads as nothing).
		const combined = [this.before.fields.moreInformation, added].filter((t) => t.trim()).join("\n\n");
		this.expected.moreInformation = readAdr(`# T\n\n## More Information\n\n${combined}\n`).fields.moreInformation;
		const edits = new LineEdits(parsed);
		const existing = parsed.sections.find((s) => s.role === "moreInformation");
		if (existing) {
			const prose = parsed.slots.moreInformation;
			edits.insertAfter(prose?.kind === "span" ? prose.end.line + 1 : existing.heading + 1, added);
		} else {
			const next = parsed.sections.find((s) => s.level === 2 && (s.role === "knownTechDebt" || s.role === "links"));
			const block = `## More Information\n\n${added}`;
			if (next) {
				edits.insertAfter(next.heading, block);
			} else {
				edits.insertAfter(parsed.doc.lines.length, block);
			}
		}
		return applyEdits(text, edits.edits());
	}

	// ---- verification ------------------------------------------------------------------------

	private verify(text: string) {
		const after = readAdr(text);
		if (after.format !== "madr4") {
			refuse(`the result would still read as ${after.format}, which is a bug in the upgrade; nothing was changed`);
		}
		const changed = differingFields(this.expected, after.fields);
		if (changed.length > 0) {
			refuse(`the result would change ${changed.map((f) => FIELD_LABELS[f] ?? f).join(", ")}; nothing was changed`);
		}
	}
}

/**
 * Line-level edits against one parsed text: removing line ranges (without leaving double or
 * trailing blank lines), replacing ranges or headings, and inserting blocks with one blank line
 * around them. Lines that are replaced are never swallowed by a nearby removal's blank-line cleanup.
 */
class LineEdits {
	private readonly removed = new Set<number>();
	private readonly kept = new Set<number>();
	private readonly out: TextEdit[] = [];
	/** Replacements; whether a blank line follows each is settled in edits(), once all removals are known. */
	private readonly replacements: { start: number; end: number; text: string }[] = [];

	constructor(private readonly parsed: ParsedAdr) {}

	private get all() {
		return this.parsed.doc.lines;
	}

	lines(start: number, end: number): string[] {
		return this.all.slice(start, end).map((l) => l.text);
	}

	text(start: number, end: number): string {
		return this.lines(start, end).join("\n").trim();
	}

	section(heading: number): Section {
		const find = (sections: Section[]): Section | undefined => {
			for (const s of sections) {
				const found = s.heading === heading ? s : find(s.children);
				if (found) {
					return found;
				}
			}
			return undefined;
		};
		return find(this.parsed.doc.sections)!;
	}

	remove(start: number, end: number) {
		for (let l = start; l < end; l++) {
			this.removed.add(l);
		}
	}

	/** Lines [start, end) become `text` (which ends with "\n" unless empty); one blank line is kept before what follows. */
	replace(start: number, end: number, text: string) {
		for (let l = start; l < end; l++) {
			this.kept.add(l);
		}
		this.replacements.push({ start, end, text });
	}

	replaceHeading(line: number, heading: string) {
		this.kept.add(line);
		this.out.push(replace(pos(line), pos(line, this.all[line].text.length), heading));
	}

	replaceText(line: number, from: number, to: number, text: string) {
		this.kept.add(line);
		this.out.push(replace(pos(line, from), pos(line, to), text));
	}

	/** Inserts `block` before line `line`, with one blank line on each side. */
	insertAfter(line: number, block: string) {
		const n = this.all.length;
		let prev = line - 1;
		while (prev >= 0 && this.removed.has(prev)) {
			prev--;
		}
		const before = prev >= 0 && !isBlank(this.all[prev].text) ? "\n" : "";
		if (line >= n) {
			const last = this.all[n - 1];
			this.out.push(insert(pos(n), (last && last.eol === "" ? "\n" : "") + before + block + "\n"));
			return;
		}
		const after = !isBlank(this.all[line].text) ? "\n" : "";
		this.out.push(insert(pos(line), before + block + "\n" + after));
	}

	edits(): TextEdit[] {
		const n = this.all.length;
		const blank = (i: number) => i >= 0 && i < n && !this.kept.has(i) && isBlank(this.all[i].text);
		// Blank lines between two removed ranges go with them, so no blank line is claimed by both.
		const removed = new Set(this.removed);
		for (let l = 0; l < n; l++) {
			if (removed.has(l)) {
				let next = l + 1;
				while (blank(next) && !removed.has(next)) {
					next++;
				}
				if (next > l + 1 && removed.has(next)) {
					for (let b = l + 1; b < next; b++) {
						removed.add(b);
					}
				}
			}
		}
		const runs: [number, number][] = [];
		for (let l = 0; l < n; l++) {
			if (removed.has(l)) {
				const start = l;
				while (l < n && removed.has(l)) {
					l++;
				}
				runs.push([start, l]);
			}
		}
		const edits = [...this.out];
		const noFinalNewline = n > 0 && this.all[n - 1].eol === "";
		for (const { start, end, text } of this.replacements) {
			let next = end;
			while (next < n && removed.has(next)) {
				next++;
			}
			// One blank line before a following line; at the end of a file without a final newline, none either.
			const body = next < n ? (text && !isBlank(this.all[next].text) ? text + "\n" : text) : noFinalNewline ? text.replace(/\n$/, "") : text;
			edits.push(replace(pos(start), pos(end), body));
		}
		for (let [s, e] of runs) {
			if (e >= n) {
				while (s > 0 && blank(s - 1) && !removed.has(s - 1)) {
					s--;
				}
				// Without a final newline the line before ends the file, so its newline goes too, unless it
				// belongs to a replacement (which then already ends without one).
				edits.push(
					s > 0 && noFinalNewline && !this.kept.has(s - 1)
						? replace(pos(s - 1, this.all[s - 1].text.length), pos(n), "")
						: replace(pos(s), pos(n), "")
				);
				continue;
			}
			if (blank(e) && (s === 0 || blank(s - 1) || this.kept.has(s - 1) || removed.has(s - 1))) {
				e++;
			}
			edits.push(replace(pos(s), pos(e), ""));
		}
		return edits;
	}
}
