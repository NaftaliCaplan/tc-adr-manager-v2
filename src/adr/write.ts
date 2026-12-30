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
 * - Older formats are written in their own style, chosen by the file's traits (ADR-0009): MADR 2
 *   metadata bullets, Positive/Neutral/Negative Consequences sections, MADR 3's `deciders` key.
 *   Nygard ADRs are read-only. A field the file's style can't express is reported, not forced.
 * - The result is read back and compared with what was intended; any difference throws
 *   `WriteVerificationError` instead of returning text that would lose data.
 */
import { copyField, differingFields, sameArgs, sameList } from "./compare";
import { applyEdits, insert, pos, Position, replace, TextEdit } from "./edits";
import { FrontmatterChanges, frontmatterEdits, FrontmatterReadOnlyError, FrontmatterValue } from "./frontmatter";
import type { AdrFields, Arg, ArgKind, OptionFields, ParsedAdr, Role, Slot, TcFields } from "./model";
import { comparable, itemText, matchOption, sameText } from "./normalise";
import { readAdr } from "./read";
import type { Block, Section } from "./scan";
import { QUOTES, readsUnquoted } from "./formats/body";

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
/** MADR 2 metadata bullets, in the order new ones are placed, with the label a new bullet gets. */
type MetaField = "status" | "decisionMakers" | "date" | "consulted" | "informed";
const META_ORDER: MetaField[] = ["status", "decisionMakers", "date", "consulted", "informed"];
const META_LABEL: Record<MetaField, string> = {
	status: "Status",
	decisionMakers: "Deciders",
	date: "Date",
	consulted: "Consulted",
	informed: "Informed",
};
/** MADR 2's Positive/Neutral/Negative Consequences sections, in order. */
const SPLIT: { kind: Exclude<ArgKind, "plain">; role: Role; heading: string }[] = [
	{ kind: "good", role: "positiveConsequences", heading: "Positive Consequences" },
	{ kind: "neutral", role: "neutralConsequences", heading: "Neutral Consequences" },
	{ kind: "bad", role: "negativeConsequences", heading: "Negative Consequences" },
];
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
	return new AdrWriter(source, baseline, withoutBlankItems(incoming)).run();
}

/** The fields a save of `incoming` would try to write: those the editor changed from `baseline`. */
export function editedFields(baseline: AdrFields, incoming: IncomingFields): string[] {
	return differingFields(baseline, withoutBlankItems(incoming) as AdrFields);
}

/**
 * Which baseline option each incoming option is (index, or -1 for a new option): the editor's
 * `from` hint, then the same title, then a rename in place (same position, old title gone).
 */
export function optionIdentity(base: OptionFields[], incoming: IncomingOption[]): number[] {
	const from = incoming.map((o) => (o.from !== undefined && o.from >= 0 && o.from < base.length ? o.from : -1));
	const used = new Set(from.filter((b) => b >= 0));
	incoming.forEach((o, i) => {
		if (from[i] === -1) {
			const j = base.findIndex((b, k) => !used.has(k) && sameText(b.title, o.title));
			if (j !== -1) {
				from[i] = j;
				used.add(j);
			}
		}
	});
	incoming.forEach((_, i) => {
		if (from[i] === -1 && i < base.length && !used.has(i) && !incoming.some((x) => sameText(x.title, base[i].title))) {
			from[i] = i;
			used.add(i);
		}
	});
	return from;
}

/**
 * Editors leave empty inputs in lists; an empty item or argument is no item at all. An option is
 * dropped only when it is blank throughout: one with content but no title is kept, and reported.
 */
function withoutBlankItems(fields: IncomingFields): IncomingFields {
	const items = (list: string[]) => list.filter((x) => x.trim() !== "");
	const args = (list: Arg[]) => list.filter((a) => a.text.trim() !== "");
	const blankOption = (o: IncomingOption) => o.title.trim() === "" && (o.description ?? "").trim() === "" && args(o.args).length === 0;
	return {
		...fields,
		decisionMakers: items(fields.decisionMakers),
		consulted: items(fields.consulted),
		informed: items(fields.informed),
		decisionDrivers: items(fields.decisionDrivers),
		consideredOptions: fields.consideredOptions.filter((o) => !blankOption(o)).map((o) => ({ ...o, args: args(o.args) })),
		decisionOutcome: { ...fields.decisionOutcome, consequences: args(fields.decisionOutcome.consequences) },
		knownTechDebt: items(fields.knownTechDebt),
		links: items(fields.links),
		tc: fields.tc && { ...fields.tc, signals: items(fields.tc.signals), related: items(fields.tc.related) },
	};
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
	/** Lines to remove, and sections that content is being added to (they must not be removed). */
	private readonly gone = new Set<number>();
	private readonly owners = new Set<Section>();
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

		const edits = this.finish();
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
		if (!editedFields(this.baseline, incoming).includes(name)) {
			return false;
		}
		if (differingFields(this.baseline, this.cur.fields).includes(name)) {
			this.conflicts.push(name);
			return false;
		}
		this.written.push(name);
		copyField(this.expected, name, incoming as AdrFields);
		return true;
	}

	private unsupport(name: string, reason: string) {
		this.written.splice(this.written.indexOf(name), 1);
		copyField(this.expected, name, this.cur.fields);
		this.unsupported.push({ field: name, reason });
	}

	private verify(text: string) {
		if (text === this.source) {
			return;
		}
		const after = readAdr(text).fields;
		const expected = this.expected;
		if (this.written.includes("consideredOptionsText")) {
			// The typed text should read as it would on its own: one plain list reads as options, not as
			// text, and grouped options are listed too. Descriptions and pros and cons stay with their option.
			const typed = readAdr(`## Considered Options\n\n${expected.consideredOptionsText}\n`).fields;
			expected.consideredOptionsText = typed.consideredOptionsText;
			expected.consideredOptions = typed.consideredOptions.map((o, i) => ({
				title: o.title,
				description: expected.consideredOptions[i]?.description ?? after.consideredOptions[i]?.description ?? "",
				args: expected.consideredOptions[i]?.args ?? after.consideredOptions[i]?.args ?? [],
			}));
		}
		if (this.cur.traits.consequences === "split") {
			// In MADR 2 the sections set the order between kinds, so only the order within a kind counts.
			const grouped = (args: Arg[]) => SPLIT.flatMap(({ kind }) => args.filter((a) => a.kind === kind));
			expected.decisionOutcome.consequences = grouped(expected.decisionOutcome.consequences);
			after.decisionOutcome.consequences = grouped(after.decisionOutcome.consequences);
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
			// MADR 3 files say `deciders`; edits go to the key the file already uses.
			["decisionMakers", this.cur.traits.decidersKey, () => list(this.cur.traits.decidersKey, this.incoming.decisionMakers)],
			["consulted", "consulted", () => list("consulted", this.incoming.consulted)],
			["informed", "informed", () => list("informed", this.incoming.informed)],
		];
		const bullets = new Map<MetaField, string>();
		for (const [name, key, value] of metadata) {
			if (!this.decide(name)) {
				continue;
			}
			if (this.cur.traits.metadata === "bullets") {
				const bullet = this.bulletValue(name as MetaField);
				if (bullet === null) {
					this.unsupport(name, "A name contains a comma, but names in a metadata bullet are separated by commas");
				} else {
					bullets.set(name as MetaField, bullet);
				}
				continue;
			}
			changes[key] = value();
			names.push(name);
		}
		if (bullets.size > 0) {
			this.writeMetadataBullets(bullets);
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

	// ---- MADR 2 metadata bullets ----------------------------------------------------------

	/** A metadata field as bullet text ("" clears it); null when names can't be told apart once joined. */
	private bulletValue(name: MetaField): string | null {
		if (name === "status" || name === "date") {
			return oneLine(this.incoming[name]);
		}
		const people = this.incoming[name].map(oneLine).filter((p) => p !== "");
		return people.some((p) => p.includes(",")) ? null : people.join(", ");
	}

	/**
	 * Rewrites the `* Status: …` list under the title in one edit: other bullets (`* Tags: …`) and
	 * untouched fields keep their lines; a changed value replaces the text after its label; a cleared
	 * field loses its bullet; a new field gets a bullet at its place in `META_ORDER`.
	 */
	private writeMetadataBullets(values: Map<MetaField, string>) {
		const slotOf = (field: MetaField) => this.cur.slots[`meta.${field}`] as Extract<Slot, { kind: "span" }> | undefined;
		// The reader only sets the `bullets` trait when it found a metadata bullet, so one slot exists.
		const block = this.listContaining(META_ORDER.map(slotOf).find(Boolean)!.start.line);
		const first = block.items[0];
		const fieldAt = new Map<number, MetaField>();
		META_ORDER.forEach((f) => slotOf(f) && fieldAt.set(slotOf(f)!.start.line, f));
		const rank = (f: MetaField) => META_ORDER.indexOf(f);
		const added = META_ORDER.filter((f) => !slotOf(f) && values.get(f));
		const render = (f: MetaField) => renderItem(`${META_LABEL[f]}: ${values.get(f)}`, first.marker, " ".repeat(first.indent));
		const lastMeta = Math.max(...block.items.map((it, k) => (fieldAt.has(it.start) ? k : -1)));

		const out: string[] = [];
		const addBefore = (limit: number) => {
			while (added.length > 0 && rank(added[0]) < limit) {
				out.push(render(added.shift()!));
			}
		};
		block.items.forEach((item, k) => {
			const field = fieldAt.get(item.start);
			if (field) {
				addBefore(rank(field));
			}
			if (field && values.has(field)) {
				const value = values.get(field)!;
				if (value) {
					const slot = slotOf(field)!;
					out.push(this.lines[item.start].text.slice(0, slot.start.character) + value);
				}
			} else {
				out.push(this.lineTexts(item.start, item.end));
			}
			if (k === lastMeta) {
				addBefore(Infinity);
			}
		});
		if (out.length === 0) {
			this.remove(block.start, block.end);
			return;
		}
		const loose = block.items.some((it, k) => k > 0 && it.start > block.items[k - 1].end);
		const text = out.join(loose ? "\n\n" : "\n");
		if (text !== this.lineTexts(block.start, block.end)) {
			this.edits.push(replace(pos(block.start), this.lineEnd(block.end - 1), text));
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
				this.remove(slot.start.line, slot.end.line + 1);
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
				this.remove(slot.range.start, slot.range.end);
			}
		} else if (values.length > 0) {
			const body = renderList(values);
			create ? create(body) : this.addToSection(role, body);
		}
	}

	/**
	 * Rewrites a list: unchanged items keep their original lines; new or edited items are rendered.
	 * A numbered list that was numbered in sequence is renumbered; any other numbering is left
	 * alone (new items copy the first item's number, as in `1.` `1.` `1.` lists).
	 */
	private replaceList(slot: Extract<Slot, { kind: "list" }>, items: string[]) {
		const block = this.listContaining(slot.range.start);
		const first = block.items[0];
		const delimiter = first.marker.slice(-1);
		const startNumber = Number.parseInt(first.marker, 10);
		const sequential =
			!Number.isNaN(startNumber) && block.items.every((it, k) => Number.parseInt(it.marker, 10) === startNumber + k);
		const markerAt = (k: number) => (sequential ? `${startNumber + k}${delimiter}` : first.marker);
		const raw = block.items.map((it) => ({ item: it, text: this.lineTexts(it.start, it.end) }));
		const texts = block.items.map((it) => comparable(itemText(it.text)));
		const used = new Set<number>();
		const out = items.map((item, k) => {
			const target = comparable(item);
			const j = texts.findIndex((t, idx) => !used.has(idx) && t === target);
			if (j === -1) {
				return renderItem(item, markerAt(k), " ".repeat(first.indent));
			}
			used.add(j);
			const { item: kept, text } = raw[j];
			if (!sequential || kept.marker === markerAt(k)) {
				return text;
			}
			return text.slice(0, kept.indent) + markerAt(k) + text.slice(kept.indent + kept.marker.length);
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
		// Writing it would delete the option's list entry and its Pros and Cons; deleting is done by removing it.
		if (inc.some((o) => o.title.trim() === "")) {
			this.unsupport("consideredOptions", "An option has no title; give it one, or delete the option");
			return;
		}

		const from = optionIdentity(base, inc);
		const used = new Set(from.filter((b) => b >= 0));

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
		// A removed option's section goes; an option whose description and arguments are emptied loses
		// them, and its section then goes too, because nothing is left in it (see resolveRemovals).
		const removed = new Set<Section>();
		base.forEach((_, b) => {
			const section = sectionOf(b);
			if (section && !used.has(b)) {
				removed.add(section);
				this.remove(section.start, section.end);
			}
		});
		const prosCons = this.section("prosCons");
		inc.forEach((o, i) => {
			const b = from[i];
			const section = b >= 0 ? sectionOf(b) : undefined;
			const description = clean(o.description);
			const args = o.args.map(renderArg);
			if (section && b >= 0) {
				const heading = this.cur.slots[`options.${b}.heading`] as Extract<Slot, { kind: "span" }>;
				if (this.renamed.has(b)) {
					const current = this.lineTexts(heading.start.line, heading.start.line + 1).slice(heading.start.character, heading.end.character);
					this.edits.push(replace(heading.start, heading.end, renamedReference(current, base[b].title, o.title)));
				}
				if (!sameText(description, base[b].description)) {
					this.writeProse(`options.${b}.description`, description, "prosCons", () =>
						this.queueInsert(section.heading + 1, description, 0, section)
					);
				}
				if (!sameArgs(o.args, base[b].args)) {
					this.writeList(`options.${b}.args`, args, "prosCons", (body) => this.queueInsert(section.end, body, 1, section));
				}
			} else if (description || args.length > 0) {
				const text = [`### ${optionName(o.title)}`, description, args.length ? renderList(args) : ""].filter(Boolean).join("\n\n");
				if (prosCons) {
					// Before the next option (in the new order) that already has a section; else at the end.
					const next = from
						.slice(i + 1)
						.map((nb) => (nb >= 0 ? sectionOf(nb) : undefined))
						.find((sec) => sec && !removed.has(sec));
					this.queueInsert(next ? next.start : prosCons.end, text, 100 + i, prosCons);
				} else {
					this.addNewSectionPart("prosCons", i, text);
				}
			}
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
					this.queueInsert(firstContent ? firstContent.start : outcome.end, `Chosen option: ${quotesFor(chosen).join(chosen)}`, -1, outcome);
				}
				if (explanationChanged) {
					this.writeProse("outcome.explanation", explanation, "outcome");
				}
			}
		}

		const asText = Boolean(this.cur.slots["outcome.consequencesText"]);
		const listWritten = this.decide("consequences");
		if (listWritten) {
			if (asText) {
				this.unsupport("consequences", "Consequences is written as text here, not as a list; edit it as text");
			} else if (this.cur.traits.consequences === "split") {
				this.writeSplitConsequences(inc.consequences);
			} else {
				this.writeList("outcome.consequences", inc.consequences.map(renderArg), "outcome", (body) =>
					this.addSubsection("consequences", body)
				);
			}
		}
		if (this.decide("consequencesText")) {
			// Text goes where there is no list: a prose section, or a new section when no consequences exist.
			const hasList = this.cur.fields.decisionOutcome.consequences.length > 0 || (listWritten && inc.consequences.length > 0);
			if (!asText && hasList) {
				this.unsupport("consequencesText", "Consequences is a list here; edit its items instead");
			} else {
				this.writeProse("outcome.consequencesText", inc.consequencesText, "outcome", () =>
					this.addSubsection("consequences", clean(inc.consequencesText))
				);
			}
		}
		if (this.decide("confirmation")) {
			this.writeProse("outcome.confirmation", inc.confirmation, "outcome", () =>
				this.addSubsection("confirmation", clean(inc.confirmation))
			);
		}
	}

	/**
	 * MADR 2: each kind has its own section, whose bullets carry no `Good, because` prefix. Each
	 * kind's list is written on its own; a missing section is added in Positive, Neutral, Negative
	 * order. The sections can't say "unlabelled" or carry a qualifier (`Bad/deferred`), so such a
	 * consequence is reported instead of being written in a way that reads back differently.
	 */
	private writeSplitConsequences(args: Arg[]) {
		if (args.some((a) => a.kind === "plain" || a.qualifier)) {
			this.unsupport(
				"consequences",
				"Positive/Negative Consequences sections can't hold an unlabelled or qualified consequence; upgrade the ADR to MADR 4.0 for that"
			);
			return;
		}
		const before = this.cur.fields.decisionOutcome.consequences;
		for (const { kind, role } of SPLIT) {
			const texts = args.filter((a) => a.kind === kind).map((a) => a.text);
			if (!sameList(texts, before.filter((a) => a.kind === kind).map((a) => a.text))) {
				this.writeList(`outcome.consequences.${kind}`, texts, role, (body) => this.addSplitSection(kind, body));
			}
		}
	}

	/** Adds a kind's list to its section, creating `### Positive/Neutral/Negative Consequences` if needed. */
	private addSplitSection(kind: Exclude<ArgKind, "plain">, body: string) {
		const at = SPLIT.findIndex((s) => s.kind === kind);
		const existing = this.section(SPLIT[at].role);
		if (existing) {
			// The heading is there with nothing (or only text) under it.
			this.queueInsert(existing.end, body, 0, existing);
			return;
		}
		const text = `### ${SPLIT[at].heading}\n\n${body}`;
		const order = 1 + at / 10;
		const outcome = this.section("outcome");
		if (!outcome) {
			this.addNewSectionPart("outcome", order, text);
			return;
		}
		// Before the first section (in file order) of a later kind, else after the last one, else before Confirmation.
		const present = SPLIT.flatMap((s, i) => {
			const section = this.section(s.role);
			return section ? [{ i, section }] : [];
		}).sort((a, b) => a.section.start - b.section.start);
		const later = present.find((p) => p.i > at);
		const last = present[present.length - 1];
		const line = later ? later.section.start : last ? last.section.end : this.section("confirmation")?.start ?? outcome.end;
		this.queueInsert(line, text, order, outcome);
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
				this.remove(line, expl.end.line + 1);
			}
			return;
		}
		if (chosenChanged) {
			const current = QUOTES.find(
				([o, c]) => lineText.slice(name.start.character - o.length, name.start.character) === o && lineText.startsWith(c, name.end.character)
			);
			// Keep the name's style (its quotes, or none) unless the new name can't be read back in it.
			if (current && chosen.includes(current[1])) {
				const [open, close] = quotesFor(chosen);
				this.edits.push(replace(pos(line, name.start.character - current[0].length), separator.start, open + chosen + close));
			} else if (!current && !readsUnquoted(chosen)) {
				const [open, close] = quotesFor(chosen);
				this.edits.push(replace(name.start, name.end, open + chosen + close));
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

	/** The list block that line `line` belongs to. */
	private listContaining(line: number): Extract<Block, { kind: "list" }> {
		const container = this.containerOf(line);
		const blocks = container ? container.blocks : this.cur.doc.preamble;
		return blocks.find((b) => b.kind === "list" && b.start <= line && line < b.end) as Extract<Block, { kind: "list" }>;
	}

	/** Adds content at the end of a section's own text, creating the section if needed. */
	private addToSection(role: Role, body: string) {
		const section = this.section(role);
		if (section) {
			this.queueInsert(section.children[0]?.start ?? section.end, body, SECTION_ORDER.indexOf(role), section);
		} else {
			this.addNewSectionPart(role, 0, body);
		}
	}

	/** Adds `### Consequences` / `### Confirmation` under Decision Outcome. */
	private addSubsection(role: "consequences" | "confirmation", body: string) {
		const existing = this.section(role);
		if (existing) {
			// An empty heading is filled, not given a twin.
			this.queueInsert(existing.end, body, 0, existing);
			return;
		}
		const text = `### ${HEADING[role]}\n\n${body}`;
		const outcome = this.section("outcome");
		if (!outcome) {
			this.addNewSectionPart("outcome", role === "consequences" ? 1 : 2, text);
			return;
		}
		const confirmation = this.section("confirmation");
		const consequences = this.section("consequences");
		const line = role === "consequences" ? confirmation?.start ?? outcome.end : consequences?.end ?? outcome.end;
		this.queueInsert(line, text, role === "consequences" ? 1 : 2, outcome);
	}

	private addNewSectionPart(role: Role, order: number, text: string) {
		this.newSections.set(role, [...(this.newSections.get(role) ?? []), { order, text }]);
	}

	// ---- removals and insertions, resolved together at the end -----------------------------

	/** Marks lines [start, end) for removal. What else goes with them is decided in `resolveRemovals`. */
	private remove(start: number, end: number) {
		for (let l = start; l < end; l++) {
			this.gone.add(l);
		}
	}

	/** Queues `text` to be inserted before `line`; `owner` is the section it adds content to. */
	private queueInsert(line: number, text: string, order: number, owner?: Section) {
		this.inserts.set(line, [...(this.inserts.get(line) ?? []), { order, text }]);
		if (owner) {
			this.owners.add(owner);
		}
	}

	/**
	 * A section that lost content and has nothing left (no text of its own, no surviving
	 * subsection, nothing being added to it) goes entirely, heading included. One that still holds
	 * an HTML comment stays, so the comment isn't lost. Checked deepest first, so a parent emptied
	 * by its subsections goes too. The `#` title section never goes.
	 */
	private resolveRemovals() {
		const allGone = (start: number, end: number) => {
			for (let l = start; l < end; l++) {
				if (!this.gone.has(l)) {
					return false;
				}
			}
			return true;
		};
		const visit = (s: Section): boolean => {
			const childrenGone = s.children.map(visit);
			if (s.level === 1) {
				return false;
			}
			if (this.gone.has(s.heading)) {
				return true;
			}
			let touched = childrenGone.some(Boolean);
			for (let l = s.start; l < s.end && !touched; l++) {
				touched = this.gone.has(l);
			}
			const left =
				s.blocks.some((b) => b.kind !== "blank" && !allGone(b.start, b.end)) || childrenGone.some((g) => !g) || this.owners.has(s);
			if (!touched || left) {
				return false;
			}
			this.remove(s.start, s.end);
			return true;
		};
		this.cur.doc.sections.forEach(visit);
	}

	/** Turns removed lines into edits, leaving no double blank line or trailing blank line behind. */
	private removalEdits(): TextEdit[] {
		const n = this.lines.length;
		const blank = (i: number) => i >= 0 && i < n && isBlank(this.lines[i].text);
		const runs: [number, number][] = [];
		for (let l = 0; l < n; l++) {
			if (this.gone.has(l)) {
				const start = l;
				while (l < n && this.gone.has(l)) {
					l++;
				}
				runs.push([start, l]);
			}
		}
		const edits: TextEdit[] = [];
		for (const [start, end] of runs) {
			let s = start;
			let e = end;
			if (e >= n) {
				while (s > 0 && blank(s - 1)) {
					s--;
				}
				this.remove(s, e);
				if (s > 0 && this.lines[n - 1].eol === "") {
					// Keep the file's "no final newline": end right after the last kept line.
					edits.push(replace(this.lineEnd(s - 1), pos(n), ""));
					continue;
				}
			} else if (blank(e) && (s === 0 || blank(s - 1))) {
				e++;
			}
			this.remove(s, e);
			edits.push(replace(pos(s), pos(e), ""));
		}
		return edits;
	}

	/** True when every line `edit` touches is being removed (such an edit is moot). */
	private insideRemoval(edit: TextEdit): boolean {
		const { start, end } = edit.range;
		const last = end.character === 0 && end.line > start.line ? end.line - 1 : end.line;
		for (let l = start.line; l <= last; l++) {
			if (!this.gone.has(l)) {
				return false;
			}
		}
		return true;
	}

	/** All edits: field edits, removals, then insertions placed against the lines that remain. */
	private finish(): TextEdit[] {
		this.newSections.forEach((parts, role) => {
			const body = parts
				.sort((a, b) => a.order - b.order)
				.map((p) => p.text)
				.join("\n\n");
			this.queueInsert(this.newSectionLine(role), `## ${HEADING[role]}\n\n${body}`, SECTION_ORDER.indexOf(role));
		});
		this.resolveRemovals();
		const removals = this.removalEdits();
		const edits = [...this.edits.filter((e) => !this.insideRemoval(e)), ...removals];

		const n = this.lines.length;
		const groups = new Map<number, string[]>();
		[...this.inserts.entries()]
			.sort((a, b) => a[0] - b[0])
			.forEach(([line, items]) => {
				let at = line;
				while (at < n && this.gone.has(at)) {
					at++;
				}
				const texts = items.sort((a, b) => a.order - b.order).map((i) => i.text);
				groups.set(at, [...(groups.get(at) ?? []), ...texts]);
			});
		groups.forEach((texts, at) => {
			const body = texts.join("\n\n");
			let prev = at - 1;
			while (prev >= 0 && this.gone.has(prev)) {
				prev--;
			}
			if (at >= n && n > 0 && (this.lines[n - 1].eol === "" || this.gone.has(n - 1))) {
				// At the end of a file without a final newline (or whose last lines go): keep that state.
				const noFinalNewline = this.lines[n - 1].eol === "";
				const prevBlank = prev < 0 || isBlank(this.lines[prev].text);
				const gap = noFinalNewline ? (prevBlank ? "\n" : "\n\n") : prevBlank ? "" : "\n";
				edits.push(insert(pos(n), noFinalNewline ? gap + body : gap + body + "\n"));
				return;
			}
			const before = prev >= 0 && !isBlank(this.lines[prev].text) ? "\n" : "";
			const after = at < n && !isBlank(this.lines[at].text) ? "\n" : "";
			edits.push(insert(pos(at), before + body + "\n" + after));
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
