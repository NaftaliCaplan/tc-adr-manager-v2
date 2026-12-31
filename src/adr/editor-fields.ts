/**
 * The ADR values the webview editor holds, in one place for both of its mixins
 * (web/mixins/adr-data.ts in the template components, web/mixins/save-adr.ts in the views):
 * the message shapes, how values that arrive are filled in, and what saving sends.
 * A field added here reaches both mixins; a field added to one shape but not handled is a
 * type error.
 *
 * Pure and dependency-free: the webview bundle imports it.
 */
import type { AdrFormat } from "./model";
import { splitPeople } from "./normalise";
import { ALL_REQUIRED, RequiredFields } from "./selection";
import { DEFAULT_CONFIDENCE, WebviewTc, webviewTcHasContent } from "./webview-tc";

/** Consequences as the editor lists them: `Good, because …`, `Neutral, because …`, `Bad, because …`. */
export interface ConsequenceLists {
	good: string[];
	neutral: string[];
	bad: string[];
}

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
	/** The file's format: `nygard` is shown read-only, `madr2`/`madr3` with a note that they're saved as such. */
	format: AdrFormat;
	title: string;
	date: string;
	status: string;
	/** People as one comma-separated string, as the editor shows them. */
	decisionMakers: string;
	consulted: string;
	informed: string;
	moreInformation: string;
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
		consequences: ConsequenceLists;
		/** Consequence bullets without a Good/Neutral/Bad label (all of Nygard's): shown, not editable, kept as written. */
		unlabelledConsequences: string[];
		/** Consequences written as prose ("" when they're a list): edited as text instead of the lists. */
		consequencesText: string;
		confirmation: string;
	};
	knownTechDebt: string[];
	links: string[];
	/** Left out when the ADR has no TC annotation. */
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
 * baseline value. `chosenOption` and `explanation` at the top level are an older form of
 * the ones in `decisionOutcome`, still read.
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
		consequences?: Partial<ConsequenceLists>;
		/** Consequences written as prose (when the ADR has no list). */
		consequencesText?: string;
		confirmation?: string;
	};
	moreInformation?: string;
	knownTechDebt?: string[];
	links?: string[];
	tc?: WebviewTc;
}

/** An option as the editor holds it: every argument list present. */
export type EditorOption = Required<WebviewOption>;

/** The values the editor holds: what `fetchAdrValues` carries, with nothing left out. */
export interface EditorFields extends Omit<WebviewAdr, "consideredOptions" | "tc"> {
	consideredOptions: EditorOption[];
	/** All empty when the ADR has no TC annotation (see webviewTcHasContent). */
	tc: WebviewTc;
}

/** People as the editor shows them, one comma-separated string, back to a list. */
export { splitPeople };

export function emptyTc(): WebviewTc {
	return { benefit: "", category: "", conditions: "", signals: { tags: [], note: "" }, confidence: DEFAULT_CONFIDENCE, status: "", related: [] };
}

const items = (list: string[] | undefined) => (list ?? []).filter((x) => x !== "");

/**
 * The editor's values for `adr` (sent by the extension, or by the editor's other component):
 * everything copied, gaps filled with empty values, and blank list items dropped.
 *
 * `tc` left out means the ADR has no TC annotation, so the TC block is emptied. It is never
 * kept from before: reloading a file whose annotation was removed must not bring it back.
 */
export function editorFields(adr: Partial<WebviewAdr>): EditorFields {
	const outcome = adr.decisionOutcome;
	const consideredOptions = (adr.consideredOptions ?? []).map((o) => ({
		title: o.title,
		description: o.description ?? "",
		pros: items(o.pros),
		neutral: items(o.neutral),
		cons: items(o.cons),
	}));
	const chosenOption = outcome?.chosenOption ?? "";
	const tc = adr.tc;
	return {
		yaml: adr.yaml ?? "",
		format: adr.format ?? "madr4",
		title: adr.title ?? "",
		date: adr.date ?? "",
		status: adr.status ?? "",
		decisionMakers: adr.decisionMakers ?? "",
		consulted: adr.consulted ?? "",
		informed: adr.informed ?? "",
		moreInformation: adr.moreInformation ?? "",
		contextAndProblemStatement: adr.contextAndProblemStatement ?? "",
		decisionDrivers: items(adr.decisionDrivers),
		consideredOptions,
		consideredOptionsText: adr.consideredOptionsText ?? "",
		optionsFreeform: adr.optionsFreeform ?? false,
		outcomeFreeform: adr.outcomeFreeform ?? false,
		decisionOutcome: {
			chosenOption,
			explanation: outcome?.explanation ?? "",
			consequences: {
				good: items(outcome?.consequences?.good),
				neutral: items(outcome?.consequences?.neutral),
				bad: items(outcome?.consequences?.bad),
			},
			unlabelledConsequences: items(outcome?.unlabelledConsequences),
			consequencesText: outcome?.consequencesText ?? "",
			confirmation: outcome?.confirmation ?? "",
		},
		knownTechDebt: items(adr.knownTechDebt),
		links: items(adr.links),
		tc: tc
			? {
					benefit: tc.benefit ?? "",
					category: tc.category ?? "",
					conditions: tc.conditions ?? "",
					signals: { tags: [...(tc.signals?.tags ?? [])], note: tc.signals?.note ?? "" },
					confidence: tc.confidence ?? DEFAULT_CONFIDENCE,
					status: tc.status ?? "",
					related: [...(tc.related ?? [])],
			  }
			: emptyTc(),
		fullPath: adr.fullPath ?? "",
		// Opening an ADR never changes what its `Chosen option:` line says: the extension says
		// which option it names (the reader's matching rule). A new ADR's chosen text is a title.
		chosenIndex: adr.chosenIndex ?? consideredOptions.findIndex((o) => o.title === chosenOption),
		required: { ...ALL_REQUIRED, ...adr.required },
		frontmatterProblems: [...(adr.frontmatterProblems ?? [])],
	};
}

/**
 * What saving or creating sends to the extension for the editor's values (read by fromWebview
 * in src/adr/webview.ts). A TC block without content is left out, so it adds no empty tc-* keys.
 */
export function savePayload(f: EditorFields): WebviewSave & { fullPath: string } {
	const outcome = f.decisionOutcome;
	return {
		title: f.title,
		date: f.date,
		status: f.status,
		decisionMakers: splitPeople(f.decisionMakers),
		consulted: splitPeople(f.consulted),
		informed: splitPeople(f.informed),
		contextAndProblemStatement: f.contextAndProblemStatement,
		decisionDrivers: f.decisionDrivers,
		consideredOptions: f.consideredOptions,
		consideredOptionsText: f.consideredOptionsText,
		decisionOutcome: {
			chosenOption: outcome.chosenOption,
			explanation: outcome.explanation,
			consequences: outcome.consequences,
			consequencesText: outcome.consequencesText,
			confirmation: outcome.confirmation,
		},
		moreInformation: f.moreInformation,
		knownTechDebt: f.knownTechDebt,
		links: f.links,
		tc: webviewTcHasContent(f.tc) ? f.tc : undefined,
		fullPath: f.fullPath,
	};
}
