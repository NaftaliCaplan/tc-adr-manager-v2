/**
 * @jest-environment node
 *
 * Saving from the ADR editor while the user keeps working: answering a prompt late, opening
 * another ADR meanwhile, saving twice, and VS Code failing to write the file (audit 2026-12).
 */
jest.mock("vscode", () => require("./vscode-mock"), { virtual: true });
import { makeDoc, reset, state, Uri, workspace } from "./vscode-mock";
import { WebPanel } from "../../WebPanel";
import { UPGRADE_COMMAND, upgradeAdr } from "../../upgrade-command";
import { readAdr } from "../../adr/read";
import { fileInfo, toWebview } from "../../adr/webview";
import { webviewSave } from "../webview-save";

const adr = (title: string) =>
	`---\nstatus: accepted\n---\n\n# ${title}\n\n## Context and Problem Statement\n\nWhy.\n\n## Considered Options\n\n* A\n* B\n\n## Decision Outcome\n\nChosen option: "A", because ok.\n`;
const dir = "/ws/docs/decisions/";
const A = Uri.file(`${dir}0001-use-a.md`);
const B = Uri.file(`${dir}0002-use-b.md`);
const A2 = Uri.file(`${dir}0001-use-a2.md`);

/** The private state the tests look at. */
type PanelState = { _viewing?: { uri: Uri }; _saving: boolean };

let panel: WebPanel;
const viewing = () => (panel as unknown as PanelState)._viewing?.uri.path;
const saving = () => (panel as unknown as PanelState)._saving;

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
/** Waits up to 2 s for `done` (the panel's file check runs 250 ms after a change). */
async function until(what: string, done: () => boolean) {
	for (const deadline = Date.now() + 2000; !done() && Date.now() < deadline; ) {
		await tick();
	}
	if (!done()) {
		throw new Error(`timed out waiting for: ${what}`);
	}
}
const prompt = (start: string) => state.prompts.find((p) => p.msg.startsWith(start));
const waitForPrompt = async (start: string) => {
	await until(`a prompt "${start}…"`, () => prompt(start) !== undefined);
	return prompt(start)!;
};

/** What the editor sends to save `uri` with a new title. */
function save(uri: Uri, title: string) {
	const parsed = readAdr(state.docs.get(uri.toString()).text);
	const values = toWebview(parsed.fields, uri.path, fileInfo(parsed));
	const adr = { ...webviewSave({ ...values, title }), fullPath: uri.path };
	state.receive!({ command: "saveAdr", data: JSON.stringify({ adr }) });
}
const messagesSince = (count: number) => state.posted.slice(count).map((m) => m.command);

beforeEach(() => {
	reset();
	WebPanel.currentPanel = undefined;
	// The page commands as extension.ts registers them (without the Basic/Professional choice).
	state.commands.set("vscode-adr-manager.openViewAdrWebView", () => WebPanel.createOrShow(Uri.file("/ext"), "view-basic"));
	WebPanel.createOrShow(Uri.file("/ext"), "main");
	panel = WebPanel.currentPanel!;
	makeDoc(A, adr("Use A"));
	makeDoc(B, adr("Use B"));
});
afterEach(() => panel.dispose());

describe("the rename prompt", () => {
	test("waits outside the save, so file changes are watched and the editor is told at once", async () => {
		await panel.viewAdr(A);
		save(A, "Use A2");
		await waitForPrompt("The title changed");
		expect(saving()).toBe(false);
		expect(state.posted.find((m) => m.command === "saveSuccessful")?.newPath).toBe(A.path);
		expect(state.files.get(A.toString())).toContain("# Use A2");
	});

	test("answered Rename: the editor follows the file to its new name, without a missing-file banner", async () => {
		await panel.viewAdr(A);
		save(A, "Use A2");
		(await waitForPrompt("The title changed")).answer("Rename");
		await waitForPrompt("ADR saved");
		expect(state.files.has(A.toString())).toBe(false);
		expect(state.files.get(A2.toString())).toContain("# Use A2");
		expect(viewing()).toBe(A2.path);
		expect(state.posted.filter((m) => m.command === "saveSuccessful").pop()?.newPath).toBe(A2.path);
		await new Promise((resolve) => setTimeout(resolve, 300)); // past the file check's delay
		expect(state.posted.filter((m) => m.command === "fileStatus").map((m) => m.state)).not.toContain("missing");
	});

	test.each(["Rename", "Keep name"])("answered %s after opening another ADR: that ADR's editor is left alone", async (answer) => {
		await panel.viewAdr(A);
		save(A, "Use A2");
		const rename = await waitForPrompt("The title changed");
		await panel.viewAdr(B);
		const before = state.posted.length;
		rename.answer(answer);
		await waitForPrompt("ADR saved");
		expect(viewing()).toBe(B.path);
		expect(messagesSince(before)).not.toContain("saveSuccessful");
		expect(messagesSince(before)).not.toContain("fetchAdrValues");
		expect(state.files.has(A2.toString())).toBe(answer === "Rename");

		// B's editor still saves into B, and A is untouched.
		const a = state.files.get((answer === "Rename" ? A2 : A).toString());
		state.prompts.length = 0;
		state.config.renameOnTitleChange = "never";
		save(B, "Use B2");
		await waitForPrompt("ADR saved");
		expect(state.files.get(B.toString())).toContain("# Use B2");
		expect(state.files.get((answer === "Rename" ? A2 : A).toString())).toBe(a);
	});
});

test("a second save while one runs is refused, and the first one finishes", async () => {
	state.config.renameOnTitleChange = "never";
	await panel.viewAdr(A);
	state.docs.get(A.toString()).isDirty = true; // so the first save waits on the "unsaved changes" question
	save(A, "Use A2");
	const dirty = await waitForPrompt(`"0001-use-a.md" has unsaved changes`);
	save(A, "Use A3");
	await waitForPrompt("The ADR is still being saved");
	expect(saving()).toBe(true);
	dirty.answer("Save");
	await waitForPrompt("ADR saved");
	expect(saving()).toBe(false);
	expect(state.files.get(A.toString())).toContain("# Use A2");
});

describe("when VS Code can't write the file", () => {
	test("a save says so, and doesn't call it saved or rename the file", async () => {
		state.config.renameOnTitleChange = "always";
		state.saveResult = false;
		await panel.viewAdr(A);
		save(A, "Use A2");
		await waitForPrompt("ADR not written to disk");
		for (let i = 0; i < 20; i++) {
			await tick();
		}
		expect(prompt("ADR saved")).toBeUndefined();
		expect(state.files.get(A.toString())).toBe(adr("Use A"));
		expect(state.files.has(A2.toString())).toBe(false);
		expect(state.docs.get(A.toString()).text).toContain("# Use A2"); // kept in the open editor
	});

	test("an upgrade says so, and reports no upgrade", async () => {
		const nygard = "# 1. Use A\n\nDate: 2024-01-01\n\n## Status\n\nAccepted\n\n## Context\n\nWhy.\n\n## Decision\n\nWe use A.\n\n## Consequences\n\nIt works.\n";
		makeDoc(A, nygard);
		state.saveResult = false;
		const upgraded = upgradeAdr(A, async () => true);
		await waitForPrompt(`"0001-use-a.md" was upgraded in its editor, but VS Code couldn't save`);
		expect(await upgraded).toBe(false);
		expect(prompt(`"0001-use-a.md" is now in MADR 4.0`)).toBeUndefined();
		expect(state.files.get(A.toString())).toBe(nygard);
	});
});

test("after an upgrade that changes no field, the editor shows the new format and keeps its edits", async () => {
	// MADR 3 → 4 only renames `deciders`; a field change would reload the editor instead.
	const madr3 = adr("Use A").replace("status: accepted\n", "status: accepted\ndeciders: Ann\n");
	makeDoc(A, madr3);
	state.commands.set(UPGRADE_COMMAND, (uri: Uri) => upgradeAdr(uri, async () => true));
	await panel.viewAdr(A);
	state.receive!({ command: "upgradeAdr" });
	await until("the file check's format message", () => state.posted.some((m) => m.command === "fileInfo"));
	expect(state.files.get(A.toString())).toContain("decision-makers: Ann");
	expect(state.posted.find((m) => m.command === "fileInfo")).toEqual({ command: "fileInfo", format: "madr4", frontmatterProblems: [] });
	expect(messagesSince(0)).not.toContain("fetchAdrValues");
	expect(viewing()).toBe(A.path);
});

describe("Add ADR", () => {
	beforeEach(() => {
		workspace.workspaceFolders = [{ uri: Uri.file("/ws"), name: "ws", index: 0 }];
		state.commands.set("vscode-adr-manager.openMainWebView", () => WebPanel.createOrShow(Uri.file("/ext"), "main"));
		WebPanel.createOrShow(Uri.file("/ext"), "add-basic");
	});
	const create = (title: string) => {
		const values = toWebview(readAdr(adr(title)).fields, "");
		state.receive!({ command: "createBasicAdr", data: JSON.stringify(webviewSave({ ...values, title })) });
	};
	const decisions = () => [...state.files.keys()].filter((k) => k.includes("/docs/decisions/")).map((k) => k.slice(k.lastIndexOf("/") + 1));

	test("creating goes back to the overview, and a second Create sent meanwhile makes no copy", async () => {
		create("Use C");
		create("Use C");
		await waitForPrompt("ADR created");
		expect(decisions().sort()).toEqual(["0001-use-a.md", "0002-use-b.md", "0003-use-c.md"]);
		expect(state.files.get(Uri.file(`${dir}0003-use-c.md`).toString())).toContain("# Use C");
		expect((panel as unknown as { _page: string })._page).toBe("main");
	});
});
