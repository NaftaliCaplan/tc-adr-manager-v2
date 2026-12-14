/**
 * Which section a heading is. Matching is loose (case-insensitive, start of the title,
 * anything after is allowed) because hand-written ADRs vary: `## Known tech debt / open items
 * (not addressed by this decision)` is the Known Tech Debt section.
 */
import type { Role } from "./model";

const SECTION_ROLES: [Role, RegExp][] = [
	["context", /^context( and problem statement)?\b/i],
	["drivers", /^decision drivers\b/i],
	["options", /^considered options\b/i],
	["outcome", /^decision outcome\b/i],
	["prosCons", /^pros and cons of the options\b/i],
	["moreInformation", /^more information\b/i],
	["knownTechDebt", /^known (tech(nical)? )?debt\b/i],
	["links", /^links\b/i],
];

const OUTCOME_ROLES: [Role, RegExp][] = [
	["consequences", /^consequences\b/i],
	["confirmation", /^confirmation\b/i],
];

const match = (table: [Role, RegExp][], title: string): Role | null =>
	table.find(([, re]) => re.test(title.trim()))?.[0] ?? null;

/** Role of a `##` section under the title. */
export const sectionRole = (title: string): Role | null => match(SECTION_ROLES, title);

/** Role of a `###` section under Decision Outcome. */
export const outcomeRole = (title: string): Role | null => match(OUTCOME_ROLES, title);
