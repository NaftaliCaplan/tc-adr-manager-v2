/**
 * `readAdr(text)`: the one entry point for reading an ADR. Never rejects a file: anything it
 * can't map to a field stays in the file untouched and is reported as a warning or as an
 * unrecognised section.
 */
import { readBody } from "./formats/body";
import { formatOf, isNygard } from "./formats/detect";
import { readFrontmatter } from "./frontmatter";
import type { AdrTraits, ParsedAdr, Slots, TcFields } from "./model";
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
	const nygard = isNygard(doc);
	const body = readBody(doc, nygard ? "nygard" : "madr");
	const data = frontmatter.data;
	const traits: AdrTraits = {
		metadata: body.metadataIn ?? "frontmatter",
		consequences: body.consequencesStyle,
		decidersKey: "decision-makers" in data || !("deciders" in data) ? "decision-makers" : "deciders",
	};

	const slots: Slots = { ...body.slots };
	for (const entry of frontmatter.entries) {
		slots[`yaml.${entry.key}`] = { kind: "yaml", key: entry.key };
	}
	const warnings = [...body.warnings];
	if ("decision-makers" in data && "deciders" in data) {
		warnings.push({ code: "adr-both-deciders-keys", message: "The frontmatter has both `decision-makers` and `deciders`; `deciders` is ignored", line: 0 });
	}
	if (!frontmatter.editable) {
		warnings.unshift({ code: "adr-frontmatter-read-only", message: `The YAML frontmatter can't be edited safely: ${frontmatter.problems.join("; ")}`, line: 0 });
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
		format: formatOf(nygard, traits),
		traits,
		fields: {
			...body.fields,
			// Metadata comes from one place: the body (MADR 2 bullets, Nygard) or the frontmatter.
			...(traits.metadata === "frontmatter"
				? {
						status: text(data.status),
						date: text(data.date),
						decisionMakers: list(data[traits.decidersKey]),
						consulted: list(data.consulted),
						informed: list(data.informed),
				  }
				: {
						status: body.metadata.status ?? "",
						date: body.metadata.date ?? "",
						decisionMakers: body.metadata.decisionMakers ?? [],
						consulted: body.metadata.consulted ?? [],
						informed: body.metadata.informed ?? [],
				  }),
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
