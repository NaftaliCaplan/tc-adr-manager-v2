/**
 * @jest-environment node
 */
import { editorFields, emptyTc, savePayload } from "../../adr/editor-fields";
import { readAdr } from "../../adr/read";
import { ALL_REQUIRED } from "../../adr/selection";
import { fromWebview, toWebview, webviewEdits } from "../../adr/webview";
import { createAdr } from "../../adr/write";

const lines = (...l: string[]) => l.join("\n") + "\n";

const WITH_TC = lines(
	"---",
	"status: accepted",
	"tc-benefit: Faster reviews",
	"tc-category: process",
	"---",
	"",
	"# Use one review checklist",
	"",
	"## Context and Problem Statement",
	"",
	"Reviews miss things.",
	"",
	"## Considered Options",
	"",
	"* Checklist",
	"* Nothing",
	"",
	"## Decision Outcome",
	"",
	'Chosen option: "Checklist", because it is cheap.'
);
const WITHOUT_TC = WITH_TC.replace("tc-benefit: Faster reviews\ntc-category: process\n", "");

describe("editorFields", () => {
	test("fills everything left out with empty values", () => {
		const f = editorFields({});
		expect(f.title).toBe("");
		expect(f.decisionDrivers).toEqual([]);
		expect(f.decisionOutcome.confirmation).toBe("");
		expect(f.tc).toEqual(emptyTc());
		expect(f.required).toEqual(ALL_REQUIRED);
		expect(f.chosenIndex).toBe(-1);
	});

	test("drops blank list items and fills each option's argument lists", () => {
		const f = editorFields({
			decisionDrivers: ["a", "", "b"],
			consideredOptions: [{ title: "X", description: "", pros: ["p", ""], cons: [] }],
			links: [""],
		});
		expect(f.decisionDrivers).toEqual(["a", "b"]);
		expect(f.consideredOptions).toEqual([{ title: "X", description: "", pros: ["p"], neutral: [], cons: [] }]);
		expect(f.links).toEqual([]);
	});

	test("without chosenIndex, the chosen option is the one with that title", () => {
		const options = [{ title: "A", description: "", pros: [], cons: [] }, { title: "B", description: "", pros: [], cons: [] }];
		expect(editorFields({ consideredOptions: options, decisionOutcome: { chosenOption: "B" } as never }).chosenIndex).toBe(1);
		expect(editorFields({ consideredOptions: options, decisionOutcome: { chosenOption: "B" } as never, chosenIndex: -1 }).chosenIndex).toBe(-1);
	});

	test("copies: editing the result leaves what was sent unchanged", () => {
		const sent = toWebview(readAdr(WITH_TC).fields, "/x.md");
		const f = editorFields(sent);
		f.consideredOptions[0].pros.push("new");
		f.tc.signals.tags.push("t");
		expect(sent.consideredOptions[0].pros).toEqual([]);
		expect(sent.tc?.signals.tags).toEqual([]);
	});
});

describe("reloading the editor", () => {
	// The file's TC block was removed outside the editor, and the editor (no unsaved edits) reloads.
	// Keeping the old TC block would make the next save write it back.
	test("a file without a TC annotation empties the editor's TC block", () => {
		const editor = editorFields(toWebview(readAdr(WITH_TC).fields, "/x.md"));
		const reloaded = readAdr(WITHOUT_TC).fields;
		Object.assign(editor, editorFields(toWebview(reloaded, "/x.md")));
		expect(editor.tc).toEqual(emptyTc());
		expect(webviewEdits(savePayload(editor), reloaded)).toEqual([]);
	});
});

describe("creating an ADR", () => {
	const create = (payload: object) => {
		const sent = JSON.parse(JSON.stringify(payload));
		return createAdr(fromWebview(sent, readAdr("").fields));
	};

	// Values typed in the professional editor, then the user switched to the basic one to create.
	test("from the basic editor keeps the values only the professional editor shows", () => {
		const f = editorFields({
			title: "Pick a queue",
			status: "proposed",
			contextAndProblemStatement: "We need one.",
			decisionDrivers: ["cost"],
			consideredOptions: [{ title: "Redis", description: "", pros: ["fast"], cons: [] }],
			decisionOutcome: {
				chosenOption: "Redis",
				explanation: "it is fast",
				positiveConsequences: ["fewer timeouts"],
				neutralConsequences: [],
				negativeConsequences: [],
				unlabelledConsequences: [],
				consequencesText: "",
				confirmation: "",
			},
		});
		const created = readAdr(create(savePayload(f))).fields;
		expect(created.status).toBe("proposed");
		expect(created.decisionDrivers).toEqual(["cost"]);
		expect(created.consideredOptions[0].args).toEqual([{ kind: "good", text: "fast" }]);
		expect(created.decisionOutcome.consequences).toEqual([{ kind: "good", text: "fewer timeouts" }]);
	});

	// The basic editor used to send only its own fields, with the chosen option at the top level.
	test("from basic values only, makes the same file as the old basic payload", () => {
		const f = editorFields({
			title: "Pick a queue",
			contextAndProblemStatement: "We need one.",
			consideredOptions: [
				{ title: "Redis", description: "", pros: [], cons: [] },
				{ title: "Kafka", description: "", pros: [], cons: [] },
			],
			decisionOutcome: { chosenOption: "Redis", explanation: "it is simple" } as never,
		});
		const old = {
			title: f.title,
			contextAndProblemStatement: f.contextAndProblemStatement,
			consideredOptions: f.consideredOptions,
			chosenOption: "Redis",
			explanation: "it is simple",
		};
		expect(create(savePayload(f))).toBe(create(old));
	});
});
