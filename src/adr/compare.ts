/**
 * Field-level equality, built on the shared normaliser. The writer uses it to decide which
 * fields changed (unchanged fields produce no edits) and to verify what it wrote.
 */
import type { AdrFields, Arg, OptionFields, TcFields } from "./model";
import { comparable, samePeople, sameText } from "./normalise";

export const sameList = (a: string[], b: string[]) =>
	a.length === b.length && a.every((x, i) => sameText(x, b[i]));

export const sameArg = (a: Arg, b: Arg) =>
	a.kind === b.kind && comparable(a.qualifier ?? "") === comparable(b.qualifier ?? "") && sameText(a.text, b.text);

export const sameArgs = (a: Arg[], b: Arg[]) => a.length === b.length && a.every((x, i) => sameArg(x, b[i]));

export const sameOption = (a: OptionFields, b: OptionFields) =>
	sameText(a.title, b.title) && sameText(a.description, b.description) && sameArgs(a.args, b.args);

export const sameOptions = (a: OptionFields[], b: OptionFields[]) =>
	a.length === b.length && a.every((x, i) => sameOption(x, b[i]));

export function sameTc(a: TcFields | null, b: TcFields | null): boolean {
	if (a === null || b === null) {
		return a === b;
	}
	return (
		sameText(a.benefit, b.benefit) &&
		sameText(a.category, b.category) &&
		sameText(a.conditions, b.conditions) &&
		sameList(a.signals, b.signals) &&
		sameText(a.signalsNote, b.signalsNote) &&
		a.confidence === b.confidence &&
		sameText(a.status, b.status) &&
		sameList(a.related, b.related)
	);
}

/** Every field the writer handles, with how to compare it. */
export const FIELD_CHECKS: [string, (a: AdrFields, b: AdrFields) => boolean][] = [
	["title", (a, b) => sameText(a.title, b.title)],
	["status", (a, b) => sameText(a.status, b.status)],
	["date", (a, b) => sameText(a.date, b.date)],
	["decisionMakers", (a, b) => samePeople(a.decisionMakers, b.decisionMakers)],
	["consulted", (a, b) => samePeople(a.consulted, b.consulted)],
	["informed", (a, b) => samePeople(a.informed, b.informed)],
	["contextAndProblemStatement", (a, b) => sameText(a.contextAndProblemStatement, b.contextAndProblemStatement)],
	["decisionDrivers", (a, b) => sameList(a.decisionDrivers, b.decisionDrivers)],
	["consideredOptions", (a, b) => sameOptions(a.consideredOptions, b.consideredOptions)],
	["consideredOptionsText", (a, b) => sameText(a.consideredOptionsText, b.consideredOptionsText)],
	["chosenOption", (a, b) => sameText(a.decisionOutcome.chosenOption, b.decisionOutcome.chosenOption)],
	["explanation", (a, b) => sameText(a.decisionOutcome.explanation, b.decisionOutcome.explanation)],
	["consequences", (a, b) => sameArgs(a.decisionOutcome.consequences, b.decisionOutcome.consequences)],
	["consequencesText", (a, b) => sameText(a.decisionOutcome.consequencesText, b.decisionOutcome.consequencesText)],
	["confirmation", (a, b) => sameText(a.decisionOutcome.confirmation, b.decisionOutcome.confirmation)],
	["moreInformation", (a, b) => sameText(a.moreInformation, b.moreInformation)],
	["knownTechDebt", (a, b) => sameList(a.knownTechDebt, b.knownTechDebt)],
	["links", (a, b) => sameList(a.links, b.links)],
	["tc", (a, b) => sameTc(a.tc, b.tc)],
];

/** How each field is named to the user (the section or key it is written to). */
export const FIELD_LABELS: Record<string, string> = {
	title: "Title",
	status: "Status",
	date: "Date",
	decisionMakers: "Decision makers",
	consulted: "Consulted",
	informed: "Informed",
	contextAndProblemStatement: "Context and Problem Statement",
	decisionDrivers: "Decision Drivers",
	consideredOptions: "Considered Options",
	consideredOptionsText: "Considered Options",
	chosenOption: "Chosen option",
	explanation: "Decision Outcome",
	consequences: "Consequences",
	consequencesText: "Consequences",
	confirmation: "Confirmation",
	moreInformation: "More Information",
	knownTechDebt: "Known Tech Debt",
	links: "Links",
	tc: "Technical Credit",
};

/** Names of the fields that differ between `a` and `b`. */
export function differingFields(a: AdrFields, b: AdrFields): string[] {
	return FIELD_CHECKS.filter(([, same]) => !same(a, b)).map(([name]) => name);
}

const OUTCOME_FIELDS = ["chosenOption", "explanation", "consequences", "consequencesText", "confirmation"] as const;
type OutcomeField = typeof OUTCOME_FIELDS[number];

/** Copies the field called `name` (a `FIELD_CHECKS` name) from `source` into `target`. */
export function copyField(target: AdrFields, name: string, source: AdrFields) {
	const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
	if ((OUTCOME_FIELDS as readonly string[]).includes(name)) {
		const key = name as OutcomeField;
		(target.decisionOutcome as Record<OutcomeField, unknown>)[key] = copy(source.decisionOutcome[key]);
	} else {
		(target as unknown as Record<string, unknown>)[name] = copy((source as unknown as Record<string, unknown>)[name]);
	}
}
