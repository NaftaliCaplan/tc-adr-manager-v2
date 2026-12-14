/**
 * Edit-in-place writer: turns field changes into the smallest text edits.
 *
 * - Only fields that differ from the `baseline` (what the editor was given when the ADR was
 *   opened) are written, so saving without changes produces no edits at all.
 * - A field changed in the editor that has ALSO changed in the file since it was opened is a
 *   conflict: it is skipped and reported, never overwritten.
 * - Each field is written at its slot: text spans are replaced, lists keep every unchanged
 *   item's original lines (wrapping included), YAML keys go through `frontmatterEdits`.
 * - Missing sections are inserted in MADR order; a section whose last content is removed is
 *   removed with its heading. Renaming, adding or removing an option keeps its Pros and Cons
 *   heading and the `Chosen option:` line in step (user decisions, 2026-12-13).
 * - The result is read back and compared with what was intended; any difference throws
 *   `WriteVerificationError` instead of returning text that would lose data.
 */
import { differingFields, sameArgs, sameList } from "./compare";
import { applyEdits, insert, pos, Position, replace, TextEdit } from "./edits";
import { FrontmatterChanges, frontmatterEdits, FrontmatterReadOnlyError, FrontmatterValue } from "./frontmatter";
import type { AdrFields, Arg, OptionFields, ParsedAdr, Role, Slot, TcFields } from "./model";
import { comparable, itemText, matchOption, sameText } from "./normalise";
import { readAdr } from "./read";
import type { Block, Section } from "./scan";
import { QUOTES } from "./formats/madr4";

/** An option from the editor; `from` is its index in the baseline when the editor knows it. */
export interface IncomingOption extends OptionFields {
	from?: number;
}
export interface IncomingFields extends Omit<AdrFields, "consideredOptions"> {
	consideredOptions: IncomingOption[];
}

export interface WriteResult {
	text: string;
	edits: TextEdit[];
	/** Fields that were written. */
	written: string[];
	/** Fields changed both in the editor and in the file since it was opened: not written. */
	conflicts: string[];
	/** Fields that can't be written to this file yet, with the reason: not written. */
	unsupported: { field: string; reason: string }[];
}

export class WriteVerificationError extends Error {
	constructor(public readonly fields: string[]) {
		super(`Saving would not have produced the intended ${fields.join(", ")}; nothing was written.`);
		this.name = "WriteVerificationError";
	}
}

const SECTION_ORDER: Role[] = [
	"context",
	"drivers",
	"options",
	"outcome",
	"prosCons",
	"moreInformation",
	"knownTechDebt",
	"links",
];
const HEADING: Partial<Record<Role, string>> = {
	context: "Context and Problem Statement",
	drivers: "Decision Drivers",
	options: "Considered Options",
	outcome: "Decision Outcome",
	prosCons: "Pros and Cons of the Options",
	moreInformation: "More Information",
	knownTechDebt: "Known Tech Debt",
	links: "Links",
	consequences: "Consequences",
	confirmation: "Confirmation",
};
const LIST_START = /^([*+-]|\d{1,9}[.)])[ \t]/;
const isBlank = (text: string) => /^[ \t]*$/.test(text);
const isContent = (b: Block) => b.kind !== "blank" && b.kind !== "comment";
/** Editor text as file text: LF line endings, no surrounding blank space. */
const clean = (text: string) => text.replace(/\r\n?/g, "\n").trim();
const oneLine = (text: string) => clean(text).replace(/\s*\n\s*/g, " ");
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export function renderArg(arg: Arg): string {
	if (arg.kind === "plain") {
		return arg.text;
	}
	const kind = arg.kind[0].toUpperCase() + arg.kind.slice(1);
	return `${kind}${arg.qualifier ? "/" + arg.qualifier : ""}, because ${arg.text}`;
}

function renderList(items: string[], marker = "*", indent = ""): string {
	return items.map((item, k) => renderItem(item, /\d/.test(marker) ? `${k + 1}${marker.slice(-1)}` : marker, indent)).join("\n");
}

function renderItem(text: string, marker: string, indent: string): string {
	const [first, ...rest] = clean(text).split("\n");
	const pad = indent + " ".repeat(marker.length + 1);
	return [indent + marker + " " + first, ...rest.map((l) => (l ? pad + l : ""))].join("\n");
}

/** Quotes for a chosen option's name: straight double quotes unless the name contains one. */
const quotesFor = (name: string) => QUOTES.find(([, close]) => !name.includes(close)) ?? QUOTES[0];

/** Name used in a `### heading` or `Chosen option:` for an option: the part before ` — `. */
const optionName = (title: string) => oneLine(title).split(" — ")[0];

/** When an option is renamed, a reference to it keeps its form: full title, or just the name. */
const renamedReference = (reference: string, oldTitle: string, newTitle: string) =>
	sameText(reference, oldTitle) ? oneLine(newTitle) : optionName(newTitle);

export function writeAdr(source: string, baseline: AdrFields, incoming: IncomingFields): WriteResult {
	return new AdrWriter(source, baseline, incoming).run();
}

/** A new ADR in MADR 4.0, written by the same code that edits existing ones. */
export function createAdr(fields: IncomingFields): string {
	const source = `# ${oneLine(fields.title)}\n`;
	return writeAdr(source, readAdr(source).fields, fields).text;
}

class AdrWriter {
	private readonly cur: ParsedAdr;
	private readonly lines: ParsedAdr["doc"]["lines"];
	private readonly edits: TextEdit[] = [];
	private readonly inserts = new Map<number, { order: number; text: string }[]>();
	private readonly newSections = new Map<Role, { order: number; text: string }[]>();
	private readonly written: string[] = [];
	private readonly conflicts: string[] = [];
	private readonly unsupported: { field: string; reason: string }[] = [];
	/** What the file should read as afterwards. */
	private readonly expected: AdrFields;
	/** Baseline option index -> new title, for options renamed in this save. */
	private readonly renamed = new Map<number, string>();

	constructor(
		private readonly source: string,
		private readonly baseline: AdrFields,
		private readonly incoming: IncomingFields
	) {
		this.cur = readAdr(source);
		this.lines = this.cur.doc.lines;
		this.expected = clone(this.cur.fields);
	}

	run(): WriteResult {
		if (this.cur.format === "nygard") {
			for (const field of differingFields(this.baseline, this.incoming as AdrFields)) {
				this.unsupported.push({ field, reason: "Nygard-format ADRs are read-only; upgrade the ADR to MADR 4.0 to edit it" });
			}
			return this.result(this.source, []);
		}
		this.writeFrontmatter();
		this.writeTitle();
		if (this.decide("contextAndProblemStatement")) {
			this.writeProse("context", this.incoming.contextAndProblemStatement, "context");
		}
		if (this.decide("decisionDrivers")) {
			this.writeList("drivers", this.incoming.decisionDrivers, "drivers");
		}
		this.writeOptions();
		this.writeOutcome();
		if (this.decide("moreInformation")) {
			this.writeProse("moreInformation", this.incoming.moreInformation, "moreInformation");
		}
		if (this.decide("knownTechDebt")) {
			this.writeList("knownTechDebt", this.incoming.knownTechDebt, "knownTechDebt");
		}
		if (this.decide("links")) {
			this.writeList("links", this.incoming.links, "links");
		}

		const edits = [...this.edits, ...this.flushInserts()];
		const text = edits.length > 0 ? applyEdits(this.source, edits) : this.source;
		this.verify(text);
		return this.result(text, edits);
	}

	private result(text: string, edits: TextEdit[]): WriteResult {
		return { text, edits, written: this.written, conflicts: this.conflicts, unsupported: this.unsupported };
	}

	// ---- deciding what to write --------------------------------------------------------

	/**
	 * True when field `name` should be written: the editor changed it, and the file still has
	 * the value the editor started from. Records conflicts and the expected result.
	 */
	private decide(name: string, incoming: IncomingFields = this.incoming): boolean {
		if (!differingFields(this.baseline, incoming as AdrFields).includes(name)) {
			return false;
		}
		if (differingFields(this.baseline, this.cur.fields).includes(name)) {
			this.conflicts.push(name);
			return false;
		}
		this.written.push(name);
		setField(this.expected, name, incoming as AdrFields);
		return true;
	}

	private unsupport(name: string, reason: string) {
		this.written.splice(this.written.indexOf(name), 1);
		setField(this.expected, name, this.cur.fields);
		this.unsupported.push({ field: name, reason });
	}

	private verify(text: string) {
		if (text === this.source) {
			return;
		}
		const after = readAdr(text).fields;
		const expected = this.expected;
		if (this.written.includes("consideredOptionsText")) {
			expected.consideredOptions = after.consideredOptions.map((o, i) => ({
				...o,
				description: expected.consideredOptions[i]?.description ?? o.description,
				args: expected.consideredOptions[i]?.args ?? o.args,
			}));
		}
		const mismatched = differingFields(expected, after);
		if (mismatched.length > 0) {
			throw new WriteVerificationError(mismatched);
		}
	}

	// ---- frontmatter -------------------------------------------------------------------

	private writeFrontmatter() {
		const data = this.cur.frontmatter.data;
		const changes: FrontmatterChanges = {};
		const names: string[] = [];
		const text = (v: string) => (clean(v) === "" ? null : clean(v));
		const list = (key: string, values: string[]): FrontmatterValue | null => {
			const items = values.map(oneLine).filter((x) => x !== "");
			if (items.length === 0) {
				return null;
			}
			// A single value written as plain text (`decision-makers: Sam (…)`) stays plain text.
			return items.length === 1 && typeof data[key] === "string" ? items[0] : items;
		};
		const metadata: [string, string, () => FrontmatterValue | null][] = [
			["status", "status", () => text(this.incoming.status)],
			["date", "date", () => text(this.incoming.date)],
			["decisionMakers", "decision-makers", () => list("decision-makers", this.incoming.decisionMakers)],
			["consulted", "consulted", () => list("consulted", this.incoming.consulted)],
			["informed", "informed", () => list("informed", this.incoming.informed)],
		];
		for (const [name, key, value] of metadata) {
			if (!this.decide(name)) {
				continue;
			}
			if (this.cur.format === "madr2") {
				this.unsupport(name, "MADR 2 ADRs keep metadata in `* Status:` bullets, which can be edited from Phase 3");
				continue;
			}
			changes[key] = value();
			names.push(name);
		}
		if (this.decide("tc")) {
			names.push("tc");
			const tc = this.incoming.tc;
			if (tc === null) {
				Object.keys(data)
					.filter((k) => k.startsWith("tc-"))
					.forEach((k) => (changes[k] = null));
			} else {
				// Only the keys that changed, so untouched keys keep their exact text.
				const before = this.baseline.tc;
				const keys: [string, (t: TcFields) => string | string[] | number | null][] = [
					["tc-benefit", (t) => t.benefit],
					["tc-category", (t) => t.category],
					["tc-conditions", (t) => t.conditions],
					["tc-signals", (t) => t.signals],
					["tc-signals-note", (t) => t.signalsNote],
					["tc-confidence", (t) => t.confidence],
					["tc-status", (t) => t.status],
					["tc-related", (t) => t.related],
				];
				for (const [key, get] of keys) {
					const value = get(tc);
					if (before !== null && JSON.stringify(value) === JSON.stringify(get(before))) {
						continue;
					}
					changes[key] = Array.isArray(value) ? list(key, value) : typeof value === "string" ? text(value) : value;
				}
				if (this.cur.fields.tc === null && !("tc-schema-version" in data)) {
					changes["tc-schema-version"] = 1;
				}
			}
		}
		try {
			this.edits.push(...frontmatterEdits(this.cur.doc, this.cur.frontmatter, changes));
		} catch (e) {
			if (!(e instanceof FrontmatterReadOnlyError)) {
				throw e;
			}
			const reason = e.message;
			names.forEach((name) => this.unsupport(name, reason));
		}
	}

	// ---- title, prose and lists --------------------------------------------------------

	private writeTitle() {
		if (!this.decide("title")) {
			return;
		}
		const title = oneLine(this.incoming.title);
		const slot = this.cur.slots.title;
		if (slot?.kind === "span") {
			this.edits.push(replace(slot.start, slot.end, title));
		} else {
			this.queueInsert(this.cur.frontmatter.present ? this.cur.doc.frontmatter!.end : 0, `# ${title}`, -1);
		}
	}

	/** Writes text into the slot `slotName`, or into section `role` (created if missing). */
	private writeProse(slotName: string, value: string, role: Role, createAt?: () => void) {
		const text = clean(value);
		const slot = this.cur.slots[slotName];
		if (slot?.kind === "span") {
			if (text) {
				this.edits.push(replace(slot.start, slot.end, text));
			} else {
				this.removeContent(slot.start.line, slot.end.line + 1);
			}
		} else if (text) {
			createAt ? createAt() : this.addToSection(role, text);
		}
	}

	/** Writes list items into the slot `slotName`, or into section `role` (created if missing). */
	private writeList(slotName: string, items: string[], role: Role, create?: (body: string) => void) {
		const values = items.map(clean).filter((x) => x !== "");
		const slot = this.cur.slots[slotName];
		if (slot?.kind === "list") {
			if (values.length > 0) {
				this.replaceList(slot, values);
			} else {
				this.removeContent(slot.range.start, slot.range.end);
			}
		} else if (values.length > 0) {
			const body = renderList(values);
			create ? create(body) : this.addToSection(role, body);
		}
	}

	/** Rewrites a list: unchanged items keep their original lines; new or edited items are rendered. */
	private replaceList(slot: Extract<Slot, { kind: "list" }>, items: string[]) {
		const block = this.blockAt(slot.range.start);
		const raw = block.items.map((it) => this.lineTexts(it.start, it.end));
		const texts = block.items.map((it) => comparable(itemText(it.text)));
		const used = new Set<number>();
		const first = block.items[0];
		const out = items.map((item, k) => {
			const target = comparable(item);
			const j = texts.findIndex((t, idx) => !used.has(idx) && t === target);
			if (j !== -1) {
				used.add(j);
				return raw[j];
			}
			const marker = /\d/.test(first.marker) ? `${k + 1}${first.marker.slice(-1)}` : first.marker;
			return renderItem(item, marker, " ".repeat(first.indent));
		});
		const loose = block.items.some((it, k) => k > 0 && it.start > block.items[k - 1].end);
		const text = out.join(loose ? "\n\n" : "\n");
		if (text !== this.lineTexts(block.start, block.end)) {
			this.edits.push(replace(pos(block.start), this.lineEnd(block.end - 1), text));
		}
	}

	// ---- options -------------------------------------------------------------------------

	private writeOptions() {
		const base = this.baseline.consideredOptions;
		const inc = this.incoming.consideredOptions;
		const textChanged = this.decide("consideredOptionsText");
		if (textChanged) {
			if (this.cur.optionsShape === "freeform") {
				this.writeProse("options", this.incoming.consideredOptionsText, "options");
			} else {
				this.unsupport("consideredOptionsText", "Considered Options is a plain list here; edit the options instead");
			}
		}
		if (!this.decide("consideredOptions")) {
			return;
		}

		// Which baseline option each incoming option is: editor hint, then same title, then a rename in place.
		const from = inc.map((o) => (o.from !== undefined && o.from >= 0 && o.from < base.length ? o.from : -1));
		const used = new Set(from.filter((b) => b >= 0));
		inc.forEach((o, i) => {
			if (from[i] === -1) {
				const j = base.findIndex((b, k) => !used.has(k) && sameText(b.title, o.title));
				if (j !== -1) {
					from[i] = j;
					used.add(j);
				}
			}
		});
		inc.forEach((o, i) => {
			if (from[i] === -1 && i < base.length && !used.has(i) && !inc.some((x) => sameText(x.title, base[i].title))) {
				from[i] = i;
				used.add(i);
			}
		});

		// The list itself.
		const titlesChanged = !sameList(
			inc.map((o) => o.title),
			base.map((o) => o.title)
		);
		if (titlesChanged) {
			if (this.cur.optionsShape === "list") {
				this.writeList("options", inc.map((o) => oneLine(o.title)), "options");
			} else if (!textChanged) {
				this.unsupport("consideredOptions", "Considered Options is free-form text here; edit it as text");
				return;
			}
		}

		// Renames ripple to Pros and Cons headings and the chosen option, only once the list itself is written.
		inc.forEach((o, i) => {
			if (from[i] >= 0 && !sameText(base[from[i]].title, o.title)) {
				this.renamed.set(from[i], o.title);
			}
		});

		// Pros and Cons sections: renamed headings, removed options, changed descriptions and arguments.
		const sectionOf = (b: number) => {
			const slot = this.cur.slots[`options.${b}.heading`];
			return slot?.kind === "span" ? this.sectionAt(slot.start.line) : undefined;
		};
		const doomed = new Set<Section>();
		base.forEach((_, b) => {
			const section = sectionOf(b);
			if (section && !used.has(b)) {
				doomed.add(section);
			}
		});
		const additions: { index: number; text: string }[] = [];
		inc.forEach((o, i) => {
			const b = from[i];
			const section = b >= 0 ? sectionOf(b) : undefined;
			const description = clean(o.description);
			const args = o.args.map(renderArg);
			if (section && b >= 0) {
				const unchanged = sameText(description, base[b].description) && sameArgs(o.args, base[b].args);
				const others = section.blocks.some((blk) => isContent(blk) && !this.inSlot(blk, b)) || section.children.length > 0;
				if (!unchanged && !description && args.length === 0 && !others) {
					doomed.add(section); // emptied: the section goes, heading included
					return;
				}
				const heading = this.cur.slots[`options.${b}.heading`] as Extract<Slot, { kind: "span" }>;
				if (this.renamed.has(b)) {
					const current = this.lineTexts(heading.start.line, heading.start.line + 1).slice(heading.start.character, heading.end.character);
					this.edits.push(replace(heading.start, heading.end, renamedReference(current, base[b].title, o.title)));
				}
				if (unchanged) {
					return;
				}
				if (!sameText(description, base[b].description)) {
					this.writeProse(`options.${b}.description`, description, "prosCons", () =>
						this.queueInsert(section.heading + 1, description, 0)
					);
				}
				if (!sameArgs(o.args, base[b].args)) {
					this.writeList(`options.${b}.args`, args, "prosCons", (body) => this.queueInsert(section.end, body, 1));
				}
			} else if (description || args.length > 0) {
				const parts = [`### ${optionName(o.title)}`, description, args.length ? renderList(args) : ""].filter(Boolean);
				additions.push({ index: i, text: parts.join("\n\n") });
			}
		});

		const prosCons = this.section("prosCons");
		if (prosCons && doomed.size > 0) {
			const remaining = prosCons.children.filter((c) => !doomed.has(c));
			const own = prosCons.blocks.some(isContent);
			if (remaining.length === 0 && !own && additions.length === 0) {
				this.deleteLines(prosCons.start, prosCons.end);
			} else {
				doomed.forEach((s) => this.deleteLines(s.start, s.end));
			}
		}
		for (const { index, text } of additions) {
			if (prosCons) {
				// Before the next option (in the new order) that already has a section; else at the end.
				const next = inc
					.slice(index + 1)
					.map((_, k) => from[index + 1 + k])
					.map((b) => (b >= 0 ? sectionOf(b) : undefined))
					.find((s) => s && !doomed.has(s));
				this.queueInsert(next ? next.start : prosCons.end, text, 100 + index);
			} else {
				this.addNewSectionPart("prosCons", index, text);
			}
		}
	}

	/** True when block `blk` is the description or argument list of baseline option `b`. */
	private inSlot(blk: Block, b: number): boolean {
		return [`options.${b}.description`, `options.${b}.args`].some((name) => {
			const slot = this.cur.slots[name];
			const start = slot?.kind === "span" ? slot.start.line : slot?.kind === "list" ? slot.range.start : -1;
			const end = slot?.kind === "span" ? slot.end.line + 1 : slot?.kind === "list" ? slot.range.end : -1;
			return blk.start >= start && blk.end <= end;
		});
	}

	// ---- decision outcome ----------------------------------------------------------------

	private writeOutcome() {
		const b = this.baseline.decisionOutcome;
		const inc = this.incoming.decisionOutcome;

		// An untouched chosen option follows its option's rename.
		let chosen = oneLine(inc.chosenOption);
		if (sameText(chosen, b.chosenOption)) {
			const k = matchOption(b.chosenOption, this.baseline.consideredOptions.map((o) => o.title));
			if (k >= 0 && this.renamed.has(k)) {
				chosen = renamedReference(b.chosenOption, this.baseline.consideredOptions[k].title, this.renamed.get(k)!);
			}
		}
		const incoming = { ...this.incoming, decisionOutcome: { ...inc, chosenOption: chosen } } as IncomingFields;
		const chosenChanged = this.decide("chosenOption", incoming);
		const explanationChanged = this.decide("explanation");
		const explanation = clean(inc.explanation);
		const outcome = this.section("outcome");

		if (chosenChanged || explanationChanged) {
			if (!outcome) {
				this.addNewSectionPart("outcome", 0, this.chosenParagraph(chosen, explanation));
			} else if (this.cur.chosenOptionSource === "explicit") {
				this.rewriteChosenLine(chosenChanged, chosen, explanationChanged, explanation);
			} else {
				if (chosenChanged && chosen) {
					const firstContent = outcome.blocks.find(isContent);
					this.queueInsert(firstContent ? firstContent.start : outcome.end, `Chosen option: ${quotesFor(chosen).join(chosen)}`, -1);
				}
				if (explanationChanged) {
					this.writeProse("outcome.explanation", explanation, "outcome");
				}
			}
		}

		if (this.decide("consequences")) {
			this.writeList("outcome.consequences", inc.consequences.map(renderArg), "outcome", (body) =>
				this.addSubsection("consequences", body)
			);
		}
		if (this.decide("confirmation")) {
			this.writeProse("outcome.confirmation", inc.confirmation, "outcome", () =>
				this.addSubsection("confirmation", clean(inc.confirmation))
			);
		}
	}

	private chosenParagraph(chosen: string, explanation: string): string {
		if (!chosen) {
			return explanation;
		}
		const [open, close] = quotesFor(chosen);
		if (!explanation) {
			return `Chosen option: ${open}${chosen}${close}`;
		}
		const block = LIST_START.test(explanation) || explanation.includes("\n\n");
		return `Chosen option: ${open}${chosen}${close}, because${block ? "\n\n" : " "}${explanation}`;
	}

	private rewriteChosenLine(chosenChanged: boolean, chosen: string, explanationChanged: boolean, explanation: string) {
		const name = this.cur.slots["outcome.chosen"] as Extract<Slot, { kind: "span" }>;
		const separator = this.cur.slots["outcome.separator"] as Extract<Slot, { kind: "span" }>;
		const expl = this.cur.slots["outcome.explanation"] as Extract<Slot, { kind: "span" }>;
		const line = name.start.line;
		const lineText = this.lines[line].text;
		const oldExplanation = this.cur.fields.decisionOutcome.explanation;

		if (chosenChanged && !chosen) {
			// The chosen option is cleared: the line goes, the explanation (if any) stays as text.
			if (explanationChanged ? explanation : oldExplanation) {
				this.edits.push(replace(pos(line), expl.start, ""));
				if (explanationChanged) {
					this.edits.push(replace(expl.start, expl.end, explanation));
				}
			} else {
				this.removeContent(line, expl.end.line + 1);
			}
			return;
		}
		if (chosenChanged) {
			// Keep the name's quotes unless the new name contains the closing one.
			const current = QUOTES.find(
				([o, c]) => lineText.slice(name.start.character - o.length, name.start.character) === o && lineText.startsWith(c, name.end.character)
			);
			if (current && chosen.includes(current[1])) {
				const [open, close] = quotesFor(chosen);
				this.edits.push(replace(pos(line, name.start.character - current[0].length), separator.start, open + chosen + close));
			} else {
				this.edits.push(replace(name.start, name.end, chosen));
			}
		}
		if (!explanationChanged) {
			return;
		}
		if (!explanation) {
			this.edits.push(replace(separator.start, expl.end, ""));
			return;
		}
		const hasSeparator = separator.end.character > separator.start.character;
		const block = LIST_START.test(explanation) || explanation.includes("\n\n");
		let text = explanation;
		if (!hasSeparator) {
			// `Chosen option: "X"` followed by nothing, or by paragraphs of its own: keep that shape.
			text = oldExplanation ? `\n\n${explanation}` : `, because${block ? "\n\n" : " "}${explanation}`;
		} else if (block && expl.start.line === line) {
			text = "\n\n" + explanation;
		} else if (expl.start.line === line && expl.start.character === lineText.length && !/\s$/.test(lineText)) {
			text = " " + explanation;
		}
		this.edits.push(replace(expl.start, expl.end, text));
	}

	// ---- sections ------------------------------------------------------------------------

	/** The scanned section with this role (first one), if the ADR has it. */
	private section(role: Role): Section | undefined {
		const info = this.cur.sections.find((s) => s.role === role);
		return info ? this.sectionAt(info.heading) : undefined;
	}

	private sectionAt(heading: number): Section {
		const find = (sections: Section[]): Section | undefined => {
			for (const s of sections) {
				if (s.heading === heading) {
					return s;
				}
				const inner = find(s.children);
				if (inner) {
					return inner;
				}
			}
			return undefined;
		};
		return find(this.cur.doc.sections)!;
	}

	/** Deepest section containing `line`. */
	private containerOf(line: number): Section | undefined {
		let found: Section | undefined;
		const walk = (sections: Section[]) => {
			for (const s of sections) {
				if (line >= s.start && line < s.end) {
					found = s;
					walk(s.children);
				}
			}
		};
		walk(this.cur.doc.sections);
		return found;
	}

	private blockAt(start: number): Extract<Block, { kind: "list" }> {
		const container = this.containerOf(start);
		const blocks = container ? container.blocks : this.cur.doc.preamble;
		return blocks.find((b) => b.kind === "list" && b.start === start) as Extract<Block, { kind: "list" }>;
	}

	/** Adds content at the end of a section's own text, creating the section if needed. */
	private addToSection(role: Role, body: string) {
		const section = this.section(role);
		if (section) {
			this.queueInsert(section.children[0]?.start ?? section.end, body, SECTION_ORDER.indexOf(role));
		} else {
			this.addNewSectionPart(role, 0, body);
		}
	}

	/** Adds `### Consequences` / `### Confirmation` under Decision Outcome. */
	private addSubsection(role: "consequences" | "confirmation", body: string) {
		const text = `### ${HEADING[role]}\n\n${body}`;
		const outcome = this.section("outcome");
		if (!outcome) {
			this.addNewSectionPart("outcome", role === "consequences" ? 1 : 2, text);
			return;
		}
		const confirmation = this.section("confirmation");
		const consequences = this.section("consequences");
		const line = role === "consequences" ? confirmation?.start ?? outcome.end : consequences?.end ?? outcome.end;
		this.queueInsert(line, text, role === "consequences" ? 1 : 2);
	}

	private addNewSectionPart(role: Role, order: number, text: string) {
		this.newSections.set(role, [...(this.newSections.get(role) ?? []), { order, text }]);
	}

	/** Removes lines [start, end); if nothing else is left in their section, removes the section. */
	private removeContent(start: number, end: number) {
		const section = this.containerOf(start);
		if (!section || section.level === 1) {
			this.deleteLines(start, end);
			return;
		}
		const others = section.blocks.some((b) => isContent(b) && (b.end <= start || b.start >= end)) || section.children.length > 0;
		this.deleteLines(others ? start : section.start, others ? end : section.end);
	}

	/** Deletes whole lines, without leaving a double blank line or trailing blank lines. */
	private deleteLines(start: number, end: number) {
		const n = this.lines.length;
		const blank = (i: number) => i >= 0 && i < n && isBlank(this.lines[i].text);
		let s = start;
		let e = end;
		if (e >= n) {
			while (s > 0 && blank(s - 1)) {
				s--;
			}
			if (s > 0 && this.lines[n - 1].eol === "") {
				// Keep the file's "no final newline": end right after the last kept line.
				this.edits.push(replace(this.lineEnd(s - 1), pos(n), ""));
				return;
			}
		} else if (blank(e) && (s === 0 || blank(s - 1))) {
			e++;
		}
		this.edits.push(replace(pos(s), pos(e), ""));
	}

	private queueInsert(line: number, text: string, order: number) {
		this.inserts.set(line, [...(this.inserts.get(line) ?? []), { order, text }]);
	}

	/** Turns queued insertions and new sections into edits with tidy blank lines around them. */
	private flushInserts(): TextEdit[] {
		this.newSections.forEach((parts, role) => {
			const body = parts
				.sort((a, b) => a.order - b.order)
				.map((p) => p.text)
				.join("\n\n");
			this.queueInsert(this.newSectionLine(role), `## ${HEADING[role]}\n\n${body}`, SECTION_ORDER.indexOf(role));
		});
		const n = this.lines.length;
		const edits: TextEdit[] = [];
		this.inserts.forEach((items, line) => {
			const body = items
				.sort((a, b) => a.order - b.order)
				.map((i) => i.text)
				.join("\n\n");
			if (line >= n && n > 0 && this.lines[n - 1].eol === "") {
				const gap = isBlank(this.lines[n - 1].text) ? "\n" : "\n\n";
				edits.push(insert(pos(n), gap + body));
				return;
			}
			const before = line > 0 && !isBlank(this.lines[line - 1].text) ? "\n" : "";
			const after = line < n && !isBlank(this.lines[line].text) ? "\n" : "";
			edits.push(insert(pos(line), before + body + "\n" + after));
		});
		return edits;
	}

	/** Where a new `##` section goes: after the nearest earlier MADR section, else before the nearest later one. */
	private newSectionLine(role: Role): number {
		const rank = SECTION_ORDER.indexOf(role);
		const present = this.cur.sections.filter((s) => s.level === 2 && s.role && SECTION_ORDER.includes(s.role));
		const before = present
			.filter((s) => SECTION_ORDER.indexOf(s.role!) < rank)
			.sort((a, b) => SECTION_ORDER.indexOf(b.role!) - SECTION_ORDER.indexOf(a.role!))[0];
		if (before) {
			return before.range.end;
		}
		const after = present
			.filter((s) => SECTION_ORDER.indexOf(s.role!) > rank)
			.sort((a, b) => SECTION_ORDER.indexOf(a.role!) - SECTION_ORDER.indexOf(b.role!))[0];
		if (after) {
			return after.heading;
		}
		const title = this.cur.doc.sections.find((s) => s.level === 1);
		return title ? title.end : this.lines.length;
	}

	// ---- small helpers -------------------------------------------------------------------

	private lineEnd(line: number): Position {
		return pos(line, this.lines[line].text.length);
	}

	private lineTexts(start: number, end: number): string {
		return this.lines
			.slice(start, end)
			.map((l) => l.text)
			.join("\n");
	}
}

/** Copies field `name` from `source` into `target`. */
function setField(target: AdrFields, name: string, source: AdrFields) {
	const outcome = ["chosenOption", "explanation", "consequences", "confirmation"];
	if (outcome.includes(name)) {
		const key = name as "chosenOption" | "explanation" | "consequences" | "confirmation";
		(target.decisionOutcome as Record<string, unknown>)[key] = clone(source.decisionOutcome[key]);
	} else {
		(target as unknown as Record<string, unknown>)[name] = clone((source as unknown as Record<string, unknown>)[name]);
	}
}
