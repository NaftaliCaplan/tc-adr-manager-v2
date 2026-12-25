/**
 * Which format a file is written in. `isNygard` picks the reader's role table before reading;
 * `formatOf` names the format afterwards from what the reader found (`AdrTraits`), which is
 * what the writer goes by.
 */
import type { AdrFormat, AdrTraits } from "../model";
import type { ScannedDoc } from "../scan";

/** Nygard: `## Status` and `## Decision` sections, and no MADR `## Considered Options`. */
export function isNygard(doc: ScannedDoc): boolean {
	const h1 = doc.sections.find((s) => s.level === 1);
	const top = h1 ? h1.children : doc.sections;
	const h2 = top.filter((s) => s.level === 2).map((s) => s.title.trim().toLowerCase());
	return h2.includes("status") && h2.includes("decision") && !h2.some((t) => t.startsWith("considered options"));
}

/**
 * The format's name, for the user. Mixed files are named after their oldest trait: Jekyll
 * frontmatter with Positive/Negative Consequences is MADR 2.
 */
export function formatOf(nygard: boolean, traits: AdrTraits): AdrFormat {
	if (nygard) {
		return "nygard";
	}
	if (traits.metadata === "bullets" || traits.consequences === "split") {
		return "madr2";
	}
	return traits.decidersKey === "deciders" ? "madr3" : "madr4";
}
