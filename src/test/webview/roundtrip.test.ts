/**
 * @jest-environment node
 *
 * Opening an ADR in the editor and saving it without edits leaves the file as it was, on both
 * pages and after switching between them (audit 2026-12; was the harness's roundtrip.mjs).
 */
jest.mock("vscode", () => require("../host/vscode-mock"), { virtual: true });
import { describeInBrowser } from "./bridge";
import * as A from "./fixtures";
import { addAdrs, fileText, openAdr, postedSince, shown, useWebview } from "./setup";
import { state } from "../host/vscode-mock";

/** One ADR of each shape the editor handles differently, each also with CRLF line endings. */
const LF_SHAPES: Record<string, string> = {
	"0001-madr4.md": A.MADR4,
	"0002-madr4-tc-yaml-styles.md": A.MADR4_TC,
	"0003-madr3.md": A.MADR3,
	"0004-madr2.md": A.MADR2,
	"0005-grouped-options.md": A.GROUPED,
	"0006-known-tech-debt.md": A.TECH_DEBT,
	"0007-hard-wrapped.md": A.HARD_WRAPPED,
	"0008-fences-and-comments.md": A.FENCES,
	"0009-bold-lead-in.md": A.BOLD_LEAD_IN,
	"0010-sample.md": A.SAMPLE,
	"0011-yaml-errors.md": A.YAML_ERRORS,
	"0012-prose-consequences.md": A.PROSE_CONSEQUENCES,
};
const SHAPES: Record<string, string> = {
	...LF_SHAPES,
	...Object.fromEntries(Object.entries(LF_SHAPES).map(([name, text]) => [name.replace(/\.md$/, "-crlf.md"), A.crlf(text)])),
};

const SAVE = { "view-basic": "#save-button", "view-professional": "#createButton" };

describeInBrowser("saving without edits", () => {
	const session = useWebview();

	async function saveUnchanged(page: "view-basic" | "view-professional", name: string) {
		const { bridge } = session;
		expect(await bridge.disabled(SAVE[page])).toBe(false);
		const from = state.posted.length;
		await bridge.click(SAVE[page]);
		await bridge.until(`a save on ${page}`, () => postedSince(from).includes("saveSuccessful"));
		expect(fileText(name)).toBe(SHAPES[name]);
	}
	async function switchTo(page: "view-basic" | "view-professional") {
		const from = state.posted.length;
		await session.bridge.click("#toggle-container .toggle");
		await session.bridge.until(`the switch to ${page}`, () => postedSince(from).includes("fetchAdrValues"));
		expect(await session.bridge.count(SAVE[page])).toBe(1);
	}

	// Both pages, each opened from the file and reached by switching (their data comes different ways).
	test.each(Object.keys(SHAPES))("%s: basic, switched to professional and back, then professional", async (name) => {
		addAdrs({ [name]: SHAPES[name] });
		session.viewMode = "view-basic";
		await openAdr(session, name);
		await saveUnchanged("view-basic", name);
		await switchTo("view-professional");
		await saveUnchanged("view-professional", name);
		await switchTo("view-basic");
		await saveUnchanged("view-basic", name);

		session.viewMode = "view-professional";
		await openAdr(session, name);
		await saveUnchanged("view-professional", name);

		expect(shown()).toEqual([]);
		expect(session.bridge.problems).toEqual([]);
	});
});
