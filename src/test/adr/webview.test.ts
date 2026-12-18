/**
 * @jest-environment node
 */
import { differingFields } from "../../adr/compare";
import { Arg } from "../../adr/model";
import { matchOption } from "../../adr/normalise";
import { readAdr } from "../../adr/read";
import { pickOption } from "../../adr/selection";
import { clearWebviewTc, webviewTcHasContent } from "../../adr/webview-tc";
import { fromWebview, isDetailed, mergeArgs, toWebview, WebviewAdr } from "../../adr/webview";
import { writeAdr } from "../../adr/write";
import { publicCorpus, variant, VARIANTS } from "../corpus/corpus";
import { webviewSave } from "../webview-save";

const CORPUS = publicCorpus();
const lines = (...l: string[]) => l.join("\n") + "\n";
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Opens `text` in the webview, lets `change` edit the webview's values, and saves. */
function saveThroughWebview(text: string, change: (w: WebviewAdr) => void = () => undefined) {
	const baseline = readAdr(text).fields;
	const shown = toWebview(baseline, "/x.md");
	change(shown);
	return writeAdr(text, baseline, fromWebview(webviewSave(shown), baseline));
}

describe("opening and saving in the webview without edits", () => {
	test.each(CORPUS.flatMap((f) => VARIANTS.map((v) => [f.id, v, variant(f, v)] as const)))("%s (%s) changes nothing", (_, __, text) => {
		const baseline = readAdr(text).fields;
		expect(differingFields(baseline, fromWebview(webviewSave(toWebview(baseline, "/x.md")), baseline))).toEqual([]);
		expect(saveThroughWebview(text).edits).toEqual([]);
	});
});

describe("mergeArgs", () => {
	const good = (text: string): Arg => ({ kind: "good", text });
	const bad = (text: string, qualifier?: string): Arg => (qualifier ? { kind: "bad", qualifier, text } : { kind: "bad", text });
	const neutral = (text: string): Arg => ({ kind: "neutral", text });
	const plain = (text: string): Arg => ({ kind: "plain", text });
	const base = [good("g1"), neutral("n"), bad("b1", "deferred"), good("g2"), plain("p")];

	test("unchanged lists give back the baseline exactly", () => {
		expect(mergeArgs(base, { good: ["g1", "g2"], neutral: ["n"], bad: ["b1"] })).toEqual(base);
	});

	test("removing a bullet removes only it", () => {
		expect(mergeArgs(base, { good: ["g2"], bad: ["b1"] })).toEqual([neutral("n"), bad("b1", "deferred"), good("g2"), plain("p")]);
	});

	test("an edited bullet keeps its place and qualifier", () => {
		expect(mergeArgs(base, { good: ["g1", "g2"], bad: ["b1 edited"] })).toEqual([
			good("g1"),
			neutral("n"),
			bad("b1 edited", "deferred"),
			good("g2"),
			plain("p"),
		]);
	});

	test("a new bullet goes after the last of its kind", () => {
		expect(mergeArgs(base, { good: ["g1", "g2", "g3"], bad: ["b1", "b2"] })).toEqual([
			good("g1"),
			neutral("n"),
			bad("b1", "deferred"),
			bad("b2"),
			good("g2"),
			good("g3"),
			plain("p"),
		]);
	});

	test("the first bullet of a kind goes before later kinds", () => {
		expect(mergeArgs([bad("b"), plain("p")], { good: ["g"], bad: ["b"] })).toEqual([good("g"), bad("b"), plain("p")]);
		expect(mergeArgs([good("g")], { good: ["g"], bad: ["b"] })).toEqual([good("g"), bad("b")]);
		expect(mergeArgs([], { good: ["g"], neutral: [], bad: ["b", ""] })).toEqual([good("g"), bad("b")]);
	});

	test("a dragged order is kept within the kind; qualifiers travel with their bullet", () => {
		expect(mergeArgs(base, { good: ["g2", "g1"], bad: ["b1"] })).toEqual([
			good("g2"),
			neutral("n"),
			bad("b1", "deferred"),
			good("g1"),
			plain("p"),
		]);
		expect(mergeArgs([bad("x", "q"), bad("y")], { bad: ["y", "x"] })).toEqual([bad("y"), bad("x", "q")]);
	});

	test("a bullet inserted in the middle keeps the sent order", () => {
		expect(mergeArgs(base, { good: ["g1", "g3", "g2"] })).toEqual([
			good("g1"),
			neutral("n"),
			bad("b1", "deferred"),
			good("g3"),
			good("g2"),
			plain("p"),
		]);
	});

	test("kinds the editor doesn't send are kept", () => {
		expect(mergeArgs(base, { good: [] })).toEqual([neutral("n"), bad("b1", "deferred"), plain("p")]);
	});
});

describe("mapping details", () => {
	const text = lines(
		"---",
		"decision-makers: Sam (lead, backend)",
		"informed: [Ops, QA]",
		"tc-benefit: b",
		"tc-category: accuracy",
		"tc-conditions: c",
		"---",
		"",
		"# T",
		"",
		"## Considered Options",
		"",
		"* A",
		"* B",
		"",
		"## Decision Outcome",
		'Chosen option: "A", because ok.',
		"",
		"### Consequences",
		"",
		"* Good, because g",
		"* Neutral, because n",
		"* Bad/deferred, because b",
		"",
		"## Pros and Cons of the Options",
		"",
		"### A",
		"",
		"* Good, because a1",
		"* The cache is shared",
		"* Bad, because a2"
	);

	test("a name containing a comma survives when untouched; an edited field is split on commas", () => {
		expect(saveThroughWebview(text, (w) => (w.status = "accepted")).text).toContain("decision-makers: Sam (lead, backend)\n");
		const r = saveThroughWebview(text, (w) => (w.deciders = "Sam, Alex"));
		expect(r.text).toContain("decision-makers: [Sam, Alex]\n"); // flow style, like the file's other list
	});

	test("a missing confidence stays missing, a custom category is kept", () => {
		const r = saveThroughWebview(text, (w) => (w.tc!.benefit = "better"));
		expect(r.text).toContain("tc-benefit: better\ntc-category: accuracy\ntc-conditions: c\n---");
	});

	test("emptying every TC field removes the TC keys", () => {
		const r = saveThroughWebview(text, (w) => (w.tc = { benefit: "", category: "", conditions: "", signals: { tags: [] }, confidence: 3 }));
		expect(r.text).not.toContain("tc-");
	});

	test("a new pro goes after the existing pros; plain and neutral bullets stay", () => {
		const r = saveThroughWebview(text, (w) => w.consideredOptions[0].pros.push("a3"));
		expect(r.text).toContain("* Good, because a1\n* Good, because a3\n* The cache is shared\n* Bad, because a2");
		const c = saveThroughWebview(text, (w) => w.decisionOutcome.negativeConsequences.push("b2"));
		expect(c.text).toContain("* Neutral, because n\n* Bad/deferred, because b\n* Bad, because b2\n");
	});

	test("renaming an option in the webview carries its hidden bullets", () => {
		const r = saveThroughWebview(text, (w) => (w.consideredOptions[0].title = "A2"));
		expect(r.text).toContain("### A2\n\n* Good, because a1\n* The cache is shared\n");
		expect(r.text).toContain('Chosen option: "A2", because ok.');
	});

	test("isDetailed: anything beyond the basic form opens the professional editor", () => {
		expect(isDetailed(readAdr(lines("# T", "", "## Context and Problem Statement", "", "x")).fields)).toBe(false);
		expect(isDetailed(readAdr(text).fields)).toBe(true);
		expect(isDetailed(readAdr(lines("# T", "", "## Known Tech Debt", "", "* x")).fields)).toBe(true);
	});

	test("the result is a plain, writable field set", () => {
		const baseline = readAdr(text).fields;
		const incoming = fromWebview(webviewSave(toWebview(baseline, "/x.md")), baseline);
		expect(clone(incoming)).toEqual(incoming);
	});
});

describe("the chosen option when an ADR is opened", () => {
	const file = (id: string) => CORPUS.find((f) => f.id === id)!.lf;

	test.each(CORPUS.map((f) => [f.id, f.lf] as const))("%s: the reader's match, and the text as written", (_, text) => {
		const fields = readAdr(text).fields;
		const chosen = fields.decisionOutcome.chosenOption;
		const shown = toWebview(fields, "/x.md");
		expect(shown.chosenIndex).toBe(chosen ? matchOption(chosen, fields.consideredOptions.map((o) => o.title)) : -1);
		expect(shown.decisionOutcome.chosenOption).toBe(chosen);
		expect(shown.required.chosenOption).toBe(chosen.trim() !== "");
	});

	// The webview used to swap a short chosen name for the option's full title when it opened the
	// ADR (and again on any click inside the chosen option's card), so saving rewrote the line.
	test.each([
		["repo/0001-tc-annotations-stored-in-yaml-frontmatter.md", "YAML frontmatter"],
		["legacy/madr-01-use-markdown-architectural-decision-records.md", "MADR 2.1.2"],
	])("%s: a short chosen name survives opening, clicking its option, and saving", (id, name) => {
		const result = saveThroughWebview(file(id), (w) => {
			expect(w.decisionOutcome.chosenOption).toBe(name);
			expect(w.consideredOptions[w.chosenIndex].title).not.toBe(name);
			const titles = w.consideredOptions.map((o) => o.title);
			const sel = pickOption({ index: w.chosenIndex, chosen: w.decisionOutcome.chosenOption }, titles, w.chosenIndex);
			w.decisionOutcome.chosenOption = sel.chosen;
		});
		expect(result.edits).toEqual([]);
	});

	test("an ADR without a Chosen option line doesn't require one", () => {
		const shown = toWebview(readAdr(file("patterns/bold-lead-in-outcome.md")).fields, "/x.md");
		expect(shown.chosenIndex).toBe(-1);
		expect(shown.required).toMatchObject({ chosenOption: false, title: true, contextAndProblemStatement: true });
	});

	test("a Nygard ADR doesn't require Considered Options", () => {
		const shown = toWebview(readAdr(file("patterns/nygard.md")).fields, "/x.md");
		expect(shown.required.consideredOptions).toBe(false);
	});

	test("frontmatter problems are passed on", () => {
		const parsed = readAdr(lines("---", "status: [unclosed", "---", "", "# T"));
		expect(parsed.frontmatter.problems.length).toBeGreaterThan(0);
		expect(toWebview(parsed.fields, "/x.md", parsed.frontmatter.problems).frontmatterProblems).toEqual(
			parsed.frontmatter.problems
		);
	});
});

describe("sections edited as text", () => {
	const file = (id: string) => CORPUS.find((f) => f.id === id)!.lf;
	/** Lines of `after` that aren't in `before`, and the other way round. */
	const changedLines = (before: string, after: string) => {
		const a = before.split("\n");
		const b = after.split("\n");
		return { added: b.filter((l) => !a.includes(l)), removed: a.filter((l) => !b.includes(l)) };
	};

	test("grouped Considered Options are sent as text and only that text changes", () => {
		const text = file("patterns/grouped-options.md");
		const result = saveThroughWebview(text, (w) => {
			expect(w.optionsFreeform).toBe(true);
			expect(w.consideredOptionsText).toContain("**How to retry**");
			w.consideredOptionsText = w.consideredOptionsText.replace("Resumable chunked upload", "Resumable chunked upload (tus)");
		});
		expect(result.written).toEqual(["consideredOptionsText"]);
		expect(changedLines(text, result.text)).toEqual({
			added: ["* Resumable chunked upload (tus)"],
			removed: ["* Resumable chunked upload"],
		});
	});

	test("a plain options list isn't free-form", () => {
		const shown = toWebview(readAdr(file("repo/0001-tc-annotations-stored-in-yaml-frontmatter.md")).fields, "/x.md");
		expect(shown).toMatchObject({ optionsFreeform: false, consideredOptionsText: "", outcomeFreeform: false });
	});

	test("an outcome without a Chosen option line is edited as its text", () => {
		const text = file("patterns/bold-lead-in-outcome.md");
		const result = saveThroughWebview(text, (w) => {
			expect(w.outcomeFreeform).toBe(true);
			expect(w.decisionOutcome.explanation).toMatch(/^\*\*Storage\*\*/);
			w.decisionOutcome.explanation += "\n\nAdded paragraph.";
		});
		expect(result.written).toEqual(["explanation"]);
		expect(changedLines(text, result.text)).toEqual({ added: ["Added paragraph."], removed: [] });
	});

	test("picking an option for a free-form outcome adds a Chosen option line above the text", () => {
		const text = file("patterns/bold-lead-in-outcome.md");
		let picked = "";
		const result = saveThroughWebview(text, (w) => {
			picked = w.consideredOptions[1].title;
			w.decisionOutcome.chosenOption = picked;
		});
		expect(result.written).toEqual(["chosenOption"]);
		expect(changedLines(text, result.text)).toEqual({ added: [`Chosen option: "${picked}"`], removed: [] });
		const lines = result.text.split("\n");
		expect(lines[lines.indexOf(`Chosen option: "${picked}"`) + 2]).toMatch(/^\*\*Storage\*\*/);
	});
});

describe("Neutral consequences, Known Tech Debt and removing TC", () => {
	const file = (id: string) => CORPUS.find((f) => f.id === id)!.lf;
	const changedLines = (before: string, after: string) => {
		const a = before.split("\n");
		const b = after.split("\n");
		return { added: b.filter((l) => !a.includes(l)), removed: a.filter((l) => !b.includes(l)) };
	};

	test("Neutral consequences are shown, and unlabelled ones counted", () => {
		const shown = toWebview(readAdr(file("patterns/consequence-mix.md")).fields, "/x.md");
		expect(shown.decisionOutcome.neutralConsequences).toEqual([
			"the search index must be rebuilt after notes change outside the app",
		]);
		expect(shown.decisionOutcome.unlabelledConsequences).toBe(1);
	});

	test("editing a Neutral consequence changes only that bullet; the unlabelled one stays", () => {
		const text = file("patterns/consequence-mix.md");
		const result = saveThroughWebview(text, (w) => {
			w.decisionOutcome.neutralConsequences = ["the search index is rebuilt in the background"];
		});
		expect(result.written).toEqual(["consequences"]);
		expect(changedLines(text, result.text)).toEqual({
			added: ["* Neutral, because the search index is rebuilt in the background"],
			removed: ["* Neutral, because the search index must be rebuilt after notes change outside the app"],
		});
	});

	test("a new Neutral consequence goes after the existing Neutral one", () => {
		const text = file("patterns/consequence-mix.md");
		const result = saveThroughWebview(text, (w) => {
			w.decisionOutcome.neutralConsequences.push("notes keep their file names");
		});
		const lines = result.text.split("\n");
		const i = lines.indexOf("* Neutral, because notes keep their file names");
		expect(lines[i - 1]).toBe("* Neutral, because the search index must be rebuilt after notes change outside the app");
	});

	test("adding a Known Tech Debt item appends it to the existing section, whatever its heading", () => {
		const text = file("patterns/known-tech-debt.md");
		const result = saveThroughWebview(text, (w) => {
			expect(w.knownTechDebt).toHaveLength(3);
			w.knownTechDebt.push("Icons are still PNGs");
		});
		expect(result.written).toEqual(["knownTechDebt"]);
		expect(changedLines(text, result.text)).toEqual({ added: ["* Icons are still PNGs"], removed: [] });
	});

	test("an ADR without the section gets a new ## Known Tech Debt after its nearest earlier section", () => {
		// This file has More Information before Pros and Cons; the new section follows More Information.
		const text = file("patterns/consequence-mix.md");
		const result = saveThroughWebview(text, (w) => {
			w.knownTechDebt = ["The index format has no version number"];
		});
		const headings = result.text.split("\n").filter((l) => l.startsWith("## "));
		expect(headings.slice(-3)).toEqual([
			"## More Information",
			"## Known Tech Debt",
			"## Pros and Cons of the Options",
		]);
		expect(result.text).toContain("## Known Tech Debt\n\n* The index format has no version number\n");
	});

	test("emptying Known Tech Debt removes the section", () => {
		const text = file("patterns/known-tech-debt.md");
		const result = saveThroughWebview(text, (w) => {
			w.knownTechDebt = [];
		});
		expect(result.text).not.toContain("Known tech debt");
		expect(result.text).toContain("## Follow-up: on-device feedback (2026-05-22)");
	});

	test("Remove TC empties the block, and saving deletes every tc-* key", () => {
		const text = file("patterns/known-tech-debt.md");
		expect(text).toMatch(/^tc-/m);
		const result = saveThroughWebview(text, (w) => {
			expect(webviewTcHasContent(w.tc)).toBe(true);
			clearWebviewTc(w.tc!);
			expect(webviewTcHasContent(w.tc)).toBe(false);
		});
		expect(result.written).toEqual(["tc"]);
		expect(result.text).not.toMatch(/^tc-/m);
		expect(changedLines(text, result.text).added).toEqual([]);
	});
});

describe("webviewTcHasContent", () => {
	const empty = { benefit: "", category: "", conditions: "", signals: { tags: [] as string[] }, confidence: 3 };
	test("the default confidence alone isn't content", () => {
		expect(webviewTcHasContent(empty)).toBe(false);
		expect(webviewTcHasContent(undefined)).toBe(false);
	});
	test.each([
		["benefit", { benefit: "x" }],
		["category", { category: "modularity" }],
		["another confidence", { confidence: 4 }],
		["a signal", { signals: { tags: ["defect-reduction"] } }],
		["a signals note", { signals: { tags: [], note: "watch it" } }],
		["status", { status: "realised" }],
		["related", { related: ["ADR-0002"] }],
	])("%s is content", (_, change) => {
		expect(webviewTcHasContent({ ...empty, ...change })).toBe(true);
	});
});

