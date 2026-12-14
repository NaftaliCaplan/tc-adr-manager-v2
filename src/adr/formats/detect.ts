/**
 * Which ADR format a file is written in. Step 3 reads every format with the MADR 4 rules
 * (MADR 2 and Nygard share most headings); Phase 3 adds their own metadata and editing rules.
 */
import type { AdrFormat } from "../model";
import type { ScannedDoc, Section } from "../scan";

export function detectFormat(doc: ScannedDoc): AdrFormat {
	const h1 = doc.sections.find((s) => s.level === 1);
	const top = h1 ? h1.children : doc.sections;
	const h2 = top.filter((s) => s.level === 2).map((s) => s.title.trim().toLowerCase());
	if (h2.includes("status") && h2.includes("decision") && !h2.some((t) => t.startsWith("considered options"))) {
		return "nygard";
	}
	// MADR 2.x keeps metadata as `* Status: …` bullets under the title instead of frontmatter.
	const titleBlocks = h1 ? h1.blocks : doc.preamble;
	const metadataBullets = titleBlocks.some(
		(b) => b.kind === "list" && b.items.some((i) => /^(status|deciders|date)[ \t]*:/i.test(i.text))
	);
	const all: Section[] = [];
	const walk = (s: Section) => (all.push(s), s.children.forEach(walk));
	doc.sections.forEach(walk);
	const positiveNegative = all.some((s) => s.level === 3 && /^(positive|negative) consequences\b/i.test(s.title));
	return metadataBullets || positiveNegative ? "madr2" : "madr4";
}
