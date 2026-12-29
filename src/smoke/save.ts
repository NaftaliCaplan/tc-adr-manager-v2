/**
 * Save-path and upgrade checks, run inside VS Code by `suite.ts`. Saving normally starts from a webview
 * message, which a test can't send, so these call the extension's own `saveAdr` through the API
 * `activate` returns in test runs. That covers what Jest can't: the `WorkspaceEdit`, the
 * document's line endings, saving the file, and the question asked when the file has unsaved
 * changes in an editor (answered here by a stub instead of the modal).
 *
 * Each case writes its own small ADR into `save-tests/`, which `run.ts` leaves out of its
 * "nothing changed" check, and compares the file on disk with the exact expected text.
 */
import * as fs from "fs";
import * as vscode from "vscode";
import { SAVE_DIR } from "./paths";

/** The part of the extension's test API (`TestApi` in src/extension.ts) used here. */
export interface SaveApi {
	readAdr(text: string): { fields: object };
	saveAdr(
		uri: vscode.Uri,
		sent: object,
		baseline: object,
		confirmDirty?: (name: string) => Thenable<boolean>
	): Promise<{ written: string[]; unsupported: { field: string }[]; conflicts: string[] } | undefined>;
	upgradeAdr(
		uri: vscode.Uri,
		confirm?: (uri: vscode.Uri, upgraded: string) => Thenable<boolean>,
		confirmDirty?: (name: string) => Thenable<boolean>
	): Promise<boolean>;
}

const lines = (...l: string[]) => l.join("\n") + "\n";

interface Case {
	name: string;
	text: string;
	/** What the webview would send: fields left out keep their value. */
	sent: object;
	expected: string;
	unsupported?: string[];
}

const MADR4 = lines("---", "status: proposed", "---", "", "# Use a Cache", "", "## Context and Problem Statement", "", "Pages are slow.");

const CASES: Case[] = [
	{
		name: "madr4-status.md",
		text: MADR4,
		sent: { status: "accepted" },
		expected: MADR4.replace("status: proposed", "status: accepted"),
	},
	{
		name: "madr4-crlf.md",
		text: MADR4.replace(/\n/g, "\r\n"),
		sent: { status: "accepted", decisionDrivers: ["speed"] },
		expected: lines(
			"---",
			"status: accepted",
			"---",
			"",
			"# Use a Cache",
			"",
			"## Context and Problem Statement",
			"",
			"Pages are slow.",
			"",
			"## Decision Drivers",
			"",
			"* speed"
		).replace(/\n/g, "\r\n"),
	},
	{
		name: "madr3-deciders.md",
		text: lines("---", "status: accepted", "deciders: [Ana]", "---", "", "# Use a Cache"),
		sent: { decisionMakers: ["Ana", "Ben"] },
		expected: lines("---", "status: accepted", "deciders: [Ana, Ben]", "---", "", "# Use a Cache"),
	},
	{
		name: "madr2-bullets-and-split-consequences.md",
		text: lines("# Use a Cache", "", "* Status: proposed", "", "## Decision Outcome", "", "We use Redis.", "", "### Positive Consequences", "", "* fast"),
		sent: { status: "accepted", decisionOutcome: { consequences: { neutral: ["one more service"] } } },
		expected: lines(
			"# Use a Cache",
			"",
			"* Status: accepted",
			"",
			"## Decision Outcome",
			"",
			"We use Redis.",
			"",
			"### Positive Consequences",
			"",
			"* fast",
			"",
			"### Neutral Consequences",
			"",
			"* one more service"
		),
	},
	{
		name: "nygard-read-only.md",
		text: lines("# 1. Use a Cache", "", "## Status", "", "Accepted", "", "## Context", "", "Pages are slow.", "", "## Decision", "", "We use Redis."),
		sent: { title: "Another Title" },
		expected: lines("# 1. Use a Cache", "", "## Status", "", "Accepted", "", "## Context", "", "Pages are slow.", "", "## Decision", "", "We use Redis."),
		unsupported: ["title"],
	},
];

const APPENDED = "\nAdded in the text editor.\n";

export async function runSaveTests(api: SaveApi, root: vscode.Uri): Promise<void> {
	const dir = vscode.Uri.joinPath(root, SAVE_DIR);
	await vscode.workspace.fs.createDirectory(dir);
	const write = async (name: string, text: string) => {
		const uri = vscode.Uri.joinPath(dir, name);
		await vscode.workspace.fs.writeFile(uri, Buffer.from(text, "utf8"));
		return uri;
	};
	const disk = (uri: vscode.Uri) => fs.readFileSync(uri.fsPath, "utf8");
	const failures: string[] = [];
	const check = (name: string, ok: boolean, detail: string) => ok || failures.push(`${name}: ${detail}`);
	const sameText = (name: string, actual: string, expected: string) =>
		check(name, actual === expected, `file on disk is\n${JSON.stringify(actual)}\nexpected\n${JSON.stringify(expected)}`);

	// Clean files, one per format.
	for (const c of CASES) {
		const uri = await write(c.name, c.text);
		let asked = false;
		const outcome = await api.saveAdr(uri, c.sent, api.readAdr(c.text).fields, async () => (asked = true));
		check(c.name, !asked, "asked about unsaved changes in a file that had none");
		check(c.name, outcome !== undefined, "save returned nothing");
		sameText(c.name, disk(uri), c.expected);
		const unsupported = outcome?.unsupported.map((u) => u.field) ?? [];
		check(c.name, JSON.stringify(unsupported) === JSON.stringify(c.unsupported ?? []), `unsupported was ${JSON.stringify(unsupported)}`);
	}

	// Unsaved changes in an editor: saved along with the ADR when the user agrees, even with
	// nothing else to write (the 5a bug); left alone when they don't.
	const dirtyCases: { name: string; sent: object; agree: boolean; expected: string }[] = [
		{ name: "dirty-nothing-to-write.md", sent: {}, agree: true, expected: MADR4 + APPENDED },
		{ name: "dirty-with-edit.md", sent: { status: "accepted" }, agree: true, expected: MADR4.replace("proposed", "accepted") + APPENDED },
		{ name: "dirty-declined.md", sent: { status: "accepted" }, agree: false, expected: MADR4 },
	];
	for (const c of dirtyCases) {
		const uri = await write(c.name, MADR4);
		const doc = await vscode.workspace.openTextDocument(uri);
		const edit = new vscode.WorkspaceEdit();
		edit.insert(uri, doc.lineAt(doc.lineCount - 1).range.end, APPENDED);
		await vscode.workspace.applyEdit(edit);
		let asked = false;
		const outcome = await api.saveAdr(uri, c.sent, api.readAdr(MADR4).fields, async () => ((asked = true), c.agree));
		check(c.name, asked, "didn't ask about the unsaved changes");
		check(c.name, (outcome !== undefined) === c.agree, `save returned ${outcome === undefined ? "nothing" : "an outcome"}`);
		check(c.name, doc.isDirty === !c.agree, `document is ${doc.isDirty ? "still" : "no longer"} dirty`);
		sameText(c.name, disk(uri), c.expected);
		if (doc.isDirty) {
			await vscode.window.showTextDocument(doc);
			await vscode.commands.executeCommand("workbench.action.files.revert");
		}
	}

	// "Upgrade to MADR 4.0", with the preview's Apply / Cancel answered by a stub.
	const NYGARD = lines("# 1. Use a Cache", "", "## Status", "", "Accepted", "", "## Context", "", "Pages are slow.", "", "## Decision", "", "We use Redis.");
	const UPGRADED = lines(
		"---",
		"status: accepted",
		"---",
		"",
		"# Use a Cache",
		"",
		"## Context and Problem Statement",
		"",
		"Pages are slow.",
		"",
		"## Decision Outcome",
		"",
		"We use Redis."
	);
	const upgradeCases: { name: string; text: string; apply: boolean; dirty?: boolean; upgraded: boolean; expected: string }[] = [
		{ name: "upgrade-nygard.md", text: NYGARD, apply: true, upgraded: true, expected: UPGRADED },
		{ name: "upgrade-declined.md", text: NYGARD, apply: false, upgraded: false, expected: NYGARD },
		{ name: "upgrade-already-madr4.md", text: MADR4, apply: true, upgraded: false, expected: MADR4 },
		{ name: "upgrade-dirty.md", text: NYGARD, apply: true, dirty: true, upgraded: true, expected: UPGRADED + APPENDED },
	];
	for (const c of upgradeCases) {
		const uri = await write(c.name, c.text);
		const doc = await vscode.workspace.openTextDocument(uri);
		if (c.dirty) {
			const edit = new vscode.WorkspaceEdit();
			edit.insert(uri, doc.lineAt(doc.lineCount - 1).range.end, APPENDED);
			await vscode.workspace.applyEdit(edit);
		}
		let previewed = false;
		const done = await api.upgradeAdr(
			uri,
			async () => ((previewed = true), c.apply),
			async () => true
		);
		check(c.name, done === c.upgraded, `upgrade returned ${done}`);
		check(c.name, previewed === (c.text !== MADR4), `preview ${previewed ? "was" : "wasn't"} shown`);
		check(c.name, !doc.isDirty || !c.upgraded, "document is still dirty after the upgrade");
		sameText(c.name, disk(uri), c.expected);
	}

	if (failures.length > 0) {
		throw new Error(`save checks failed:\n  ${failures.join("\n  ")}`);
	}
	console.log(`[smoke] save checks passed: ${CASES.length + dirtyCases.length} save cases, ${upgradeCases.length} upgrade cases`);
}
