// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from "vscode";
import { TcDashboardProvider } from "./TcDashboardProvider";
import { cleanPathString, matchesMadrTitleFormat } from "./plugins/utils";
import {
	isSingleRootWorkspace,
	isWorkspaceOpened,
	getWorkspaceFolders,
	initializeAdrDirectory,
	getAddEditorMode,
	getViewEditorMode,
	determineViewEditorMode,
	containsOnlyRootFolders,
	getAllChildRootFoldersAsStrings,
	treatAsMultiRoot,
	getAllMDs,
	getAdrDirectoryString,
	isDiagnosticsEnabled,
	saveAdr,
} from "./extension-functions";
import { WebPanel } from "./WebPanel";
import { getDiagnostics } from "./diagnostics/diagnostics";
import { AdrManagerCodeActionProvider } from "./AdrManagerCodeActionProvider";
import { readAdr } from "./adr/read";
import { registerUpgradePreviews, UPGRADE_COMMAND, upgradeAdr } from "./upgrade-command";

/**
 * What `activate` returns in test runs only (`ExtensionMode.Test`): saving normally starts from a
 * webview message, which the smoke test can't send, so it calls the save path directly.
 */
export interface TestApi {
	saveAdr: typeof saveAdr;
	readAdr: typeof readAdr;
	upgradeAdr: typeof upgradeAdr;
}

/**
 * Sets up the extension to be used in VS Code.
 * This function is automatically called when the extension is activated via an activation event specified in package.json.
 * @param context The context of the extension (automatically provided by the extension)
 * @returns The test API in test runs; nothing otherwise
 */
export function activate(context: vscode.ExtensionContext): TestApi | undefined {
	// Add custom when clause context for ADR Directory
	updateWhenClauseContexts();

	// Register TC Dashboard Tree View
	const tcDashboardProvider = new TcDashboardProvider();
	context.subscriptions.push(vscode.window.registerTreeDataProvider("tcDashboard", tcDashboardProvider));
	context.subscriptions.push(
		vscode.commands.registerCommand("vscode-adr-manager.refreshTcDashboard", () => tcDashboardProvider.refresh())
	);

	// Refresh dashboard when ADR markdown files change or the ADR directory setting changes.
	// The watcher covers text-editor saves; the refreshTcDashboard command covers
	// saves made by the extension itself (which may not trigger onDidChange).
	const adrWatcher = vscode.workspace.createFileSystemWatcher("**/*.md");
	adrWatcher.onDidCreate(() => tcDashboardProvider.refresh());
	adrWatcher.onDidChange(() => tcDashboardProvider.refresh());
	adrWatcher.onDidDelete(() => tcDashboardProvider.refresh());
	context.subscriptions.push(adrWatcher);
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration((e) => {
			if (e.affectsConfiguration("adrManager.adrDirectory")) {
				tcDashboardProvider.refresh();
			}
		})
	);

	// Create diagnostics for ADR files
	createAdrDiagnostics(context);

	// Open ADR Manager Main Webview
	context.subscriptions.push(
		vscode.commands.registerCommand("vscode-adr-manager.openMainWebView", () => {
			WebPanel.createOrShow(context.extensionUri, "main");
		})
	);

	// Open ADR Manager Add ADR Webview
	context.subscriptions.push(
		vscode.commands.registerCommand("vscode-adr-manager.openAddAdrWebView", (page?: string) => {
			if (!page) {
				if (getAddEditorMode() === "basic") {
					WebPanel.createOrShow(context.extensionUri, "add-basic");
				} else {
					WebPanel.createOrShow(context.extensionUri, "add-professional");
				}
			} else {
				WebPanel.createOrShow(context.extensionUri, page);
			}
		})
	);

	// Open ADR Manager View ADR Webview
	context.subscriptions.push(
		vscode.commands.registerCommand(
			"vscode-adr-manager.openViewAdrWebView",
			async (mdString: string, page?: string) => {
				if (!page) {
					if (getViewEditorMode() === "sufficient") {
						if ((await determineViewEditorMode(mdString)) === "basic") {
							WebPanel.createOrShow(context.extensionUri, "view-basic");
						} else {
							WebPanel.createOrShow(context.extensionUri, "view-professional");
						}
					} else if (getViewEditorMode() === "basic") {
						WebPanel.createOrShow(context.extensionUri, "view-basic");
					} else {
						WebPanel.createOrShow(context.extensionUri, "view-professional");
					}
				} else {
					WebPanel.createOrShow(context.extensionUri, page);
				}
			}
		)
	);

	// Initialize ADR Directory based on configuration
	context.subscriptions.push(
		vscode.commands.registerCommand("vscode-adr-manager.initializeAdrDirectory", async () => {
			if (!isWorkspaceOpened()) {
				vscode.window.showErrorMessage("Please open a workspace folder to initialize ADR Directory");
			} else {
				if (isSingleRootWorkspace()) {
					// Check if single-root folder is root folder of other root folders
					if (treatAsMultiRoot() && (await containsOnlyRootFolders(getWorkspaceFolders()[0].uri))) {
						const childRootFolder = await vscode.window.showQuickPick(
							getAllChildRootFoldersAsStrings(getWorkspaceFolders()[0].uri),
							{ title: "Choose the folder to save the ADR to:" }
						);
						if (childRootFolder) {
							initializeAdrDirectory(vscode.Uri.joinPath(getWorkspaceFolders()[0].uri, childRootFolder));
						}
					} else {
						initializeAdrDirectory(getWorkspaceFolders()[0].uri);
					}
				} else {
					const folder = await vscode.window.showWorkspaceFolderPick();
					if (folder) {
						initializeAdrDirectory(folder.uri);
					}
				}
			}
		})
	);

	// Change the ADR Directory
	context.subscriptions.push(
		vscode.commands.registerCommand("vscode-adr-manager.changeAdrDirectory", async () => {
			const newDirectory = await vscode.window.showInputBox({
				prompt: "Specify the path of the ADR Directory, relative to a root workspace folder.",
				value: cleanPathString(getAdrDirectoryString()),
				placeHolder: "docs/decisions",
			});
			if (newDirectory) {
				if (cleanPathString(newDirectory).match(/^([^?*:\"<>|]+[\\/]?)+$/)) {
					await vscode.workspace
						.getConfiguration("adrManager")
						.update("adrDirectory", cleanPathString(newDirectory));
					vscode.window.showInformationMessage("ADR Directory changed.");
				} else {
					vscode.window.showErrorMessage(
						'Invalid directory. Avoid using the following characters: ? * : " < > |'
					);
				}
			}
		})
	);

	// Open ADR Manager on currently open Markdown file
	context.subscriptions.push(
		vscode.commands.registerCommand("vscode-adr-manager.viewInAdrManager", async () => {
			if (vscode.window.activeTextEditor) {
				const file = vscode.window.activeTextEditor.document;
				await viewAdrInPanel(context, file.uri, file.getText());
			}
		})
	);

	// Open ADR Manager on Markdown file from context menu
	context.subscriptions.push(
		vscode.commands.registerCommand("vscode-adr-manager.viewAdrFromContextMenu", async (uri: vscode.Uri) => {
			const mdString = (await vscode.workspace.openTextDocument(uri)).getText();
			await viewAdrInPanel(context, uri, mdString);
		})
	);

	// Upgrade an older-format ADR (MADR 2/3, Nygard) to MADR 4.0: from the palette, a context menu
	// (which passes the file) or the editor's format banner.
	registerUpgradePreviews(context);
	context.subscriptions.push(
		vscode.commands.registerCommand(UPGRADE_COMMAND, async (uri?: vscode.Uri) => {
			const target = uri ?? vscode.window.activeTextEditor?.document.uri;
			if (!target) {
				vscode.window.showErrorMessage("Open the ADR to upgrade, then run the command again.");
				return;
			}
			await upgradeAdr(target);
		})
	);

	// Update ADR Directory when clause context when user changes ADR
	context.subscriptions.push(
		vscode.workspace.onDidChangeConfiguration((e) => {
			if (e.affectsConfiguration("adrManager.adrDirectory")) {
				updateWhenClauseContexts();
			}
		})
	);

	return context.extensionMode === vscode.ExtensionMode.Test ? { saveAdr, readAdr, upgradeAdr } : undefined;
}

/**
 * Creates a collection of MADR-related diagnostics and sets it upon opening or
 * changing a potential ADR file.
 */
async function createAdrDiagnostics(context: vscode.ExtensionContext) {
	const diagnosticCollection = vscode.languages.createDiagnosticCollection("adr-manager");
	const diagnosticsHandler = async (doc: vscode.TextDocument) => {
		const splitFilePath = cleanPathString(doc.fileName).split("/");
		// only add diagnostics to ADR files
		if (!isDiagnosticsEnabled()) {
			diagnosticCollection.clear();
			return;
		}
		// Only this file's diagnostics go: other ADRs keep theirs.
		if (!matchesMadrTitleFormat(splitFilePath[splitFilePath.length - 1])) {
			diagnosticCollection.delete(doc.uri);
			return;
		}
		const diagnostics = await getDiagnostics(doc);
		diagnosticCollection.set(doc.uri, diagnostics);
	};

	// set up event listeners
	const didOpen = vscode.workspace.onDidOpenTextDocument((doc) => diagnosticsHandler(doc));
	const didChange = vscode.workspace.onDidChangeTextDocument((e) => diagnosticsHandler(e.document));
	const didClose = vscode.workspace.onDidCloseTextDocument((doc) => diagnosticCollection.set(doc.uri, undefined));
	const didUpdateConfiguration = vscode.workspace.onDidChangeConfiguration(async (e) => {
		if (e.affectsConfiguration("adrManager.showDiagnostics")) {
			for (const document of vscode.workspace.textDocuments) {
				await diagnosticsHandler(document);
			}
		}
	});
	const codeActionProvider = vscode.languages.registerCodeActionsProvider(
		"markdown",
		new AdrManagerCodeActionProvider()
	);

	// add diagnostics if VS Code opens with an active text editor
	if (vscode.window.activeTextEditor) {
		await diagnosticsHandler(vscode.window.activeTextEditor.document);
	}
	context.subscriptions.push(
		diagnosticCollection,
		didOpen,
		didChange,
		didClose,
		didUpdateConfiguration,
		codeActionProvider
	);
}

/**
 * Sets  custom when clause contexts for the extension.
 */
export function updateWhenClauseContexts() {
	// Add custom when clause context to show/hide commands in the command palette
	vscode.commands.executeCommand("setContext", "vscode-adr-manager.hideCommand", false);

	// Add custom when clause context for the current ADR Directory
	const contextKeys = [...cleanPathString(getAdrDirectoryString()).split("/")];
	vscode.commands.executeCommand("setContext", "vscode-adr-manager.adrDirectory", contextKeys);
}

/**
 * Frees up resources upon deactivating the extension. VS Code calls this without arguments and
 * disposes `context.subscriptions` itself.
 */
export function deactivate() {
	WebPanel.currentPanel?.dispose();
}

/**
 * Opens an ADR in the ADR Manager panel. Any Markdown file can be opened; a file outside the
 * ADR directory gets a warning, since the list and dashboard won't show it.
 */
async function viewAdrInPanel(context: vscode.ExtensionContext, uri: vscode.Uri, mdString: string) {
	if (!WebPanel.currentPanel) {
		WebPanel.createOrShow(context.extensionUri, "main");
	}
	await WebPanel.currentPanel!.viewAdr(uri);
	if (!(await getAllMDs()).some((md) => md.adr === mdString)) {
		vscode.window.showWarningMessage("This ADR is not inside of the ADR Directory.");
	}
}
