/**
 * Runs inside the VS Code instance started by `run.ts`. VS Code calls `run()` and treats a
 * rejected promise as a failed test run, so no test framework is needed. Opens every ADR, then
 * runs the save checks in `save.ts`.
 */
import * as vscode from "vscode";
import { runSaveTests, SaveApi } from "./save";

const EXTENSION_ID = "NaftaliCaplan.tc-adr-manager";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function run(): Promise<void> {
	const extension = vscode.extensions.getExtension(EXTENSION_ID);
	if (!extension) {
		throw new Error(`${EXTENSION_ID} is not loaded`);
	}
	await extension.activate();

	const adrs = await vscode.workspace.findFiles("docs/decisions/*.md");
	if (adrs.length < 20) {
		throw new Error(`expected the copied ADR corpus, found ${adrs.length} files`);
	}

	// The main webview and the dashboard parse every ADR in the directory.
	await vscode.commands.executeCommand("vscode-adr-manager.openMainWebView");
	await vscode.commands.executeCommand("vscode-adr-manager.refreshTcDashboard");

	// Open each ADR as a text editor (runs diagnostics), then in ADR Manager (runs the webview view).
	for (const uri of adrs) {
		const document = await vscode.workspace.openTextDocument(uri);
		await vscode.window.showTextDocument(document);
		await vscode.commands.executeCommand("vscode-adr-manager.viewInAdrManager");
		await sleep(250);
	}
	await sleep(2000); // let webview messages and diagnostics settle

	// An edit made in memory on open is a write waiting to happen, so it fails the run too.
	const dirty = vscode.workspace.textDocuments.filter((d) => d.isDirty).map((d) => d.uri.fsPath);
	if (dirty.length > 0) {
		throw new Error(`opening ADRs left unsaved edits in:\n  ${dirty.join("\n  ")}`);
	}
	console.log(`[smoke] opened ${adrs.length} ADRs; extension active: ${extension.isActive}`);

	const api = extension.exports as SaveApi | undefined;
	if (!api?.saveAdr) {
		throw new Error("the extension returned no test API (is it running in test mode?)");
	}
	await runSaveTests(api, vscode.workspace.workspaceFolders![0].uri);
}
