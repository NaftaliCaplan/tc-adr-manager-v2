/**
 * `readAdr(text)`: the one entry point for reading an ADR. Never rejects a file: anything it
 * can't map to a field stays in the file untouched and is reported as a warning or as an
 * unrecognised section.
 */
import { detectFormat } from "./formats/detect";
import { readMadr4Body } from "./formats/madr4";
import { readFrontmatter } from "./frontmatter";
import type { ParsedAdr, Slots, TcFields } from "./model";
import { scan } from "./scan";

const text = (v: unknown): string =>
	v === null || v === undefined ? "" : Array.isArray(v) ? v.map(String).join(", ") : String(v);

/** A list value; a single value becomes a one-item list and is never split on commas. */
const list = (v: unknown): string[] =>
	v === null || v === undefined ? [] : Array.isArray(v) ? v.map(String) : text(v) === "" ? [] : [text(v)];

const number = (v: unknown): number | null => {
	const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
	return Number.isFinite(n) ? n : null;
};

export function readAdr(source: string): ParsedAdr {
	const doc = scan(source);
	const frontmatter = readFrontmatter(doc);
	const body = readMadr4Body(doc);
	const data = frontmatter.data;

	const slots: Slots = { ...body.slots };
	for (const entry of frontmatter.entries) {
		slots[`yaml.${entry.key}`] = { kind: "yaml", key: entry.key };
	}
	const warnings = [...body.warnings];
	if (!frontmatter.editable) {
		warnings.unshift({ message: `The YAML frontmatter can't be edited safely: ${frontmatter.problems.join("; ")}`, line: 0 });
	}

	const tc: TcFields | null = Object.keys(data).some((k) => k.startsWith("tc-"))
		? {
				benefit: text(data["tc-benefit"]),
				category: text(data["tc-category"]),
				conditions: text(data["tc-conditions"]),
				signals: list(data["tc-signals"]),
				signalsNote: text(data["tc-signals-note"]),
				confidence: number(data["tc-confidence"]),
				status: text(data["tc-status"]),
				related: list(data["tc-related"]),
		  }
		: null;

	return {
		doc,
		frontmatter,
		format: detectFormat(doc),
		fields: {
			...body.fields,
			status: text(data.status),
			date: text(data.date),
			decisionMakers: list(data["decision-makers"]),
			consulted: list(data.consulted),
			informed: list(data.informed),
			tc,
		},
		slots,
		sections: body.sections,
		chosenOptionSource: body.chosenOptionSource,
		optionsShape: body.optionsShape,
		outcomeShape: body.outcomeShape,
		warnings,
	};
}
