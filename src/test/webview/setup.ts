/**
 * Shared setup for the webview tests: one browser per test file, and for each test a fresh
 * in-memory workspace with an ADR Manager panel. Each test file must also call
 * `jest.mock("vscode", () => require("../host/vscode-mock"), { virtual: true })` before its imports.
 */
import { makeDoc, reset, state, Uri, workspace } from "../host/vscode-mock";
import { WebPanel } from "../../WebPanel";
import { assertWebviewBuilt, browserPath, REPO, WebviewBridge } from "./bridge";

export const DIR = "/ws/docs/decisions/";
export const adrUri = (name: string) => Uri.file(DIR + name);

export interface Session {
	bridge: WebviewBridge;
	/** Which page "open an ADR" shows (the `adrManager.editorMode.viewAdrEditorMode` choice). */
	viewMode: "view-basic" | "view-professional";
}

/** Registers the hooks for the tests and returns their session. Call it inside `describeInBrowser`. */
export function useWebview(): Session {
	const session = { viewMode: "view-professional" } as Session;
	jest.setTimeout(60_000);
	beforeAll(async () => {
		if (browserPath) {
			assertWebviewBuilt();
			session.bridge = await WebviewBridge.start();
		}
	});
	afterAll(async () => {
		await session.bridge?.stop();
	});
	beforeEach(() => {
		reset();
		WebPanel.currentPanel = undefined;
		session.viewMode = "view-professional";
		session.bridge.attach();
		workspace.workspaceFolders = [{ uri: Uri.file("/ws"), name: "ws", index: 0 }];
		const ext = Uri.file(REPO);
		// The page commands as extension.ts registers them, with the editor mode fixed by the test.
		state.commands.set("vscode-adr-manager.openMainWebView", () => WebPanel.createOrShow(ext, "main"));
		state.commands.set("vscode-adr-manager.openAddAdrWebView", (page?: string) => WebPanel.createOrShow(ext, page ?? "add-basic"));
		state.commands.set("vscode-adr-manager.openViewAdrWebView", (_md: string, page?: string) =>
			WebPanel.createOrShow(ext, page || session.viewMode)
		);
	});
	afterEach(async () => {
		await session.bridge.idle();
		WebPanel.currentPanel?.dispose();
	});
	return session;
}

/** Puts the ADRs in the workspace (file name → text). */
export function addAdrs(files: Record<string, string>): void {
	for (const [name, text] of Object.entries(files)) {
		makeDoc(adrUri(name), text);
	}
}

/** Opens the ADR Manager on the overview page. */
export async function openOverview(session: Session): Promise<WebPanel> {
	WebPanel.createOrShow(Uri.file(REPO), "main");
	await session.bridge.until("the overview's list", () => state.posted.some((m) => m.command === "fetchAdrs"));
	return WebPanel.currentPanel!;
}

/** Opens the ADR in the editor, as clicking it in the overview does. */
export async function openAdr(session: Session, name: string): Promise<WebPanel> {
	const panel = WebPanel.currentPanel ?? (await openOverview(session));
	const from = state.posted.length;
	await panel.viewAdr(adrUri(name));
	await session.bridge.until(`${name} in the editor`, () => postedSince(from).includes("fetchAdrValues"));
	return panel;
}

/** The file's text in the workspace. */
export const fileText = (name: string) => state.files.get(adrUri(name).toString());

/** Messages the extension showed (information, warnings, errors), in order. */
export const shown = () => state.prompts.map((p) => p.msg);

/** The commands the extension posted to the page since `from`. */
export const postedSince = (from: number) => state.posted.slice(from).map((m) => m.command);

/** Answers the extension's message or input box that starts with `start`, once it is shown. */
export async function answer(session: Session, start: string, reply: string | undefined): Promise<void> {
	const find = () => state.prompts.find((p) => p.msg.startsWith(start));
	await session.bridge.until(`the message "${start}…"`, () => find() !== undefined);
	const prompt = find()!;
	state.prompts.splice(state.prompts.indexOf(prompt), 1);
	prompt.answer(reply);
	await session.bridge.idle();
}

/** Clicks Save on the page shown and waits until the extension has handled it. */
export async function save(session: Session): Promise<void> {
	const from = state.posted.length;
	await session.bridge.click("#createButton, #save-button");
	await session.bridge.until("the save", () => postedSince(from).includes("saveSuccessful"));
}
