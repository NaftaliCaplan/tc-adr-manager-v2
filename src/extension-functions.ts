// Functions using the VS Code Extension API
import * as vscode from "vscode";
import { copyField } from "./adr/compare";
import { withEol } from "./adr/edits";
import type { AdrFields, ParsedAdr } from "./adr/model";
import { readAdr } from "./adr/read";
import { fromWebview, isDetailed, WebviewSave } from "./adr/webview";
import { createAdr, writeAdr, WriteResult, WriteVerificationError } from "./adr/write";
import {
	adrTemplatemarkdownContent,
	initialMarkdownContent,
	readmeMarkdownContent,
} from "./plugins/constants";
import { cleanPathString, matchesMadrTitleFormat, slugifyTitle } from "./plugins/utils";
var _ = require("lodash");

/**
 * Returns the workspace folders opened in the current VS Code instance.
 * @returns The current workspace folders of the VS Code instance, or an empty WorkspaceFolder array if there is no folder open
 */
export function getWorkspaceFolders(): readonly vscode.WorkspaceFolder[] {
	if (isWorkspaceOpened()) {
		return vscode.workspace.workspaceFolders!;
	}
	return [];
}

/**
 * Returns the string of the ADR Directory specified by the user in the user/workspace settings.
 * Defaults to "docs/decisions" if the extension received an undefined value.
 * @returns The ADR Directory specified by the user
 */
export function getAdrDirectoryString(): string {
	return vscode.workspace.getConfiguration("adrManager").get("adrDirectory") ?? "docs/decisions";
}

/**
 * Returns true iff the user wants the extension to treat single-root workspaces with only subdirectories like multi-root workspaces.
 * Defaults to true if the extension received an undefined value.
 * @returns The ADR Directory specified by the user
 */
export function treatAsMultiRoot(): boolean {
	return vscode.workspace.getConfiguration("adrManager").get("treatSingleRootAsMultiRoot") ?? true;
}

/**
 * Returns the string of the preferred editor mode specified by the user in the user/workspace setting
 * when adding a new ADR. Defaults to "basic" if the extension received an undefined value.
 * @returns The preferred editor mode when adding a new ADR
 */
export function getAddEditorMode(): string {
	return vscode.workspace.getConfiguration("adrManager.editorMode").get("addAdrEditorMode") ?? "basic";
}

/**
 * Returns the string of the preferred editor mode specified by the user in the user/workspace setting
 * when editing an existing ADR. Defaults to "sufficient" if the extension received an undefined value.
 * @returns The preferred editor mode when editing an existing ADR
 */
export function getViewEditorMode(): string {
	return vscode.workspace.getConfiguration("adrManager.editorMode").get("viewAdrEditorMode") ?? "sufficient";
}

/**
 * Returns true iff the user wants the extension to display diagnostics related to MADR in ADR files.
 * Defaults to true if the extension received an undefined value.
 * @returns The ADR Directory specified by the user
 */
export function isDiagnosticsEnabled(): boolean {
	return vscode.workspace.getConfiguration("adrManager").get("showDiagnostics") ?? true;
}

/**
 * Returns "professional" when the ADR uses anything beyond the basic form, otherwise "basic".
 * @param mdString The Markdown text of the ADR to be edited
 */
export async function determineViewEditorMode(mdString: string): Promise<string> {
	return isDetailed(readAdr(mdString).fields) ? "professional" : "basic";
}

/**
 * Returns true iff there is a folder opened in the current workspace of the VS Code instance.
 * @returns True iff a folder is opened in the current workspace of the VS Code instance
 */
export function isWorkspaceOpened(): boolean {
	return vscode.workspace.workspaceFolders !== undefined && vscode.workspace.workspaceFolders.length > 0;
}

/**
 * Returns true iff the current workspace is a single-root workspace, i.e. iff there is exactly one root folder opened in the current workspace.
 * @returns True iff there is exactly one root folder opened in the current workspace
 */
export function isSingleRootWorkspace(): boolean {
	return isWorkspaceOpened() && getWorkspaceFolders().length === 1;
}

/**
 * Returns true iff the specified folder only contains other folders, implying that the specified folder is
 * the root folder for many other root folders which may have ADR directories.
 * A folder with its own ADR Directory is a project itself, never a folder of projects, even when it
 * holds nothing but folders (e.g. a repository with just `docs/`).
 * @param folderUri The URI of a folder
 * @returns True iff the folder only contains other folders and has no ADR Directory of its own,
 *			indicating that the specified folder is the root folder of multiple root folders
 */
export async function containsOnlyRootFolders(folderUri: vscode.Uri): Promise<boolean> {
	if (await adrDirectoryExists(folderUri)) {
		return false;
	}
	const directory = await vscode.workspace.fs.readDirectory(folderUri);
	for (const [name, type] of directory) {
		// skip ".DS_Store" files which may cause problems with macOS users
		if (type !== vscode.FileType.Directory && name !== ".DS_Store") {
			return false;
		}
	}
	return true;
}

/**
 * Returns an array of URIs of all the child root folders of the specified folder.
 * If the specified folder is not a folder of root folders (i.e. it has files other than folders inside of it),
 * then this returns an empty array.
 * @param rootFolderUri The URI of the highest-level root folder (containing all other child root folders)
 * @returns An array of URIs of all the child root folders within the highest-level root folder, or
 * 			an empty array if the specified folder does not only have other folders inside of it
 */
export async function getAllChildRootFolders(rootFolderUri: vscode.Uri): Promise<vscode.Uri[]> {
	const childRootFolderUris: vscode.Uri[] = [];
	if (await containsOnlyRootFolders(rootFolderUri)) {
		const rootFolderDirectory = await vscode.workspace.fs.readDirectory(rootFolderUri);
		for (const [name, type] of rootFolderDirectory) {
			if (type === vscode.FileType.Directory) {
				childRootFolderUris.push(vscode.Uri.joinPath(rootFolderUri, name));
			}
		}
	}
	return childRootFolderUris;
}

/**
 * Returns an array of strings of all the child root folder names of the specified folder.
 * If the specified folder is not a folder of root folders (i.e. it has files other than folders inside of it),
 * then this returns an empty array.
 * @param rootFolderUri The URI of the highest-level root folder (containing all other child root folders)
 * @returns An array of strings of all the child root folder names within the highest-level root folder, or
 * 			an empty array if the specified folder does not only have other folders inside of it
 */
export async function getAllChildRootFoldersAsStrings(rootFolderUri: vscode.Uri): Promise<string[]> {
	const childRootFolderStrings: string[] = [];
	if (await containsOnlyRootFolders(rootFolderUri)) {
		const rootFolderDirectory = await vscode.workspace.fs.readDirectory(rootFolderUri);
		for (const [name, type] of rootFolderDirectory) {
			if (type === vscode.FileType.Directory) {
				childRootFolderStrings.push(name);
			}
		}
	}
	return childRootFolderStrings;
}

/**
 * Initializes the ADR Directory in the specified root folder.
 * Initialization includes the creation of the ADR Directory, along with filling the directory with boilerplate Markdown files.
 * @param rootFolderUri The URI of the root folder where the ADR Directory should be initialized
 */
export async function initializeAdrDirectory(rootFolderUri: vscode.Uri) {
	const adrFolderUri = vscode.Uri.joinPath(rootFolderUri, getAdrDirectoryString());
	if (!(await adrDirectoryExists(rootFolderUri))) {
		await vscode.workspace.fs.createDirectory(adrFolderUri);
	} else {
		const selection = await vscode.window.showInformationMessage(
			"The ADR Directory already exists. Do you want to add the boilerplate Markdown files? Files that already exist are kept.",
			"Yes",
			"Cancel"
		);
		if (selection !== "Yes") {
			return;
		}
	}
	const kept = await fillAdrDirectory(adrFolderUri);
	vscode.window.showInformationMessage(
		kept.length === 0 ? "ADR Directory initialized." : `ADR Directory initialized. Kept the existing ${kept.join(", ")}.`
	);
}

/**
 * Returns true iff there exists the ADR Directory in the given workspace folder in the current VS Code instance (default: docs/decisions).
 * @param folderUri The URI to the directory in the current workspace
 * @returns True iff there exists the ADR Directory in the given workspace folder in the current VS Code instance
 *
 */
export async function adrDirectoryExists(folderUri: vscode.Uri) {
	if (isWorkspaceOpened()) {
		const subDirectories = cleanPathString(getAdrDirectoryString()).split("/");
		let currentUri = folderUri;
		let currentDirectoryFound = true;

		// Iterate through subdirectories
		for (let i = 0; i < subDirectories.length; i++) {
			if (currentDirectoryFound) {
				currentDirectoryFound = false;
				let currentDirectory = await vscode.workspace.fs.readDirectory(currentUri);
				for (const [name, type] of currentDirectory) {
					if (type === vscode.FileType.Directory && name === subDirectories[i]) {
						currentDirectoryFound = true;
						if (i === subDirectories.length - 1) {
							return true; // last subdirectory found
						} else {
							break; // check next subdirectory
						}
					}
				}
				currentUri = vscode.Uri.joinPath(currentUri, subDirectories[i]);
			} else {
				return false;
			}
		}
	}

	return false;
}

/**
 * Creates an ADR Directory inside of the specified root folder, if it does not already have an ADR Directory.
 * @param folderUri The root folder URI where the ADR Directory will be created
 */
async function createAdrDirectory(folderUri: vscode.Uri) {
	if (await adrDirectoryExists(folderUri)) {
		return;
	}

	const adrDirectoryUri = vscode.Uri.joinPath(folderUri, getAdrDirectoryString());
	await vscode.workspace.fs.createDirectory(adrDirectoryUri);
}

/**
 * Adds a README, an ADR template and a sample ADR to the specified directory. A file that
 * already exists is never overwritten.
 * @param folderUri The URI of the directory to be filled
 * @returns The names of the files that already existed and were kept
 */
export async function fillAdrDirectory(folderUri: vscode.Uri): Promise<string[]> {
	const files: [string, string][] = [
		["0000-use-markdown-architectural-decision-records.md", initialMarkdownContent],
		["README.md", readmeMarkdownContent],
		["adr-template.md", adrTemplatemarkdownContent],
	];
	const kept: string[] = [];
	for (const [name, content] of files) {
		const fileUri = vscode.Uri.joinPath(folderUri, name);
		if (await exists(fileUri)) {
			kept.push(name);
		} else {
			await vscode.workspace.fs.writeFile(fileUri, new TextEncoder().encode(content));
		}
	}
	return kept;
}

async function exists(uri: vscode.Uri): Promise<boolean> {
	try {
		await vscode.workspace.fs.stat(uri);
		return true;
	} catch {
		return false;
	}
}

/**
 * Returns an array of the folder names that are open in the current workspace.
 * @returns A string array of all folder names currently opened in the workspace
 */
export function getWorkspaceFolderNames(): string[] {
	let names: string[] = [];
	if (isWorkspaceOpened()) {
		getWorkspaceFolders().forEach((folder) => {
			names.push(folder.name);
		});
	}
	return names;
}

/**
 * Returns an array of potential MADRs in the form of Markdown strings that are located in the root folders of the current workspace.
 * @returns A Promise which resolves in a string array of all potential MADR strings in the whole workspace
 */
export async function getAllMDs(): Promise<
	{ adr: string; fullPath: string; relativePath: string; fileName: string }[]
> {
	let mds: { adr: string; fullPath: string; relativePath: string; fileName: string }[] = [];
	if (isWorkspaceOpened()) {
		const workspaceFolders = getWorkspaceFolders();
		// Check if single-root folder is root folder of other root folders
		if (isSingleRootWorkspace() && treatAsMultiRoot() && (await containsOnlyRootFolders(workspaceFolders[0].uri))) {
			const childRootFolderUris = await getAllChildRootFolders(workspaceFolders[0].uri);
			for (let i = 0; i < childRootFolderUris.length; i++) {
				if (await adrDirectoryExists(childRootFolderUris[i])) {
					mds = [
						...mds,
						...(await getMDsFromFolder(
							vscode.Uri.joinPath(childRootFolderUris[i], getAdrDirectoryString())
						)),
					];
				}
			}
		} else {
			for (let i = 0; i < workspaceFolders.length; i++) {
				if (await adrDirectoryExists(workspaceFolders[i].uri)) {
					mds = [
						...mds,
						...(await getMDsFromFolder(
							vscode.Uri.joinPath(workspaceFolders[i].uri, getAdrDirectoryString())
						)),
					];
				}
			}
		}
	}
	return mds;
}

/**
 * Returns an array of potential MADRs in the form of strings that are located in the specified folder.
 * @param folderUri The URI of the directory to be scanned for MADRs
 * @returns A Promise which resolves in a string array of potential MADRs
 */
export async function getMDsFromFolder(
	folderUri: vscode.Uri
): Promise<{ adr: string; fullPath: string; relativePath: string; fileName: string }[]> {
	let adrs: { adr: string; fullPath: string; relativePath: string; fileName: string }[] = [];
	const directory = await vscode.workspace.fs.readDirectory(folderUri);
	for (const [name, type] of directory) {
		if (type === vscode.FileType.File && matchesMadrTitleFormat(name)) {
			let content: Uint8Array;
			try {
				content = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folderUri, name));
			} catch {
				continue; // gone since the folder was listed (a rename or delete); its event refreshes the list
			}
			adrs.push({
				adr: new TextDecoder().decode(content),
				fullPath: vscode.Uri.joinPath(folderUri, name).path,
				relativePath: getAdrPathRelativeFromRootFolder(vscode.Uri.joinPath(folderUri, name)),
				fileName: name,
			});
		}
	}
	return adrs;
}

/**
 * Creates an ADR from the webview's Add form (basic or professional) and saves it as a new
 * file in the ADR directory.
 * @param sent The values the webview sends
 * @returns The new file, or undefined if none was written
 */
export async function createAdrFromWebview(sent: WebviewSave): Promise<vscode.Uri | undefined> {
	// A new ADR starts from no fields at all; the form's values become the incoming fields.
	const fields = fromWebview(sent, readAdr("").fields);
	return saveMarkdownToAdrDirectory(createAdr(fields), fields.title);
}

/** What a save did, for the panel to report. */
export interface SaveOutcome {
	/**
	 * False when VS Code couldn't write the file (the user has been told): the changes are in
	 * its open document, unsaved.
	 */
	onDisk: boolean;
	/** What the editor should compare its next save against. */
	baseline: AdrFields;
	/** The ADR as saved. */
	saved: ParsedAdr;
	written: string[];
	conflicts: string[];
	unsupported: { field: string; reason: string }[];
}

/** Whether to save an ADR into a file named `name` that has unsaved changes in an editor. */
export type ConfirmDirtySave = (name: string) => Thenable<boolean>;

export const askToSaveIntoDirty: ConfirmDirtySave = async (name) =>
	(await vscode.window.showWarningMessage(
		`"${name}" has unsaved changes in an editor. Save the ADR into it anyway? Those changes will be saved too.`,
		{ modal: true },
		"Save"
	)) === "Save";

/**
 * Saves the webview's values into the ADR at `uri`, editing only the fields that changed since
 * `baseline` (what the webview was given when it opened the ADR). The edits go through a
 * `WorkspaceEdit`, so they can be undone, and the file is then saved. Renaming the file for a new
 * title is left to the caller (`renameTargetFor`, `renameAdrFile`), after the save is done.
 * @param confirmDirty Asked when the file has unsaved changes in an editor; the smoke test answers it
 * @returns What was saved, or undefined if nothing was (the user cancelled, or verification failed)
 */
export async function saveAdr(
	uri: vscode.Uri,
	sent: WebviewSave,
	baseline: AdrFields,
	confirmDirty: ConfirmDirtySave = askToSaveIntoDirty
): Promise<SaveOutcome | undefined> {
	const doc = await vscode.workspace.openTextDocument(uri);
	const name = baseName(uri);
	// Unsaved text-editor changes are saved with the ADR (the user agrees to that), even when the
	// ADR Manager itself has nothing to write.
	const wasDirty = doc.isDirty;
	if (wasDirty && !(await confirmDirty(name))) {
		return undefined;
	}

	let result: WriteResult;
	try {
		result = writeAdr(doc.getText(), baseline, fromWebview(sent, baseline));
	} catch (error) {
		if (error instanceof WriteVerificationError) {
			vscode.window.showErrorMessage(`ADR not saved: ${error.message}`);
			return undefined;
		}
		throw error;
	}

	if (result.edits.length > 0) {
		const eol = doc.eol === vscode.EndOfLine.CRLF ? "\r\n" : "\n";
		const edit = new vscode.WorkspaceEdit();
		for (const { range, newText } of result.edits) {
			const { start, end } = range;
			edit.replace(uri, new vscode.Range(start.line, start.character, end.line, end.character), withEol(newText, eol));
		}
		const applied = await vscode.workspace.applyEdit(edit);
		if (!applied || doc.getText() !== result.text.replace(/^﻿/, "")) {
			vscode.window.showErrorMessage(
				`ADR not saved: "${name}" changed while saving. Review it in the text editor (Undo reverts this save).`
			);
			return undefined;
		}
	}
	const onDisk = result.edits.length > 0 || wasDirty ? await doc.save() : true;
	if (!onDisk) {
		vscode.window.showErrorMessage(
			`ADR not written to disk: VS Code couldn't save "${name}". The changes are in its open editor, unsaved; save them from there.`
		);
	}

	// Fields skipped as conflicts keep their old baseline, so they conflict again until reloaded.
	const saved = readAdr(doc.getText());
	const newBaseline = JSON.parse(JSON.stringify(saved.fields)) as AdrFields;
	result.conflicts.forEach((field) => copyField(newBaseline, field, baseline));

	return { onDisk, baseline: newBaseline, saved, written: result.written, conflicts: result.conflicts, unsupported: result.unsupported };
}

/** A file's name, the last part of its path. */
export const baseName = (uri: vscode.Uri) => uri.path.substring(uri.path.lastIndexOf("/") + 1);

/**
 * Where `NNNN-old-title.md` should move to match a new title, if anywhere, as the
 * `adrManager.renameOnTitleChange` setting says (ask, always or never). The ADR number is kept.
 * @returns The new URI, or undefined to keep the name (the setting, the user's answer, or no change)
 */
export async function renameTargetFor(uri: vscode.Uri, title: string): Promise<vscode.Uri | undefined> {
	const name = baseName(uri);
	const number = /^(\d{4})[-_]/.exec(name)?.[1];
	const setting = vscode.workspace.getConfiguration("adrManager").get<string>("renameOnTitleChange", "ask");
	if (!number || setting === "never") {
		return undefined;
	}
	const newName = `${number}-${slugifyTitle(title)}.md`;
	if (newName === name) {
		return undefined;
	}
	if (setting !== "always") {
		const answer = await vscode.window.showInformationMessage(
			`The title changed. Rename "${name}" to "${newName}"?`,
			"Rename",
			"Keep name"
		);
		if (answer !== "Rename") {
			return undefined;
		}
	}
	return uri.with({ path: uri.path.substring(0, uri.path.lastIndexOf("/") + 1) + newName });
}

/**
 * Renames an ADR's file (never over an existing file); tells the user if that failed.
 * @returns Whether it was renamed
 */
export async function renameAdrFile(uri: vscode.Uri, target: vscode.Uri): Promise<boolean> {
	const edit = new vscode.WorkspaceEdit();
	edit.renameFile(uri, target, { overwrite: false });
	if (!(await vscode.workspace.applyEdit(edit))) {
		vscode.window.showErrorMessage(`Could not rename "${baseName(uri)}" to "${baseName(target)}". Is there already a file with that name?`);
		return false;
	}
	return true;
}

/**
 * Writes a new ADR into the ADR directory of the folder the user picks (asked only when there's a
 * choice), numbered after the highest ADR there. An existing file is never overwritten.
 * @returns The new file, or undefined if nothing was written (the user has been told why, or cancelled)
 */
async function saveMarkdownToAdrDirectory(md: string, title: string): Promise<vscode.Uri | undefined> {
	const root = await chooseAdrRoot();
	if (!root) {
		return undefined;
	}
	if (!(await adrDirectoryExists(root))) {
		await createAdrDirectory(root);
	}
	const fileName = `${_.padStart(String((await getHighestAdrNumber(root)) + 1), 4, "0")}-${slugifyTitle(title)}.md`;
	const fileUri = vscode.Uri.joinPath(root, getAdrDirectoryString(), fileName);
	try {
		await vscode.workspace.fs.stat(fileUri);
		vscode.window.showErrorMessage(`The ADR was not created: "${fileName}" already exists.`);
		return undefined;
	} catch {
		// No such file: the name is free.
	}
	await vscode.workspace.fs.writeFile(fileUri, new TextEncoder().encode(md));
	return fileUri;
}

/** The folder whose ADR directory a new ADR goes into; asks when the workspace offers a choice. */
async function chooseAdrRoot(): Promise<vscode.Uri | undefined> {
	if (!isWorkspaceOpened()) {
		vscode.window.showErrorMessage("Open a workspace folder to create an ADR.");
		return undefined;
	}
	if (!isSingleRootWorkspace()) {
		return (await vscode.window.showWorkspaceFolderPick())?.uri;
	}
	const root = getWorkspaceFolders()[0].uri;
	// A single folder made of other root folders: the ADR goes into one of those.
	if (treatAsMultiRoot() && (await containsOnlyRootFolders(root))) {
		const child = await vscode.window.showQuickPick(getAllChildRootFoldersAsStrings(root), {
			title: "Choose the folder to save the ADR to:",
		});
		return child ? vscode.Uri.joinPath(root, child) : undefined;
	}
	return root;
}

/**
 * Returns the highest ADR number of the ADR Directory of the specified root folder.
 * @returns The highest ADR number of the ADR Directory in the specified root folder.
 */
async function getHighestAdrNumber(folderUri: vscode.Uri): Promise<number> {
	const adrFolderUri = vscode.Uri.joinPath(folderUri, getAdrDirectoryString());
	const allAdrs = await getMDsFromFolder(adrFolderUri);
	const titleNumbers = allAdrs.map((md) => {
		return Number.parseInt(
			md.fileName.substring(md.fileName.lastIndexOf("/") + 1, md.fileName.lastIndexOf("/") + 5)
		);
	});
	const highestNumber = titleNumbers.sort(function (a, b) {
		return a - b;
	})[titleNumbers.length - 1];
	if (!highestNumber && highestNumber !== 0) {
		return -1;
	} else {
		return highestNumber;
	}
}

/**
 * Returns the path of a specified ADR relative to a specified root folder.
 * This function returns a correct path iff the specified ADR is located in the
 * specified root folder or in one of its subdirectories.
 *
 * @param adrUri The URI of the file contained in the rootFolder or in one of its subfolders
 * @returns The path of the file relative to the root folder as a string
 */
function getAdrPathRelativeFromRootFolder(adrUri: vscode.Uri): string {
	let filePath = adrUri.path;
	for (const folder of getWorkspaceFolders()) {
		if (filePath.match(folder.uri.path)) {
			return filePath.replace(folder.uri.path.substring(0, folder.uri.path.lastIndexOf("/") + 1), "");
		}
	}

	return filePath;
}

/**
 * Returns the number of the specified ADR file as a string, or the empty string if its name
 * isn't an ADR name (`NNNN-title.md`).
 * @param fileUri The URI to the ADR file for which the ADR number should be returned
 */
export async function getAdrNumberFromUri(fileUri: vscode.Uri): Promise<string> {
	const fileName = fileUri.path.substring(fileUri.path.lastIndexOf("/") + 1);
	return matchesMadrTitleFormat(fileName) ? fileName.substring(0, 4) : "";
}
