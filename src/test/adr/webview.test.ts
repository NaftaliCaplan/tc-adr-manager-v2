/**
 * @jest-environment node
 */
import { copyField, differingFields } from "../../adr/compare";
import { Arg } from "../../adr/model";
import { matchOption } from "../../adr/normalise";
import { readAdr } from "../../adr/read";
import { pickOption } from "../../adr/selection";
import { clearWebviewTc, webviewTcHasContent } from "../../adr/webview-tc";
import { fileInfo, fromWebview, isDetailed, mergeArgs, shownAfterSave, toWebview, WebviewAdr, webviewEdits } from "../../adr/webview";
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
		// So a change to the file reloads the editor silently, rather than showing the banner
		expect(webviewEdits(webviewSave(toWebview(baseline, "/x.md")), baseline)).toEqual([]);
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
		const r = saveThroughWebview(text, (w) => (w.decisionMakers = "Sam, Alex"));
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
		const c = saveThroughWebview(text, (w) => w.decisionOutcome.consequences.bad.push("b2"));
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
		// Consequences written as text are only shown in the professional editor.
		const prose = lines("# T", "", "## Decision Outcome", "", "x", "", "### Consequences", "", "It gets faster.");
		expect(isDetailed(readAdr(prose).fields)).toBe(true);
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
		expect(toWebview(parsed.fields, "/x.md", fileInfo(parsed)).frontmatterProblems).toEqual(
			parsed.frontmatter.problems
		);
	});
});

describe("older formats in the editor", () => {
	const file = (id: string) => CORPUS.find((f) => f.id === id)!.lf;

	test("the editor is told the file's format", () => {
		const shownAs = (id: string) => {
			const parsed = readAdr(file(id));
			return toWebview(parsed.fields, "/x.md", fileInfo(parsed)).format;
		};
		expect(shownAs("patterns/madr2-metadata-bullets.md")).toBe("madr2");
		expect(shownAs("patterns/madr3-deciders.md")).toBe("madr3");
		expect(shownAs("patterns/nygard.md")).toBe("nygard");
		expect(shownAs("patterns/consequence-mix.md")).toBe("madr4");
	});

	test("Nygard consequence bullets reach the editor as text", () => {
		const shown = toWebview(readAdr(file("patterns/nygard-superseded.md")).fields, "/x.md");
		expect(shown.decisionOutcome.unlabelledConsequences).toHaveLength(2);
		expect(shown.decisionOutcome.unlabelledConsequences.every((t) => t.length > 0)).toBe(true);
	});

	test("Consequences written as text are edited through the editor", () => {
		const prose = lines("# T", "", "## Decision Outcome", "", "x", "", "### Consequences", "", "It gets faster.");
		expect(toWebview(readAdr(prose).fields, "/x.md").decisionOutcome.consequencesText).toBe("It gets faster.");
		const result = saveThroughWebview(prose, (w) => (w.decisionOutcome.consequencesText = "It gets slower."));
		expect(result.written).toEqual(["consequencesText"]);
		expect(result.text).toBe(prose.replace("faster", "slower"));
	});

	test("MADR 2 edits made in the editor are saved in MADR 2 style", () => {
		const text = file("patterns/madr2-metadata-bullets.md");
		const result = saveThroughWebview(text, (w) => {
			w.status = "deprecated";
			w.decisionOutcome.consequences.bad.push("one more file format to support");
		});
		expect(result.unsupported).toEqual([]);
		expect(result.text).toContain("* Status: deprecated");
		expect(result.text).toMatch(/### Negative Consequences\n\n(\* .*\n)*\* one more file format to support\n/);
		expect(result.text.startsWith("---")).toBe(false);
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
		expect(shown.decisionOutcome.consequences.neutral).toEqual([
			"the search index must be rebuilt after notes change outside the app",
		]);
		expect(shown.decisionOutcome.unlabelledConsequences).toHaveLength(1);
	});

	test("editing a Neutral consequence changes only that bullet; the unlabelled one stays", () => {
		const text = file("patterns/consequence-mix.md");
		const result = saveThroughWebview(text, (w) => {
			w.decisionOutcome.consequences.neutral = ["the search index is rebuilt in the background"];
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
			w.decisionOutcome.consequences.neutral.push("notes keep their file names");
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

describe("webviewEdits: whether the editor has unsaved edits", () => {
	const text = CORPUS.find((f) => f.id === "patterns/known-tech-debt.md")!.lf;
	const edits = (change: (w: WebviewAdr) => void) => {
		const baseline = readAdr(text).fields;
		const shown = toWebview(baseline, "/x.md");
		change(shown);
		return webviewEdits(webviewSave(shown), baseline);
	};

	test("names each edited field", () => {
		expect(
			edits((w) => {
				w.status = "superseded";
				w.knownTechDebt.push("one more item");
			})
		).toEqual(["status", "knownTechDebt"]);
	});

	test("ignores what a save would ignore: blank list items, re-typed people", () => {
		expect(
			edits((w) => {
				w.knownTechDebt.push("  ");
				w.decisionDrivers.push("");
				w.decisionMakers = w.decisionMakers.split(",").map((p) => ` ${p.trim()} `).join(",");
			})
		).toEqual([]);
	});

	test("removing the TC annotation is an edit", () => {
		expect(edits((w) => clearWebviewTc(w.tc!))).toEqual(["tc"]);
	});

	test("agrees with what saving writes", () => {
		const baseline = readAdr(text).fields;
		const shown = toWebview(baseline, "/x.md");
		shown.contextAndProblemStatement += " More context.";
		shown.decisionOutcome.consequences.bad.push("Bad, but new");
		const sent = webviewSave(shown);
		expect(webviewEdits(sent, baseline)).toEqual(writeAdr(text, baseline, fromWebview(sent, baseline)).written);
	});
});

describe("shownAfterSave: the editor after saving while the file changed outside it", () => {
	const opened = CORPUS.find((f) => f.id === "patterns/known-tech-debt.md")!.lf;
	const baseline = readAdr(opened).fields;
	const outsideContext = "Changed in the text editor.";
	// The text editor replaced the Context section's text after the ADR was opened.
	const changedOutside = writeAdr(opened, baseline, { ...clone(baseline), contextAndProblemStatement: outsideContext } as never).text;

	/** The editor edits `change`, and saves into the changed file (opened as `baseline`). */
	function save(change: (w: WebviewAdr) => void) {
		const shownBefore = toWebview(baseline, "/x.md");
		change(shownBefore);
		const sent = webviewSave(shownBefore);
		const result = writeAdr(changedOutside, baseline, fromWebview(sent, baseline));
		const saved = readAdr(result.text).fields;
		const newBaseline = clone(saved);
		result.conflicts.forEach((f) => copyField(newBaseline, f, baseline));
		return { result, saved, newBaseline, shown: shownAfterSave(sent, baseline, saved, result.conflicts) };
	}

	test("the file's change shows after saving, and the next save doesn't write the old text back (F5 step 2)", () => {
		const { result, newBaseline, shown } = save((w) => (w.status = "superseded"));
		expect(result.written).toEqual(["status"]);
		expect(shown!.contextAndProblemStatement).toBe(outsideContext);
		expect(shown!.status).toBe("superseded");
		const again = writeAdr(result.text, newBaseline, fromWebview(webviewSave(toWebview(shown!, "/x.md")), newBaseline));
		expect(again.edits).toEqual([]);
	});

	test("a field skipped as a conflict keeps the editor's value, and still conflicts", () => {
		const editorContext = "Changed in the ADR Manager.";
		const { result, newBaseline, shown } = save((w) => {
			w.status = "superseded";
			w.contextAndProblemStatement = editorContext;
		});
		expect(result.conflicts).toEqual(["contextAndProblemStatement"]);
		// The only change outside the editor was the conflicting field, so the editor already shows the right values.
		expect(shown).toBeUndefined();
		const stillShown = toWebview(baseline, "/x.md");
		stillShown.status = "superseded";
		stillShown.contextAndProblemStatement = editorContext;
		const again = writeAdr(result.text, newBaseline, fromWebview(webviewSave(stillShown), newBaseline));
		expect(again.conflicts).toEqual(["contextAndProblemStatement"]);
		expect(again.edits).toEqual([]);
	});

	test("with a conflict, other fields changed outside the editor still show", () => {
		const outsideBoth = writeAdr(
			opened,
			baseline,
			{ ...clone(baseline), contextAndProblemStatement: outsideContext, decisionDrivers: ["a driver added outside"] } as never
		).text;
		const shownBefore = toWebview(baseline, "/x.md");
		shownBefore.contextAndProblemStatement = "Changed in the ADR Manager.";
		const sent = webviewSave(shownBefore);
		const result = writeAdr(outsideBoth, baseline, fromWebview(sent, baseline));
		const shown = shownAfterSave(sent, baseline, readAdr(result.text).fields, result.conflicts);
		expect(shown!.contextAndProblemStatement).toBe("Changed in the ADR Manager.");
		expect(shown!.decisionDrivers).toEqual(["a driver added outside"]);
	});

	test("nothing to refresh when the file wasn't changed outside the editor", () => {
		const shownBefore = toWebview(baseline, "/x.md");
		shownBefore.status = "superseded";
		shownBefore.knownTechDebt.push("");
		const sent = webviewSave(shownBefore);
		const saved = readAdr(writeAdr(opened, baseline, fromWebview(sent, baseline)).text).fields;
		expect(shownAfterSave(sent, baseline, saved, [])).toBeUndefined();
	});
});
