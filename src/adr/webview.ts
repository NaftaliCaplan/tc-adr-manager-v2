/**
 * Translation between the reader's fields and the shapes the webview editor uses.
 *
 * The webview still speaks the field names of the old model: people as one comma-separated
 * string, an option's arguments and the consequences as separate Good / Neutral / Bad lists,
 * More Information as `technicalStory`, and the old TC object.
 * Those shapes hold less than an ADR does (argument order, qualifiers, unlabelled bullets,
 * names containing commas), so saving maps the editor's values back onto the
 * baseline: whatever the editor can't show is carried over from it, unchanged. The webview
 * always sends `tc`; `undefined` is how it says "no TC content".
 *
 * Invariant: `fromWebview(toWebview(f), f)` equals `f`; opening and saving without edits
 * changes nothing.
 */
import type { AdrFields, Arg, ArgKind, ParsedAdr, TcFields } from "./model";
import { copyField } from "./compare";
import { matchOption, sameText } from "./normalise";
import type { RequiredFields } from "./selection";
import { DEFAULT_CONFIDENCE, WebviewTc, webviewTcHasContent } from "./webview-tc";

export type { WebviewTc } from "./webview-tc";
import { editedFields, IncomingFields, IncomingOption, optionIdentity } from "./write";


export interface WebviewOption {
	title: string;
	description: string;
	pros: string[];
	neutral?: string[];
	cons: string[];
}

/** What the webview's `fetchAdrValues` message carries. */
export interface WebviewAdr {
	yaml: string;
	title: string;
	date: string;
	status: string;
	deciders: string;
	consulted: string;
	informed: string;
	technicalStory: string;
	contextAndProblemStatement: string;
	decisionDrivers: string[];
	consideredOptions: WebviewOption[];
	/** The Considered Options section as text, when it isn't one plain list ("" otherwise). */
	consideredOptionsText: string;
	/** Considered Options is edited as text (grouped options, prose) instead of option cards. */
	optionsFreeform: boolean;
	/** The file has no `Chosen option:` line: the outcome is edited as one block of text. */
	outcomeFreeform: boolean;
	decisionOutcome: {
		chosenOption: string;
		explanation: string;
		positiveConsequences: string[];
		neutralConsequences: string[];
		negativeConsequences: string[];
		/** Consequence bullets without a Good/Neutral/Bad label: not editable here, kept as written. */
		unlabelledConsequences: number;
		confirmation: string;
	};
	knownTechDebt: string[];
	links: string[];
	tc?: WebviewTc;
	fullPath: string;
	/** The option the `Chosen option:` line names (the reader's matching rule), or -1. */
	chosenIndex: number;
	/** Fields the editor requires before saving: the ones this file has. */
	required: RequiredFields;
	/** Why the frontmatter can't be edited (YAML errors); empty when it can. */
	frontmatterProblems: string[];
}

/**
 * What the webview sends to save or create an ADR. Fields it leaves out keep their
 * baseline value; the basic create form sends `chosenOption` and `explanation` at the top level.
 */
export interface WebviewSave {
	title?: string;
	date?: string;
	status?: string;
	decisionMakers?: string[];
	consulted?: string[];
	informed?: string[];
	contextAndProblemStatement?: string;
	decisionDrivers?: string[];
	consideredOptions?: WebviewOption[];
	consideredOptionsText?: string;
	chosenOption?: string;
	explanation?: string;
	decisionOutcome?: {
		chosenOption?: string;
		explanation?: string;
		consequences?: { good?: string[]; neutral?: string[]; bad?: string[] };
		confirmation?: string;
	};
	moreInformation?: string;
	knownTechDebt?: string[];
	links?: string[];
	tc?: WebviewTc;
}

/** One line in the ADR list. */
export interface AdrSummary {
	title: string;
	/** Why the frontmatter can't be edited (YAML errors); empty when it can. */
	frontmatterProblems: string[];
}

/** The ADR list's line for a file. */
export function summarise(parsed: ParsedAdr): AdrSummary {
	return { title: parsed.fields.title, frontmatterProblems: [...parsed.frontmatter.problems] };
}

const textsOf = (args: Arg[], kind: ArgKind) => args.filter((a) => a.kind === kind).map((a) => a.text);
const joinPeople = (people: string[]) => people.join(", ");
const splitPeople = (people: string) =>
	people
		.split(",")
		.map((p) => p.trim())
		.filter(Boolean);
const filled = (list: string[] | undefined) => list?.filter((x) => x.trim() !== "");

export function toWebviewTc(tc: TcFields): WebviewTc {
	return {
		benefit: tc.benefit,
		category: tc.category,
		conditions: tc.conditions,
		signals: { tags: [...tc.signals], note: tc.signalsNote },
		confidence: tc.confidence ?? DEFAULT_CONFIDENCE,
		status: tc.status || undefined,
		related: [...tc.related],
	};
}

export function toWebview(fields: AdrFields, fullPath: string, frontmatterProblems: string[] = []): WebviewAdr {
	const outcome = fields.decisionOutcome;
	const titles = fields.consideredOptions.map((o) => o.title);
	return {
		yaml: "",
		title: fields.title,
		date: fields.date,
		status: fields.status,
		deciders: joinPeople(fields.decisionMakers),
		consulted: joinPeople(fields.consulted),
		informed: joinPeople(fields.informed),
		technicalStory: fields.moreInformation,
		contextAndProblemStatement: fields.contextAndProblemStatement,
		decisionDrivers: [...fields.decisionDrivers],
		consideredOptions: fields.consideredOptions.map((o) => ({
			title: o.title,
			description: o.description,
			pros: textsOf(o.args, "good"),
			neutral: textsOf(o.args, "neutral"),
			cons: textsOf(o.args, "bad"),
		})),
		consideredOptionsText: fields.consideredOptionsText,
		optionsFreeform: fields.consideredOptionsText !== "",
		outcomeFreeform: outcome.chosenOption === "",
		decisionOutcome: {
			chosenOption: outcome.chosenOption,
			explanation: outcome.explanation,
			positiveConsequences: textsOf(outcome.consequences, "good"),
			neutralConsequences: textsOf(outcome.consequences, "neutral"),
			negativeConsequences: textsOf(outcome.consequences, "bad"),
			unlabelledConsequences: textsOf(outcome.consequences, "plain").length,
			confirmation: outcome.confirmation,
		},
		knownTechDebt: [...fields.knownTechDebt],
		links: [...fields.links],
		tc: fields.tc ? toWebviewTc(fields.tc) : undefined,
		fullPath,
		chosenIndex: outcome.chosenOption ? matchOption(outcome.chosenOption, titles) : -1,
		required: {
			title: fields.title.trim() !== "",
			contextAndProblemStatement: fields.contextAndProblemStatement.trim() !== "",
			consideredOptions: titles.length > 0,
			chosenOption: outcome.chosenOption.trim() !== "",
			explanation: outcome.explanation.trim() !== "",
		},
		frontmatterProblems: [...frontmatterProblems],
	};
}

/**
 * Folds the editor's per-kind argument lists back into the baseline's ordered arguments.
 * Each sent bullet is paired with a baseline bullet of its kind: the same text first, then an
 * edited bullet takes the place of one that's gone (keeping its qualifier). The kind's places
 * are filled in the order the editor sent (bullets can be dragged), surplus bullets go after
 * the last bullet of their kind (Good before Neutral before Bad when there is none yet), and
 * places left over are removed. Kinds the editor doesn't send, and plain bullets, stay as they are.
 */
export function mergeArgs(base: Arg[], sent: Partial<Record<Exclude<ArgKind, "plain">, string[]>>): Arg[] {
	const out: (Arg | null)[] = [...base];
	const added: Arg[] = [];
	for (const kind of ["good", "neutral", "bad"] as const) {
		const texts = filled(sent[kind]);
		if (!texts) {
			continue;
		}
		const places = base.flatMap((arg, i) => (arg.kind === kind ? [i] : []));
		const used = new Set<number>();
		const pairs = texts.map((t) => {
			const i = places.find((p) => !used.has(p) && sameText(base[p].text, t));
			if (i !== undefined) {
				used.add(i);
			}
			return i;
		});
		const free = places.filter((p) => !used.has(p));
		pairs.forEach((p, j) => {
			if (p === undefined && free.length > 0) {
				pairs[j] = free.shift();
				used.add(pairs[j]!);
			}
		});
		const args = texts.map((text, j) => {
			const p = pairs[j];
			return p === undefined ? { kind, text } : sameText(base[p].text, text) ? base[p] : { ...base[p], text };
		});
		const kept = places.filter((p) => used.has(p));
		places.forEach((p) => (out[p] = null));
		kept.forEach((p, j) => (out[p] = args[j]));
		added.push(...args.slice(kept.length));
	}
	const result = out.filter((a): a is Arg => a !== null);
	const rank = { good: 0, neutral: 1, bad: 2, plain: 3 };
	for (const arg of added) {
		const last = result.map((a) => a.kind).lastIndexOf(arg.kind);
		const later = result.findIndex((a) => a.kind !== "plain" && rank[a.kind] > rank[arg.kind]);
		result.splice(last !== -1 ? last + 1 : later !== -1 ? later : result.length, 0, arg);
	}
	return result;
}

function fromWebviewTc(sent: WebviewTc | undefined, baseline: TcFields | null): TcFields | null {
	if (!sent || !webviewTcHasContent(sent)) {
		// Emptied in the editor: no TC. A baseline the editor itself shows as empty stays as it is.
		return baseline && webviewTcHasContent(toWebviewTc(baseline)) ? null : baseline;
	}
	const unchangedDefault = baseline !== null && baseline.confidence === null && sent.confidence === DEFAULT_CONFIDENCE;
	return {
		benefit: sent.benefit ?? "",
		category: sent.category ?? "",
		conditions: sent.conditions ?? "",
		signals: filled(sent.signals?.tags) ?? [],
		signalsNote: sent.signals?.note ?? "",
		// The editor always shows a confidence; its default 3 doesn't add a missing key.
		confidence: unchangedDefault ? null : sent.confidence ?? null,
		status: sent.status ?? "",
		related: filled(sent.related) ?? [],
	};
}

/** People: a value that reads the same as the baseline once joined and split keeps the baseline list. */
function fromWebviewPeople(sent: string[] | undefined, baseline: string[]): string[] {
	if (sent === undefined) {
		return baseline;
	}
	const roundTrip = splitPeople(joinPeople(baseline));
	const same = sent.length === roundTrip.length && sent.every((p, i) => sameText(p, roundTrip[i]));
	return same ? baseline : filled(sent) ?? [];
}

export function fromWebview(sent: WebviewSave, baseline: AdrFields): IncomingFields {
	const outcome = baseline.decisionOutcome;
	const options: IncomingOption[] = sent.consideredOptions
		? optionsFromWebview(sent.consideredOptions, baseline)
		: baseline.consideredOptions.map((o, from) => ({ ...o, from }));
	return {
		...baseline,
		title: sent.title ?? baseline.title,
		status: sent.status ?? baseline.status,
		date: sent.date ?? baseline.date,
		decisionMakers: fromWebviewPeople(sent.decisionMakers, baseline.decisionMakers),
		consulted: fromWebviewPeople(sent.consulted, baseline.consulted),
		informed: fromWebviewPeople(sent.informed, baseline.informed),
		contextAndProblemStatement: sent.contextAndProblemStatement ?? baseline.contextAndProblemStatement,
		decisionDrivers: filled(sent.decisionDrivers) ?? baseline.decisionDrivers,
		consideredOptions: options,
		consideredOptionsText: sent.consideredOptionsText ?? baseline.consideredOptionsText,
		decisionOutcome: {
			chosenOption: sent.decisionOutcome?.chosenOption ?? sent.chosenOption ?? outcome.chosenOption,
			explanation: sent.decisionOutcome?.explanation ?? sent.explanation ?? outcome.explanation,
			consequences: sent.decisionOutcome?.consequences
				? mergeArgs(outcome.consequences, sent.decisionOutcome.consequences)
				: outcome.consequences,
			confirmation: sent.decisionOutcome?.confirmation ?? outcome.confirmation,
		},
		moreInformation: sent.moreInformation ?? baseline.moreInformation,
		knownTechDebt: filled(sent.knownTechDebt) ?? baseline.knownTechDebt,
		links: filled(sent.links) ?? baseline.links,
		tc: fromWebviewTc(sent.tc, baseline.tc),
	};
}

/**
 * The fields the editor has changed since it was given `baseline` (what saving `sent` would try
 * to write). Empty means the editor has no unsaved edits.
 */
export function webviewEdits(sent: WebviewSave, baseline: AdrFields): string[] {
	return editedFields(baseline, fromWebview(sent, baseline));
}

/**
 * What the editor should show after saving `sent` (opened as `baseline`): the ADR as saved,
 * which includes changes made to the file outside the editor, except the `conflicts` (fields
 * not saved because both changed them), which keep the editor's values. Undefined if that is
 * already what the editor shows.
 *
 * Without this, the editor would go on showing the old values of fields changed outside it,
 * and its next save would write them back over those changes.
 */
export function shownAfterSave(sent: WebviewSave, baseline: AdrFields, saved: AdrFields, conflicts: string[]): AdrFields | undefined {
	const incoming = fromWebview(sent, baseline);
	const shown: AdrFields = JSON.parse(JSON.stringify(saved));
	conflicts.forEach((field) => copyField(shown, field, incoming as AdrFields));
	return editedFields(shown, incoming).length > 0 ? shown : undefined;
}

/** Options from the editor, each matched to its baseline option so hidden details carry over. */
function optionsFromWebview(sent: WebviewOption[], baseline: AdrFields): IncomingOption[] {
	const options: IncomingOption[] = sent.map((o) => ({ title: o.title, description: o.description ?? "", args: [] }));
	optionIdentity(baseline.consideredOptions, options).forEach((b, i) => {
		const base = b >= 0 ? baseline.consideredOptions[b] : undefined;
		options[i].args = mergeArgs(base?.args ?? [], { good: sent[i].pros, neutral: sent[i].neutral, bad: sent[i].cons });
		if (base) {
			options[i].from = b;
		}
	});
	return options;
}

/**
 * Whether the ADR uses anything beyond the basic form (title, context, options, chosen option
 * and explanation), so it opens in the professional editor.
 */
export function isDetailed(fields: AdrFields): boolean {
	const outcome = fields.decisionOutcome;
	return Boolean(
		fields.status ||
			fields.date ||
			fields.decisionMakers.length ||
			fields.consulted.length ||
			fields.informed.length ||
			fields.decisionDrivers.length ||
			fields.consideredOptions.some((o) => o.args.length) ||
			outcome.consequences.length ||
			outcome.confirmation ||
			fields.moreInformation ||
			fields.knownTechDebt.length ||
			fields.links.length
	);
}
