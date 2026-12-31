/**
 * What the reader produces: the ADR's fields, plus a "slot" for each field that records
 * exactly where in the file its text lives, so the writer (step 4) can rewrite only that.
 */
import type { Position } from "./edits";
import type { Frontmatter } from "./frontmatter";
import type { Range, ScannedDoc } from "./scan";

export type ArgKind = "good" | "neutral" | "bad" | "plain";

/** One bullet of a consequences list or an option's pros and cons, in file order. */
export interface Arg {
	kind: ArgKind;
	/** Word after a slash in the prefix, e.g. "deferred" in `Bad/deferred, because …`. */
	qualifier?: string;
	text: string;
}

export interface OptionFields {
	/** The Considered Options item, as written (may include ` — description`). */
	title: string;
	/** Text of the option's `###` section in Pros and Cons, before its argument list. */
	description: string;
	args: Arg[];
}

/** TC annotation as written: plain strings, because the taxonomy is configurable. */
export interface TcFields {
	benefit: string;
	category: string;
	conditions: string;
	signals: string[];
	signalsNote: string;
	confidence: number | null;
	status: string;
	related: string[];
}

export interface AdrFields {
	title: string;
	status: string;
	date: string;
	decisionMakers: string[];
	consulted: string[];
	informed: string[];
	contextAndProblemStatement: string;
	decisionDrivers: string[];
	consideredOptions: OptionFields[];
	/** Text of a free-form Considered Options section (grouped options, prose); "" when it is a plain list. */
	consideredOptionsText: string;
	decisionOutcome: {
		chosenOption: string;
		explanation: string;
		consequences: Arg[];
		/** Text of a Consequences section written as prose instead of a list; "" otherwise. Edited as text. */
		consequencesText: string;
		confirmation: string;
	};
	moreInformation: string;
	knownTechDebt: string[];
	links: string[];
	tc: TcFields | null;
}

/**
 * Where a field lives:
 * - `span`: characters from `start` to `end` (may cover several lines or begin mid-line).
 * - `list`: a list block; `items[i]` is the line range of item i (original wrapping included).
 * - `yaml`: a frontmatter key, edited through `frontmatterEdits`.
 */
export type Slot =
	| { kind: "span"; start: Position; end: Position }
	| { kind: "list"; range: Range; items: Range[] }
	| { kind: "yaml"; key: string };

/**
 * Slot names: `title`, `context`, `drivers`, `options`, `outcome.chosen`, `outcome.separator` (closing quote
 * and `, because` between the name and the explanation), `outcome.explanation`,
 * `outcome.consequences`, `outcome.confirmation`, `options.<i>.heading`, `options.<i>.description`,
 * `options.<i>.args`, `moreInformation`, `knownTechDebt`, `links`, `yaml.<key>`.
 * Older formats add `outcome.consequences.good|neutral|bad` (MADR 2's Positive/Neutral/Negative
 * Consequences lists), `outcome.consequencesText`, `meta.<field>` (the value of a MADR 2
 * `* Status:` bullet or of Nygard's Status section and `Date:` line) and `technicalStory` (MADR 2's `Technical Story:` paragraph).
 */
export type Slots = Record<string, Slot>;

export type Role =
	| "context"
	| "drivers"
	| "options"
	| "outcome"
	| "consequences"
	| "positiveConsequences"
	| "neutralConsequences"
	| "negativeConsequences"
	| "confirmation"
	| "status"
	| "prosCons"
	| "option"
	| "moreInformation"
	| "knownTechDebt"
	| "links";

/** A heading the reader looked at; `role: null` means unrecognised, which is never rewritten. */
export interface SectionInfo {
	role: Role | null;
	level: number;
	title: string;
	heading: number;
	range: Range;
}

/** What a reader warning is about: the linter's diagnostic code, which quick fixes go by. */
export type ReadWarningCode =
	| "adr-no-title"
	| "adr-section-outside-title"
	| "adr-duplicate-section"
	| "adr-section-ignored"
	| "adr-not-a-list"
	| "adr-chosen-option-unknown"
	| "adr-pros-and-cons-unmatched"
	| "adr-both-deciders-keys"
	| "adr-frontmatter-read-only";

export interface ReadWarning {
	code: ReadWarningCode;
	message: string;
	line?: number;
}

/** Which format a file is written in, as shown to the user. The writer goes by `AdrTraits`. */
export type AdrFormat = "madr4" | "madr3" | "madr2" | "nygard";

/**
 * How a file keeps the things older formats did differently. Independent of each other,
 * because real files mix them (Jekyll frontmatter with MADR 2 Positive/Negative sections).
 */
export interface AdrTraits {
	/** `frontmatter` (MADR 3/4), `bullets` (MADR 2's `* Status:` list under the title) or `sections` (Nygard). */
	metadata: "frontmatter" | "bullets" | "sections";
	/** `prefixed`: one `### Consequences` list of `Good, because …`; `split`: MADR 2's Positive/Negative sections. */
	consequences: "prefixed" | "split";
	/** The frontmatter key for decision makers: MADR 3 called it `deciders`. */
	decidersKey: "decision-makers" | "deciders";
}

export interface ParsedAdr {
	doc: ScannedDoc;
	frontmatter: Frontmatter;
	format: AdrFormat;
	traits: AdrTraits;
	fields: AdrFields;
	slots: Slots;
	sections: SectionInfo[];
	/** `explicit`: a `Chosen option:` line exists. `none`: the outcome is free-form text. */
	chosenOptionSource: "explicit" | "none";
	/** `freeform`: Considered Options isn't one plain list, so it's edited as text. */
	optionsShape: "list" | "freeform";
	/** `freeform`: no `Chosen option:` line; the whole outcome body is the explanation. */
	outcomeShape: "standard" | "freeform";
	warnings: ReadWarning[];
}
