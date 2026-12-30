/**
 * The "Upgrade to MADR 4.0" command (ADR-0009): shows what `upgradeToMadr4` would write as a
 * diff, and applies it only after the user agrees. The upgraded text is computed from the
 * document as it is open (unsaved edits included) and applied as one `WorkspaceEdit`, so Undo
 * reverts it; the file is then saved.
 */
import * as vscode from "vscode";
import { upgradeToMadr4 } from "./adr/upgrade";
import { askToSaveIntoDirty, baseName, ConfirmDirtySave } from "./extension-functions";

export const UPGRADE_COMMAND = "vscode-adr-manager.upgradeToMadr4";
const PREVIEW_SCHEME = "adr-upgrade";

/** Read-only documents holding upgrade previews, for the right side of the diff. */
class PreviewProvider implements vscode.TextDocumentContentProvider {
	private readonly texts = new Map<string, string>();
	private count = 0;

	/** A new preview document's URI; its name (in the diff's tab) is the ADR's own. */
	add(adr: vscode.Uri, text: string): vscode.Uri {
		const uri = vscode.Uri.from({ scheme: PREVIEW_SCHEME, path: adr.path, query: String(++this.count) });
		this.texts.set(uri.toString(), text);
		return uri;
	}

	provideTextDocumentContent(uri: vscode.Uri): string {
		return this.texts.get(uri.toString()) ?? "";
	}

	/** Frees a preview's text once VS Code closes its document. */
	forget(uri: vscode.Uri) {
		this.texts.delete(uri.toString());
	}
}

const previews = new PreviewProvider();

export function registerUpgradePreviews(context: vscode.ExtensionContext) {
	context.subscriptions.push(
		vscode.workspace.registerTextDocumentContentProvider(PREVIEW_SCHEME, previews),
		vscode.workspace.onDidCloseTextDocument((doc) => {
			if (doc.uri.scheme === PREVIEW_SCHEME) {
				previews.forget(doc.uri);
			}
		})
	);
}

/** Whether to apply the upgrade of the ADR at `uri` to `upgraded`; the default shows a diff and asks. */
export type ConfirmUpgrade = (uri: vscode.Uri, upgraded: string) => Thenable<boolean>;

/**
 * Opens the diff (file on the left, MADR 4.0 on the right) and asks in a notification, not a modal
 * dialog, so the diff can still be scrolled while deciding.
 */
const previewUpgrade: ConfirmUpgrade = async (uri, upgraded) => {
	const name = baseName(uri);
	await vscode.commands.executeCommand("vscode.diff", uri, previews.add(uri, upgraded), `${name} ↔ MADR 4.0 (upgrade preview)`);
	const answer = await vscode.window.showInformationMessage(
		`Upgrade "${name}" to MADR 4.0? The diff shows every change.`,
		"Apply",
		"Cancel"
	);
	return answer === "Apply";
};

/**
 * Upgrades the ADR at `uri` to MADR 4.0 after the user agrees.
 * @returns True if the file was upgraded and saved
 */
export async function upgradeAdr(
	uri: vscode.Uri,
	confirm: ConfirmUpgrade = previewUpgrade,
	confirmDirty: ConfirmDirtySave = askToSaveIntoDirty
): Promise<boolean> {
	const doc = await vscode.workspace.openTextDocument(uri);
	const name = baseName(uri);
	const text = doc.getText();
	const result = upgradeToMadr4(text);
	if (result.kind === "already") {
		vscode.window.showInformationMessage(`"${name}" is already in MADR 4.0 format.`);
		return false;
	}
	if (result.kind === "refused") {
		vscode.window.showErrorMessage(`"${name}" can't be upgraded to MADR 4.0: ${result.reason}.`);
		return false;
	}
	if (!(await confirm(uri, result.text))) {
		return false;
	}
	if (doc.getText() !== text) {
		vscode.window.showErrorMessage(`"${name}" changed after the preview was made. Run "Upgrade to MADR 4.0" again.`);
		return false;
	}
	if (doc.isDirty && !(await confirmDirty(name))) {
		return false;
	}

	// One replacement over the part that differs, so the rest of the document (and its undo history) is untouched.
	let start = 0;
	while (start < text.length && start < result.text.length && text[start] === result.text[start]) {
		start++;
	}
	let end = 0;
	while (end < text.length - start && end < result.text.length - start && text[text.length - 1 - end] === result.text[result.text.length - 1 - end]) {
		end++;
	}
	const edit = new vscode.WorkspaceEdit();
	edit.replace(uri, new vscode.Range(doc.positionAt(start), doc.positionAt(text.length - end)), result.text.slice(start, result.text.length - end));
	if (!(await vscode.workspace.applyEdit(edit)) || doc.getText() !== result.text) {
		vscode.window.showErrorMessage(`"${name}" was not upgraded: it changed while the upgrade was applied. Review it in the text editor (Undo reverts the upgrade).`);
		return false;
	}
	if (!(await doc.save())) {
		vscode.window.showErrorMessage(`"${name}" was upgraded in its editor, but VS Code couldn't save the file; save it from there.`);
		return false;
	}
	vscode.window.showInformationMessage(`"${name}" is now in MADR 4.0 format.`);
	return true;
}
