import * as vscode from "vscode";
import { getNonce } from "./plugins/utils";
import {
	containsOnlyRootFolders,
	createAdrFromWebview,
	getAdrDirectoryString,
	getAdrNumberFromUri,
	getAllChildRootFoldersAsStrings,
	getAllMDs,
	getWorkspaceFolderNames,
	getWorkspaceFolders,
	isSingleRootWorkspace,
	saveAdr,
	treatAsMultiRoot,
} from "./extension-functions";
import { FIELD_LABELS } from "./adr/compare";
import type { AdrFields } from "./adr/model";
import { readAdr } from "./adr/read";
import { AdrSummary, toWebview, WebviewSave } from "./adr/webview";

export class WebPanel {
	/**
	 * Track the currently panel. Only allow a single panel to exist at a time.
	 */
	public static currentPanel: WebPanel | undefined;

	public static readonly viewType = "adrManager";

	private readonly _panel: vscode.WebviewPanel;
	private readonly _extensionUri: vscode.Uri;
	private _disposables: vscode.Disposable[] = [];
	private _pendingAdrMessage: object | undefined;
	/**
	 * For each ADR opened in the editor (by path): the fields it was given, which its next save
	 * is compared against. Saving is only accepted for ADRs opened here.
	 */
	private readonly _baselines = new Map<string, AdrFields>();

	/**
	 * Creates or shows a panel that displays a webview with the specified view using a string key.
	 * @param extensionUri The URI of the context the extension is running in (provided by VS Code)
	 * @param page A string key for a specific web view page
	 */
	public static createOrShow(extensionUri: vscode.Uri, page: string) {
		const column = vscode.window.activeTextEditor ? vscode.window.activeTextEditor.viewColumn : undefined;

		// If we already have a panel, show it.
		if (WebPanel.currentPanel) {
			WebPanel.currentPanel._update(page);
			WebPanel.currentPanel._panel.reveal(column);
			return;
		}

		// Otherwise, create a new panel.
		const panel = vscode.window.createWebviewPanel(
			WebPanel.viewType,
			"ADR Manager",
			column || vscode.ViewColumn.One,
			{
				enableScripts: true,
				retainContextWhenHidden: true,
			}
		);

		WebPanel.currentPanel = new WebPanel(panel, extensionUri, page);
	}

	private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, page: string) {
		this._panel = panel;
		this._extensionUri = extensionUri;

		// Set the webview's initial html content
		this._update(page);

		// Set the panel icon
		this._panel.iconPath = vscode.Uri.joinPath(extensionUri, "assets/logo.png");

		// listen for changes on Markdown files to dynamically update ADR list in webview
		this.watchForWorkspaceChanges();

		// listen for configuration changes of the extension
		this.watchForConfigurationChanges();

		// Listen for when the panel is disposed
		// This happens when the user closes the panel or when the panel is closed programmatically
		this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

		// Handle messages from the webview to the VS Code API, mainly used for page navigation
		this._panel.webview.onDidReceiveMessage(
			async (e) => {
				switch (e.command) {
					case "main": {
						vscode.commands.executeCommand("vscode-adr-manager.openMainWebView");
						return;
					}
					case "add": {
						vscode.commands.executeCommand("vscode-adr-manager.openAddAdrWebView");
						return;
					}
					case "webviewReady": {
						// Webview has mounted — send any pending ADR data now
						if (this._pendingAdrMessage) {
							this._panel.webview.postMessage(this._pendingAdrMessage);
							this._pendingAdrMessage = undefined;
						}
						return;
					}
					case "view": {
						const fileUri = vscode.Uri.file(e.data.fullPath);
						await this.viewAdr(fileUri);
						return;
					}
					case "fetchAdrs": {
						this.fetchAdrs();
						return;
					}
					case "getWorkspaceFolders": {
						this.sendWorkspaceFolders();
						return;
					}
					case "getAdrDirectory": {
						this.sendAdrDirectory();
						return;
					}
					case "requestEdit": {
						const fileUri = vscode.Uri.file(e.data.fullPath);
						vscode.window.showTextDocument(await vscode.workspace.openTextDocument(fileUri));
						return;
					}
					case "requestDelete": {
						const selection = await vscode.window.showWarningMessage(
							`Are you sure you want to delete the ADR "${e.data.title}"?`,
							"Yes",
							"Cancel"
						);
						if (selection === "Yes") {
							await vscode.workspace.fs.delete(vscode.Uri.file(e.data.fullPath), {
								useTrash: true,
							});
							vscode.window.showInformationMessage("ADR deleted.");
						}
						return;
					}
					case "addOption": {
						const option = await vscode.window.showInputBox({
							prompt: "Enter a concise name for the option:",
						});
						if (option) {
							this._panel.webview.postMessage({ command: "addOption", option: option });
						}
						return;
					}
					case "requestBasicOptionEdit": {
						const newTitle = await vscode.window.showInputBox({
							prompt: "Enter a concise name for the option:",
							value: e.data.currentTitle,
						});
						if (newTitle) {
							this._panel.webview.postMessage({
								command: "requestBasicOptionEdit",
								newTitle: newTitle,
								index: e.data.index,
							});
						}
						return;
					}
					case "createBasicAdr":
					case "createProfessionalAdr": {
						await createAdrFromWebview(JSON.parse(e.data));
						// Refresh dashboard after create so the new ADR appears immediately
						vscode.commands.executeCommand("vscode-adr-manager.refreshTcDashboard");
						return;
					}
					case "saveAdr": {
						await this.saveAdr(JSON.parse(e.data).adr);
						return;
					}
					case "switchAddViewBasicToProfessional": {
						// Store data before switching so webviewReady delivers it after the new page mounts
						this._pendingAdrMessage = { command: "fetchAdrValues", adr: e.data };
						vscode.commands.executeCommand("vscode-adr-manager.openAddAdrWebView", "add-professional");
						return;
					}
					case "switchAddViewProfessionalToBasic": {
						this._pendingAdrMessage = { command: "fetchAdrValues", adr: e.data };
						vscode.commands.executeCommand("vscode-adr-manager.openAddAdrWebView", "add-basic");
						return;
					}
					case "switchViewingViewBasicToProfessional": {
						this._pendingAdrMessage = { command: "fetchAdrValues", adr: e.data };
						vscode.commands.executeCommand(
							"vscode-adr-manager.openViewAdrWebView",
							"",
							"view-professional"
						);
						return;
					}
					case "switchViewingViewProfessionalToBasic": {
						this._pendingAdrMessage = { command: "fetchAdrValues", adr: e.data };
						vscode.commands.executeCommand("vscode-adr-manager.openViewAdrWebView", "", "view-basic");
						return;
					}
					case "updateFileStatus": {
						try {
							const tryRead = await vscode.workspace.fs.readFile(vscode.Uri.file(e.data.fullPath));
						} catch (FileSystemError) {
							vscode.window.showErrorMessage("The ADR file has changed unexpectedly.");
							vscode.commands.executeCommand("vscode-adr-manager.openMainWebView");
						}
					}
				}
			},
			null,
			this._disposables
		);
	}
	/**
	 * Saves the editor's values into the ADR it opened, then reports what couldn't be saved.
	 * @param sent The values the webview sends, with the `fullPath` of the ADR it shows
	 */
	private async saveAdr(sent: WebviewSave & { fullPath: string }) {
		const baseline = this._baselines.get(sent.fullPath);
		if (!baseline) {
			vscode.window.showErrorMessage("This ADR wasn't opened in the ADR Manager. Open it again, then save.");
			return;
		}
		const uri = vscode.Uri.file(sent.fullPath);
		const outcome = await saveAdr(uri, sent, baseline);
		if (!outcome) {
			return;
		}
		this._baselines.delete(sent.fullPath);
		this._baselines.set(outcome.uri.path, outcome.baseline);
		vscode.commands.executeCommand("vscode-adr-manager.refreshTcDashboard");
		this._panel.webview.postMessage({ command: "saveSuccessful", newPath: outcome.uri.path });

		const labels = (fields: string[]) => [...new Set(fields.map((f) => FIELD_LABELS[f] ?? f))].join(", ");
		for (const { field, reason } of outcome.unsupported) {
			vscode.window.showWarningMessage(`${FIELD_LABELS[field] ?? field} was not saved: ${reason}.`);
		}
		if (outcome.conflicts.length > 0) {
			const answer = await vscode.window.showWarningMessage(
				`Not saved, because the file was changed elsewhere since it was opened: ${labels(outcome.conflicts)}. ` +
					"Your other changes were saved. Reload to see the file's current version (your unsaved edits to those fields are discarded).",
				"Reload from file"
			);
			if (answer === "Reload from file") {
				await this.viewAdr(outcome.uri);
			}
			return;
		}
		if (outcome.written.length > 0) {
			const open = await vscode.window.showInformationMessage(
				"ADR saved. Do you want to open the Markdown file?",
				"Yes",
				"No"
			);
			if (open === "Yes") {
				vscode.window.showTextDocument(await vscode.workspace.openTextDocument(outcome.uri));
			}
		}
	}

	/**
	 * Opens the Basic MADR template and fills the fields with existing values of the specified ADR.
	 * @param fileUri The URI of the ADR file to be viewed
	 */
	async viewAdr(fileUri: vscode.Uri) {
		// The open document, if any, so the editor shows unsaved edits too (saving edits the same text).
		const mdString = (await vscode.workspace.openTextDocument(fileUri)).getText();
		const fields = readAdr(mdString).fields;
		this._baselines.set(fileUri.path, fields);

		// Build the message BEFORE loading the webview so that if webviewReady arrives
		// immediately after the HTML is set, _pendingAdrMessage is already populated.
		this._pendingAdrMessage = { command: "fetchAdrValues", adr: JSON.stringify(toWebview(fields, fileUri.path)) };

		await vscode.commands.executeCommand("vscode-adr-manager.openViewAdrWebView", mdString);

		const adrNumber = await getAdrNumberFromUri(fileUri);
		this._updatePanelTitle("view-basic", adrNumber);
	}

	/**
	 * This function is called upon closing the web panel, disposing the web panel in the process.
	 */
	public dispose() {
		WebPanel.currentPanel = undefined;

		// Clean up resources
		this._panel.dispose();

		while (this._disposables.length) {
			const x = this._disposables.pop();
			if (x) {
				x.dispose();
			}
		}
	}

	/**
	 * Renders the specified view in the webview using a string key.
	 * @param page A string key for a specific web view page
	 */
	private _update(page: string) {
		const webview = this._panel.webview;
		this._updatePanelTitle(page);
		this._panel.webview.html = this._getHtmlForWebview(webview, page);
	}

	/**
	 * Updates the title of the webview panel to match the specified view by using a string key.
	 * @param page A string key for a specific web view page
	 */
	private _updatePanelTitle(page: string, adrNumber?: string) {
		switch (page) {
			case "main": {
				if (this._panel.title !== "ADR Manager") {
					this._panel.title = "ADR Manager";
				}
				return;
			}
			case "add-basic":
			case "add-professional": {
				if (this._panel.title !== "ADR Manager - Add ADR") {
					this._panel.title = "ADR Manager - Add ADR";
				}
				return;
			}
			case "view-basic":
			case "view-professional": {
				if (adrNumber) {
					if (!this._panel.title.startsWith("ADR Manager - View ADR", 0)) {
						this._panel.title = `ADR Manager - View ADR ${"#" + adrNumber}`;
					} else {
						this._panel.title = "ADR Manager - View ADR";
					}
				}
				return;
			}
		}
	}

	/**
	 * Returns the HTML content that should be rendered by the specified webview.
	 * @param webview The webview that renders the HTML content
	 * @param page A string key for a specific web view page
	 * @returns The HTML content to be rendered by the webview as a string. Note that Vue mounts the div with the
	 * 			ID "app" depending on the specified web view page.
	 */
	private _getHtmlForWebview(webview: vscode.Webview, page: string) {
		// Local path to main script run in the webview
		const SCRIPT_URI = vscode.Uri.joinPath(this._extensionUri, "dist/web", `${page}.js`);
		// URI to load the script in the webview
		const SCRIPT_WEB_URI = webview.asWebviewUri(SCRIPT_URI);

		// Local path to css styles
		const STYLE_URI = vscode.Uri.joinPath(this._extensionUri, "dist/web", `${page}.css`);
		// URI to load styles into webview
		const STYLE_WEB_URI = webview.asWebviewUri(STYLE_URI);

		// Codicons web URI — loaded from assets/ so it works in packaged release
		// (node_modules is excluded from .vsix when using --no-dependencies)
		const CODICONS_WEB_URI = webview.asWebviewUri(
			vscode.Uri.joinPath(this._extensionUri, "assets", "codicon.css")
		);

		// Use a NONCE to only allow specific scripts to be run
		const NONCE = getNonce();

		return `<!DOCTYPE html>
			<html lang="en">
			<head>
				<meta charset="UTF-8">
				<meta name="viewport" content="width=device-width, initial-scale=1.0">
				<link href="${STYLE_WEB_URI}" rel="stylesheet">
				<link href="${CODICONS_WEB_URI}" rel="stylesheet">

			</head>
			<body>
				<div id="app"></div>
				<script NONCE="${NONCE}">
					const vscode = acquireVsCodeApi();
				</script>
				<script NONCE="${NONCE}" src="${SCRIPT_WEB_URI}"></script>
			</body>
			</html>`;
	}

	/**
	 * Sets up watchers to notify the webview to re-fetch ADRs upon changing a Markdown file in the workspace.
	 */
	private watchForWorkspaceChanges() {
		this.watchForMarkdownChanges();
		vscode.workspace.onDidChangeWorkspaceFolders(
			async (e) => {
				this.fetchAdrs();
				this.sendWorkspaceFolders();
			},
			null,
			this._disposables
		);
	}

	/**
	 * Sets up a watcher that notifies the specified webview panel to update the ADR list
	 * every time a change occurs in the workspace regarding Markdown files.
	 */
	private watchForMarkdownChanges() {
		const fileWatcher = vscode.workspace.createFileSystemWatcher(`**/*.md`);
		this._disposables.push(fileWatcher);

		fileWatcher.onDidCreate(
			async (e) => {
				this.fetchAdrs();
				this.sendWorkspaceFolders();
			},
			null,
			this._disposables
		);
		fileWatcher.onDidChange(
			async (e) => {
				this.fetchAdrs();
				this.sendWorkspaceFolders();
				if (this._panel.title.startsWith("ADR Manager - View ADR", 0)) {
					this._panel.webview.postMessage({ command: "updateFileStatus" });
				}
			},
			null,
			this._disposables
		);
		fileWatcher.onDidDelete(
			async (e) => {
				this.fetchAdrs();
				this.sendWorkspaceFolders();
				if (this._panel.title.startsWith("ADR Manager - View ADR", 0)) {
					this._panel.webview.postMessage({ command: "updateFileStatus" });
				}
			},
			null,
			this._disposables
		);
	}

	/**
	 * Sets up watchers to notify the webview to re-fetch ADRs upon changing configuration settings.
	 */
	private watchForConfigurationChanges() {
		vscode.workspace.onDidChangeConfiguration(
			async (e) => {
				if (e.affectsConfiguration("adrManager.adrDirectory")) {
					this.fetchAdrs();
					this.sendWorkspaceFolders();
					this.sendAdrDirectory();
				}
			},
			null,
			this._disposables
		);
	}

	/**
	 * Sends a message to the webview containing the data of all ADRs detected by this extension.
	 */
	private async fetchAdrs() {
		// only refetch ADRs if the main webview is currently open
		if (WebPanel.currentPanel && this._panel.title !== "ADR Manager") {
			return;
		}
		const allAdrs: { adr: AdrSummary; fullPath: string; relativePath: string; fileName: string }[] = (await getAllMDs()).map(
			(md) => ({
				// Every file can be read now; problems are reported per field when saving.
				adr: { title: readAdr(md.adr).fields.title, conforming: true, parseErrors: [] },
				fullPath: md.fullPath,
				relativePath: md.relativePath,
				fileName: md.fileName,
			})
		);
		this._panel.webview.postMessage({ command: "fetchAdrs", adrs: JSON.stringify(allAdrs) });
	}

	/**
	 * Sends the current workspace folder names to the webview.
	 */
	private async sendWorkspaceFolders() {
		// only need to update if the main webview is currently showing
		if (this._panel.title !== "ADR Manager") {
			return;
		}
		let workspaceFolders = [] as string[];
		if (
			isSingleRootWorkspace() &&
			treatAsMultiRoot() &&
			(await containsOnlyRootFolders(getWorkspaceFolders()[0].uri))
		) {
			workspaceFolders = await getAllChildRootFoldersAsStrings(getWorkspaceFolders()[0].uri);
		} else {
			workspaceFolders = getWorkspaceFolderNames();
		}
		this._panel.webview.postMessage({
			command: "getWorkspaceFolders",
			workspaceFolders: JSON.stringify(workspaceFolders),
		});
	}

	/**
	 * Send the current name of the ADR Directory to the webview.
	 */
	private sendAdrDirectory() {
		// only need to update if the main webview is currently showing
		if (this._panel.title !== "ADR Manager") {
			return;
		}

		this._panel.webview.postMessage({ command: "getAdrDirectory", adrDirectory: getAdrDirectoryString() });
	}
}
