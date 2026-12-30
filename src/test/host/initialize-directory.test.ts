/**
 * @jest-environment node
 *
 * "Initialize ADR Directory" adds the boilerplate files without overwriting any that exist (audit 2026-12).
 */
jest.mock("vscode", () => require("./vscode-mock"), { virtual: true });
import { reset, state, Uri, workspace } from "./vscode-mock";
import { initializeAdrDirectory } from "../../extension-functions";

const root = Uri.file("/ws");
const file = (name: string) => Uri.file(`/ws/docs/decisions/${name}`).toString();
const BOILERPLATE = ["0000-use-markdown-architectural-decision-records.md", "README.md", "adr-template.md"];

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function answer(start: string, item: string | undefined) {
	for (let i = 0; i < 100 && !state.prompts.some((p) => p.msg.startsWith(start)); i++) {
		await tick();
	}
	const prompt = state.prompts.find((p) => p.msg.startsWith(start));
	if (!prompt) {
		throw new Error(`no prompt "${start}…"; prompts: ${state.prompts.map((p) => p.msg).join(" | ")}`);
	}
	prompt.answer(item);
}

beforeEach(() => {
	reset();
	workspace.workspaceFolders = [{ uri: root, name: "ws", index: 0 }];
});

test("a new ADR Directory gets the three boilerplate files", async () => {
	const done = initializeAdrDirectory(root);
	await answer("ADR Directory initialized.", undefined);
	await done;
	for (const name of BOILERPLATE) {
		expect(state.files.get(file(name))).toBeTruthy();
	}
});

test("in an existing ADR Directory, files that already exist are kept as they are", async () => {
	state.files.set(file("README.md"), "our own README");
	state.files.set(file("0001-use-a.md"), "# Use A");
	const done = initializeAdrDirectory(root);
	await answer("The ADR Directory already exists.", "Yes");
	await answer("ADR Directory initialized. Kept the existing README.md.", undefined);
	await done;
	expect(state.files.get(file("README.md"))).toBe("our own README");
	expect(state.files.get(file("adr-template.md"))).toBeTruthy();
	expect(state.files.get(file(BOILERPLATE[0]))).toBeTruthy();
});

test("cancelling in an existing ADR Directory writes nothing", async () => {
	state.files.set(file("0001-use-a.md"), "# Use A");
	const done = initializeAdrDirectory(root);
	await answer("The ADR Directory already exists.", "Cancel");
	await done;
	expect([...state.files.keys()]).toEqual([file("0001-use-a.md")]);
});
