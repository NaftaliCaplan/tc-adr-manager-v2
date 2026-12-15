/**
 * Reads the Markdown body of a MADR 4.0 ADR into fields and slots.
 *
 * Tolerant by design: nothing is rejected. A section that doesn't have the expected shape
 * gets a warning and an empty field, and its text stays exactly as written. Headings that
 * aren't recognised are listed with `role: null` and are never rewritten.
 */
import { pos, Position } from "../edits";
import type { Arg, OptionFields, ReadWarning, Role, SectionInfo, Slot, Slots } from "../model";
import { itemText, matchOption, parseArg } from "../normalise";
import { outcomeRole, sectionRole } from "../roles";
import type { Block, ScannedDoc, Section } from "../scan";

export interface BodyFields {
	title: string;
	contextAndProblemStatement: string;
	decisionDrivers: string[];
	consideredOptions: OptionFields[];
	consideredOptionsText: string;
	decisionOutcome: { chosenOption: string; explanation: string; consequences: Arg[]; confirmation: string };
	moreInformation: string;
	knownTechDebt: string[];
	links: string[];
}

export interface BodyResult {
	fields: BodyFields;
	slots: Slots;
	sections: SectionInfo[];
	chosenOptionSource: "explicit" | "none";
	optionsShape: "list" | "freeform";
	outcomeShape: "standard" | "freeform";
	warnings: ReadWarning[];
}

type ListBlock = Extract<Block, { kind: "list" }>;

const isContent = (b: Block) => b.kind !== "blank" && b.kind !== "comment";
const isList = (b: Block): b is ListBlock => b.kind === "list";
const CHOSEN_LINE = /^ {0,3}chosen option[ \t]*:[ \t]*/i;
/** Quote pairs around a chosen option's name, in the order they are tried. */
export const QUOTES: [string, string][] = [
	['"', '"'],
	["“", "”"],
	["'", "'"],
	["`", "`"],
	["**", "**"],
];
/** What may follow the chosen option's name before the explanation starts. */
const AFTER_NAME = /^([ \t]*,[ \t]*because\b[ \t]*|[ \t]*[—–][ \t]*|[ \t]+-[ \t]+|[ \t]*[.:][ \t]*|[ \t]*,[ \t]*)/i;
/** Where an unquoted chosen option's name ends. */
export const UNQUOTED_END = /,[ \t]*because\b|[ \t][—–-][ \t]|\.([ \t]|$)/i;
const LINK = /\[[^\]]*\]\([^)]*\)|https?:\/\//;

export function readMadr4Body(doc: ScannedDoc): BodyResult {
	const fields: BodyFields = {
		title: "",
		contextAndProblemStatement: "",
		decisionDrivers: [],
		consideredOptions: [],
		consideredOptionsText: "",
		decisionOutcome: { chosenOption: "", explanation: "", consequences: [], confirmation: "" },
		moreInformation: "",
		knownTechDebt: [],
		links: [],
	};
	const slots: Slots = {};
	const sections: SectionInfo[] = [];
	const warnings: ReadWarning[] = [];
	let chosenOptionSource: BodyResult["chosenOptionSource"] = "none";
	let optionsShape: BodyResult["optionsShape"] = "list";
	let outcomeShape: BodyResult["outcomeShape"] = "standard";

	const lineEnd = (line: number) => pos(line, doc.lines[line].text.length);
	const textOf = (start: Position, end: Position) => {
		const out: string[] = [];
		for (let l = start.line; l <= end.line; l++) {
			const text = doc.lines[l].text;
			out.push(text.slice(l === start.line ? start.character : 0, l === end.line ? end.character : text.length));
		}
		return out.join("\n");
	};
	/** A span over the content blocks (comments and blanks at the edges are left out). */
	const prose = (blocks: Block[]): { slot: Slot; text: string } | null => {
		const content = blocks.filter(isContent);
		if (content.length === 0) {
			return null;
		}
		const start = pos(content[0].start);
		const end = lineEnd(content[content.length - 1].end - 1);
		return { slot: { kind: "span", start, end }, text: textOf(start, end).trim() };
	};
	const listSlot = (list: ListBlock): Slot => ({
		kind: "list",
		range: { start: list.start, end: list.end },
		items: list.items.map((i) => ({ start: i.start, end: i.end })),
	});
	const note = (section: Section, role: Role | null) =>
		sections.push({
			role,
			level: section.level,
			title: section.title,
			heading: section.heading,
			range: { start: section.start, end: section.end },
		});
	const unrecognisedChildren = (section: Section) => section.children.forEach((c) => note(c, null));

	// Title: the first `#` heading. Sections before it or other `#` headings are unrecognised.
	const h1 = doc.sections.find((s) => s.level === 1);
	let body: Section[] = doc.sections.filter((s) => s.level === 2);
	if (h1) {
		fields.title = h1.title;
		const text = doc.lines[h1.heading].text;
		const start = h1.title ? text.indexOf(h1.title, 1) : text.length;
		slots.title = { kind: "span", start: pos(h1.heading, start), end: pos(h1.heading, start + h1.title.length) };
		body = h1.children;
		for (const other of doc.sections.filter((s) => s !== h1)) {
			note(other, null);
			warnings.push({ message: `Ignored a section outside the ADR title: "${other.title}"`, line: other.heading });
		}
	} else {
		warnings.push({ message: "The ADR has no title (a line starting with '# ')" });
	}

	// Classify the `##` sections; the first of each role wins.
	const byRole = new Map<Role, Section>();
	for (const section of body) {
		let role = section.level === 2 ? sectionRole(section.title) : null;
		if (role && byRole.has(role)) {
			warnings.push({ message: `Second "${section.title}" section ignored`, line: section.heading });
			role = null;
		}
		if (role) {
			byRole.set(role, section);
		} else {
			note(section, null);
			unrecognisedChildren(section);
		}
	}

	const listField = (role: Role, label: string): string[] => {
		const section = byRole.get(role);
		if (!section) {
			return [];
		}
		const list = section.blocks.find(isList);
		if (!list) {
			if (section.blocks.some(isContent)) {
				warnings.push({ message: `${label} is not a bulleted list, so it can't be edited as one`, line: section.heading });
			}
			return [];
		}
		slots[role] = listSlot(list);
		return list.items.map((i) => itemText(i.text));
	};

	// Sections are read in a fixed order so options are known before they're referenced.
	for (const role of [
		"context",
		"drivers",
		"options",
		"outcome",
		"prosCons",
		"moreInformation",
		"knownTechDebt",
		"links",
	] as Role[]) {
		const section = byRole.get(role);
		if (!section) {
			continue;
		}
		note(section, role);
		if (role !== "outcome" && role !== "prosCons") {
			unrecognisedChildren(section);
		}

		switch (role) {
			case "context": {
				const p = prose(section.blocks);
				if (p) {
					slots.context = p.slot;
					fields.contextAndProblemStatement = p.text;
				}
				break;
			}
			case "drivers":
				fields.decisionDrivers = listField("drivers", "Decision Drivers");
				break;
			case "knownTechDebt":
				fields.knownTechDebt = listField("knownTechDebt", "Known Tech Debt");
				break;
			case "links":
				fields.links = listField("links", "Links");
				break;
			case "options": {
				const content = section.blocks.filter(isContent);
				const lists = content.filter(isList);
				if (content.length === 1 && lists.length === 1) {
					slots.options = listSlot(lists[0]);
				} else if (content.length > 0) {
					optionsShape = "freeform";
					const p = prose(section.blocks)!;
					slots.options = p.slot;
					fields.consideredOptionsText = p.text;
				}
				fields.consideredOptions = lists.flatMap((l) =>
					l.items.map((i) => ({ title: itemText(i.text), description: "", args: [] as Arg[] }))
				);
				break;
			}
			case "outcome":
				readOutcome(section);
				break;
			case "prosCons":
				readProsCons(section);
				break;
			case "moreInformation": {
				// v0.2.4 wrote Links as bullets at the end of More Information, without a heading.
				// A trailing list whose every item holds a link is read as Links (only if there's no Links section).
				const content = section.blocks.filter(isContent);
				const last = content[content.length - 1];
				const linkList =
					!byRole.has("links") && last && isList(last) && last.items.every((i) => LINK.test(i.text)) ? last : null;
				const p = prose(linkList ? section.blocks.slice(0, section.blocks.indexOf(linkList)) : section.blocks);
				if (p) {
					slots.moreInformation = p.slot;
					fields.moreInformation = p.text;
				}
				if (linkList) {
					slots.links = listSlot(linkList);
					fields.links = linkList.items.map((i) => itemText(i.text));
				}
				break;
			}
		}
	}

	function readOutcome(section: Section) {
		const chosen = section.blocks.find((b) => b.kind === "paragraph" && CHOSEN_LINE.test(doc.lines[b.start].text));
		const content = section.blocks.filter(isContent);
		if (chosen) {
			chosenOptionSource = "explicit";
			const line = chosen.start;
			const text = doc.lines[line].text;
			const nameFrom = CHOSEN_LINE.exec(text)![0].length;
			const rest = text.slice(nameFrom);
			let nameStart = nameFrom;
			let nameEnd: number;
			let after: number;
			const quote = QUOTES.find(([open, close]) => rest.startsWith(open) && rest.indexOf(close, open.length) !== -1);
			if (quote) {
				nameStart = nameFrom + quote[0].length;
				nameEnd = nameFrom + rest.indexOf(quote[1], quote[0].length);
				after = nameEnd + quote[1].length;
			} else {
				const stop = UNQUOTED_END.exec(rest);
				const raw = stop ? rest.slice(0, stop.index) : rest;
				nameEnd = nameFrom + raw.trimEnd().length;
				after = nameFrom + raw.length;
			}
			const separator = AFTER_NAME.exec(text.slice(after));
			const explanationStart = pos(line, after + (separator ? separator[0].length : 0));
			const last = content[content.length - 1];
			const explanationEnd = last.end - 1 > line ? lineEnd(last.end - 1) : lineEnd(line);
			slots["outcome.chosen"] = { kind: "span", start: pos(line, nameStart), end: pos(line, nameEnd) };
			slots["outcome.separator"] = { kind: "span", start: pos(line, after), end: explanationStart };
			slots["outcome.explanation"] = { kind: "span", start: explanationStart, end: explanationEnd };
			fields.decisionOutcome.chosenOption = text.slice(nameStart, nameEnd);
			fields.decisionOutcome.explanation = textOf(explanationStart, explanationEnd).trim();
			const titles = fields.consideredOptions.map((o) => o.title);
			if (titles.length > 0 && matchOption(fields.decisionOutcome.chosenOption, titles) === -1) {
				warnings.push({
					message: `Chosen option "${fields.decisionOutcome.chosenOption}" is not one of the considered options`,
					line,
				});
			}
		} else {
			outcomeShape = "freeform";
			const p = prose(section.blocks);
			if (p) {
				slots["outcome.explanation"] = p.slot;
				fields.decisionOutcome.explanation = p.text;
			}
		}

		const seen = new Set<Role>();
		for (const child of section.children) {
			let role = child.level === 3 ? outcomeRole(child.title) : null;
			if (role && seen.has(role)) {
				warnings.push({ message: `Second "${child.title}" section ignored`, line: child.heading });
				role = null;
			}
			note(child, role);
			child.children.forEach((c) => note(c, null));
			if (role === "consequences") {
				seen.add(role);
				const list = child.blocks.find(isList);
				if (list) {
					slots["outcome.consequences"] = listSlot(list);
					fields.decisionOutcome.consequences = list.items.map((i) => parseArg(itemText(i.text)));
				} else if (child.blocks.some(isContent)) {
					warnings.push({ message: "Consequences is not a bulleted list, so it can't be edited as one", line: child.heading });
				}
			} else if (role === "confirmation") {
				seen.add(role);
				const p = prose(child.blocks);
				if (p) {
					slots["outcome.confirmation"] = p.slot;
					fields.decisionOutcome.confirmation = p.text;
				}
			}
		}
	}

	function readProsCons(section: Section) {
		const titles = fields.consideredOptions.map((o) => o.title);
		const matched = new Set<number>();
		for (const child of section.children) {
			const i = child.level === 3 ? matchOption(child.title, titles) : -1;
			if (i === -1 || matched.has(i)) {
				note(child, null);
				child.children.forEach((c) => note(c, null));
				warnings.push({
					message:
						i === -1
							? `"${child.title}" in Pros and Cons doesn't match any considered option`
							: `Second Pros and Cons section for "${titles[i]}" ignored`,
					line: child.heading,
				});
				continue;
			}
			matched.add(i);
			note(child, "option");
			child.children.forEach((c) => note(c, null));
			const option = fields.consideredOptions[i];
			const text = doc.lines[child.heading].text;
			const start = text.indexOf(child.title, 3);
			slots[`options.${i}.heading`] = {
				kind: "span",
				start: pos(child.heading, start),
				end: pos(child.heading, start + child.title.length),
			};
			const list = child.blocks.find(isList);
			const p = prose(list ? child.blocks.slice(0, child.blocks.indexOf(list)) : child.blocks);
			if (p) {
				slots[`options.${i}.description`] = p.slot;
				option.description = p.text;
			}
			if (list) {
				slots[`options.${i}.args`] = listSlot(list);
				option.args = list.items.map((it) => parseArg(itemText(it.text)));
			}
		}
	}

	sections.sort((a, b) => a.heading - b.heading);
	return { fields, slots, sections, chosenOptionSource, optionsShape, outcomeShape, warnings };
}
