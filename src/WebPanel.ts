import * as vscode from "vscode";
import { newNonce, webviewHtml } from "./webview-html";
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
	renameAdrFile,
	renameTargetFor,
	saveAdr,
	treatAsMultiRoot,
} from "./extension-functions";
import { differingFields, FIELD_LABELS } from "./adr/compare";
import type { AdrFields, ParsedAdr } from "./adr/model";
import { readAdr } from "./adr/read";
import { UPGRADE_COMMAND } from "./upgrade-command";
import { AdrSummary, fileInfo, shownAfterSave, summarise, toWebview, webviewEdits, WebviewSave } from "./adr/webview";

/** A save or "what are your edits?" reply from the editor: its values, and the ADR it shows. */
type SentAdr = WebviewSave & { fullPath: string };

/** The ADR the editor shows, and the fields it was given (see `WebPanel._viewing`). */
type Viewing = { uri: vscode.Uri; baseline: AdrFields };

/** Field names as the editor labels them, without repeats. */
const fieldLabels = (fields: string[]) => [...new Set(fields.map((f) => FIELD_LABELS[f] ?? f))].join(", ");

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
	/** The page the panel shows: "main", "add-basic", "view-professional", … */
	private _page = "";
	/**
	 * The ADR the editor shows, and the fields it was given: its next save is compared against
	 * them. Saving is only accepted for this ADR. Undefined when no ADR is open.
	 */
	private _viewing: Viewing | undefined;
	/**
	 * True while a save or its rename writes the file: those changes aren't reported as outside
	 * changes, and another save waits its turn. Prompts that wait for the user run outside it.
	 */
	private _saving = false;
	/** True while an ADR from the Add form is being created: a second Create click is dropped. */
	private _creating = false;
	private _fileCheckTimer: ReturnType<typeof setTimeout> | undefined;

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
				// The page may load only the extension's built webview files and assets.
				localResourceRoots: [
					vscode.Uri.joinPath(extensionUri, "dist", "web"),
					vscode.Uri.joinPath(extensionUri, "assets"),
				],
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
						// A page that mounted after a mode switch has no banner yet: recheck the file.
						this.scheduleFileCheck();
						return;
					}
					case "view": {
						const fileUri = await this.trustedAdr(e.data?.fullPath);
						if (fileUri) {
							await this.viewAdr(fileUri);
						}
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
						const fileUri = await this.trustedAdr(e.data?.fullPath);
						if (fileUri) {
							vscode.window.showTextDocument(await vscode.workspace.openTextDocument(fileUri));
						}
						return;
					}
					case "requestDelete": {
						const fileUri = await this.trustedAdr(e.data?.fullPath);
						if (!fileUri) {
							return;
						}
						const name = fileUri.path.substring(fileUri.path.lastIndexOf("/") + 1);
						const selection = await vscode.window.showWarningMessage(
							`Are you sure you want to delete the ADR "${name}"?`,
							"Yes",
							"Cancel"
						);
						if (selection === "Yes") {
							await vscode.workspace.fs.delete(fileUri, {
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
							// The old title goes back too: the editor checks the option is still where it was.
							this._panel.webview.postMessage({
								command: "requestBasicOptionEdit",
								newTitle: newTitle,
								index: e.data.index,
								currentTitle: e.data.currentTitle,
							});
						}
						return;
					}
					case "createBasicAdr":
					case "createProfessionalAdr": {
						await this.createAdr(JSON.parse(e.data));
						return;
					}
					case "saveAdr": {
						await this.saveAdr(JSON.parse(e.data).adr);
						return;
					}
					case "upgradeAdr": {
						// The ADR being viewed. The file check that follows shows its new format (the
						// file watcher would too, but not before the save's events settle).
						if (this._viewing) {
							await vscode.commands.executeCommand(UPGRADE_COMMAND, this._viewing.uri);
							this.scheduleFileCheck();
						}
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
					case "currentEdits": {
						await this.onCurrentEdits(JSON.parse(e.data).adr);
						return;
					}
					case "reloadAdr": {
						await this.reloadViewed();
						return;
					}
				}
			},
			null,
			this._disposables
		);
	}
	/**
	 * Saves the editor's values into the ADR it opened, then reports what couldn't be saved.
	 * The user may open another ADR while a save or its prompts run: the editor is only updated
	 * while it still shows the ADR that was saved.
	 * @param sent The values the webview sends, with the `fullPath` of the ADR it shows
	 */
	private async saveAdr(sent: SentAdr) {
		const viewing = this._viewing;
		if (!viewing || sent.fullPath !== viewing.uri.path) {
			vscode.window.showErrorMessage("This ADR wasn't opened in the ADR Manager. Open it again, then save.");
			return;
		}
		if (this._saving) {
			vscode.window.showInformationMessage("The ADR is still being saved. Save again once that's done.");
			return;
		}
		const outcome = await this.writing(() => saveAdr(viewing.uri, sent, viewing.baseline));
		// Changes made elsewhere while the save ran were ignored; look for them now.
		this.scheduleFileCheck();
		if (!outcome) {
			return;
		}
		vscode.commands.executeCommand("vscode-adr-manager.refreshTcDashboard");
		let saved: Viewing = { uri: viewing.uri, baseline: outcome.baseline };
		if (this._viewing === viewing) {
			this._viewing = saved;
			this._panel.webview.postMessage({ command: "saveSuccessful", newPath: saved.uri.path });
			const shown = shownAfterSave(sent, viewing.baseline, outcome.saved.fields, outcome.conflicts);
			if (shown) {
				this._panel.webview.postMessage({
					command: "fetchAdrValues",
					adr: JSON.stringify(toWebview(shown, saved.uri.path, fileInfo(outcome.saved))),
				});
			}
		}

		for (const { field, reason } of outcome.unsupported) {
			vscode.window.showWarningMessage(`${FIELD_LABELS[field] ?? field} was not saved: ${reason}.`);
		}
		if (!outcome.onDisk) {
			return; // saveAdr has said so; with the file not saved, it isn't renamed either
		}
		if (outcome.written.includes("title")) {
			saved = await this.renameForTitle(saved);
		}
		if (outcome.conflicts.length > 0) {
			const answer = await vscode.window.showWarningMessage(
				`Not saved, because the file was changed elsewhere since it was opened: ${fieldLabels(outcome.conflicts)}. ` +
					"Your other changes were saved. Reload to see the file's current version (your unsaved edits to those fields are discarded).",
				"Reload from file"
			);
			if (answer === "Reload from file") {
				await this.reloadViewed(saved);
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
				vscode.window.showTextDocument(await vscode.workspace.openTextDocument(saved.uri));
			}
		}
	}

	/**
	 * Offers to rename a just-saved ADR's file to match its new title. If the editor still shows
	 * that ADR, it follows the file to its new name.
	 * @returns The saved ADR, with its URI after renaming
	 */
	private async renameForTitle(saved: Viewing): Promise<Viewing> {
		const target = await renameTargetFor(saved.uri, saved.baseline.title);
		if (!target) {
			return saved;
		}
		// The editor may have moved on, or been saved again, while the user answered.
		const showsIt = () => this._viewing?.uri.toString() === saved.uri.toString();
		if (this._saving) {
			vscode.window.showWarningMessage("The file was not renamed, because the ADR was being saved again. Change the title once more to be asked again.");
			return saved;
		}
		if (!(await this.writing(() => renameAdrFile(saved.uri, target)))) {
			return saved;
		}
		if (showsIt() && this._viewing) {
			this._viewing = { uri: target, baseline: this._viewing.baseline };
			this._panel.webview.postMessage({ command: "saveSuccessful", newPath: target.path });
		}
		this.scheduleFileCheck();
		vscode.commands.executeCommand("vscode-adr-manager.refreshTcDashboard");
		return { uri: target, baseline: saved.baseline };
	}

	/** Runs `write` (which changes the open ADR's file) with `_saving` set. */
	private async writing<T>(write: () => Promise<T>): Promise<T> {
		this._saving = true;
		try {
			return await write();
		} finally {
			this._saving = false;
		}
	}

	/**
	 * Creates an ADR from the Add form, then shows the overview, which lists it: staying on the
	 * filled-in form would let Create make a second copy.
	 */
	private async createAdr(sent: WebviewSave) {
		if (this._creating) {
			return;
		}
		this._creating = true;
		let created: vscode.Uri | undefined;
		try {
			created = await createAdrFromWebview(sent);
		} finally {
			this._creating = false;
		}
		if (!created) {
			return;
		}
		vscode.commands.executeCommand("vscode-adr-manager.refreshTcDashboard");
		await vscode.commands.executeCommand("vscode-adr-manager.openMainWebView");
		const open = await vscode.window.showInformationMessage("ADR created. Do you want to open the Markdown file?", "Yes", "No");
		if (open === "Yes") {
			vscode.window.showTextDocument(await vscode.workspace.openTextDocument(created));
		}
	}

	/**
	 * The file a webview message names, if the extension trusts it: one of the workspace's listed
	 * ADRs, or the ADR open in the editor. Anything else is refused, so the webview can't open,
	 * delete or write other files.
	 */
	private async trustedAdr(fullPath: unknown): Promise<vscode.Uri | undefined> {
		if (typeof fullPath === "string") {
			if (this._viewing && fullPath === this._viewing.uri.path) {
				return this._viewing.uri;
			}
			const listed = (await getAllMDs()).find((md) => md.fullPath === fullPath);
			if (listed) {
				return vscode.Uri.file(listed.fullPath);
			}
		}
		vscode.window.showErrorMessage("ADR Manager: that file isn't one of this workspace's ADRs, so it was left alone.");
		return undefined;
	}

	// ---- the open ADR's file changing outside the editor ---------------------------------

	/**
	 * Checks the open ADR's file shortly after `uri` changed (all files if omitted). Bursts of
	 * events (a save writes, renames and reloads) lead to one check.
	 */
	private scheduleFileCheck(uri?: vscode.Uri) {
		if (!this._viewing || (uri && uri.toString() !== this._viewing.uri.toString())) {
			return;
		}
		clearTimeout(this._fileCheckTimer);
		this._fileCheckTimer = setTimeout(() => this.checkViewedFile(), 250);
	}

	/**
	 * An ADR as its file has it now (its open document, if any, so unsaved text-editor edits
	 * count, as they do when saving); undefined if the file is gone.
	 */
	private async readViewed(uri: vscode.Uri): Promise<ParsedAdr | undefined> {
		try {
			await vscode.workspace.fs.stat(uri);
		} catch {
			return undefined;
		}
		return readAdr((await vscode.workspace.openTextDocument(uri)).getText());
	}

	/**
	 * Compares the open ADR's file with what the editor was given. If it differs, asks the
	 * editor for its values (answered by `currentEdits`) to decide between reloading and a banner.
	 */
	private async checkViewedFile() {
		const viewing = this._viewing;
		if (!viewing || this._saving) {
			return;
		}
		const current = await this.readViewed(viewing.uri);
		if (this._viewing !== viewing || this._saving) {
			return; // the editor moved on, or a save started; that leads to a new check
		}
		if (!current) {
			this.postFileStatus("missing");
		} else if (differingFields(current.fields, viewing.baseline).length === 0) {
			// Same fields, but maybe another format (an upgrade changes only that): the editor
			// shows the format's banner and Nygard's read-only view, and keeps its edits.
			this._panel.webview.postMessage({ command: "fileInfo", ...fileInfo(current) });
			this.postFileStatus("ok");
		} else {
			this._panel.webview.postMessage({ command: "fileChanged" });
		}
	}

	/**
	 * The editor's answer to `fileChanged`. Without unsaved edits it is reloaded silently;
	 * with edits it shows a banner offering to reload (user decision 2026-12-18).
	 */
	private async onCurrentEdits(sent: SentAdr) {
		const viewing = this._viewing;
		if (!viewing || sent.fullPath !== viewing.uri.path || this._saving) {
			return;
		}
		if (webviewEdits(sent, viewing.baseline).length === 0) {
			await this.reloadViewed(viewing);
			return;
		}
		const current = await this.readViewed(viewing.uri);
		if (this._viewing !== viewing) {
			return;
		}
		if (!current) {
			this.postFileStatus("missing");
		} else {
			this.postFileStatus("changed", differingFields(current.fields, viewing.baseline));
		}
	}

	/**
	 * Shows the open ADR's file as it is now, discarding the editor's unsaved edits. Does nothing
	 * once the editor shows another file than `expected`'s.
	 */
	private async reloadViewed(expected = this._viewing) {
		const showsIt = () => expected && this._viewing?.uri.toString() === expected.uri.toString();
		if (!expected || !showsIt()) {
			return;
		}
		const uri = expected.uri;
		const parsed = await this.readViewed(uri);
		if (!showsIt()) {
			return;
		}
		if (!parsed) {
			this.postFileStatus("missing");
			return;
		}
		this._viewing = { uri, baseline: parsed.fields };
		this._panel.webview.postMessage({
			command: "fetchAdrValues",
			adr: JSON.stringify(toWebview(parsed.fields, uri.path, fileInfo(parsed))),
		});
		this.postFileStatus("ok");
	}

	/** Tells the editor whether its ADR's file is as it was given ("ok"), changed, or missing. */
	private postFileStatus(state: "ok" | "changed" | "missing", fields: string[] = []) {
		this._panel.webview.postMessage({ command: "fileStatus", state, fields: fieldLabels(fields) });
	}

	/**
	 * Opens the Basic MADR template and fills the fields with existing values of the specified ADR.
	 * @param fileUri The URI of the ADR file to be viewed
	 */
	async viewAdr(fileUri: vscode.Uri) {
		// The open document, if any, so the editor shows unsaved edits too (saving edits the same text).
		const mdString = (await vscode.workspace.openTextDocument(fileUri)).getText();
		const parsed = readAdr(mdString);
		const fields = parsed.fields;
		this._viewing = { uri: fileUri, baseline: fields };

		// Build the message BEFORE loading the webview so that if webviewReady arrives
		// immediately after the HTML is set, _pendingAdrMessage is already populated.
		this._pendingAdrMessage = {
			command: "fetchAdrValues",
			adr: JSON.stringify(toWebview(fields, fileUri.path, fileInfo(parsed))),
		};

		await vscode.commands.executeCommand("vscode-adr-manager.openViewAdrWebView", mdString);

		const adrNumber = await getAdrNumberFromUri(fileUri);
		this._updatePanelTitle("view-basic", adrNumber);
	}

	/**
	 * This function is called upon closing the web panel, disposing the web panel in the process.
	 */
	public dispose() {
		WebPanel.currentPanel = undefined;
		clearTimeout(this._fileCheckTimer);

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
		this._page = page;
		if (!page.startsWith("view-")) {
			this._viewing = undefined;
		}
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
					this._panel.title = `ADR Manager - View ADR #${adrNumber}`;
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
		const asset = (...path: string[]) => webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, ...path)).toString();
		return webviewHtml({
			cspSource: webview.cspSource,
			nonce: newNonce(),
			script: asset("dist/web", `${page}.js`),
			// Codicons come from assets/ so they work in the packaged extension (node_modules isn't in the .vsix)
			styles: [asset("dist/web", `${page}.css`), asset("assets", "codicon.css")],
		});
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
				this.scheduleFileCheck(e);
			},
			null,
			this._disposables
		);
		fileWatcher.onDidChange(
			async (e) => {
				this.fetchAdrs();
				this.sendWorkspaceFolders();
				this.scheduleFileCheck(e);
			},
			null,
			this._disposables
		);
		fileWatcher.onDidDelete(
			async (e) => {
				this.fetchAdrs();
				this.sendWorkspaceFolders();
				this.scheduleFileCheck(e);
			},
			null,
			this._disposables
		);
		// An open document changes without the file watcher seeing it when the text editor reloads
		// it from disk or undoes back to the saved text; typing (the document turns dirty) isn't checked.
		vscode.workspace.onDidChangeTextDocument(
			(e) => {
				if (!e.document.isDirty) {
					this.scheduleFileCheck(e.document.uri);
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
		// Only the overview lists ADRs.
		if (this._page !== "main") {
			return;
		}
		let allAdrs: { adr: AdrSummary; fullPath: string; relativePath: string; fileName: string }[];
		try {
			allAdrs = (await getAllMDs()).map((md) => ({
				adr: summarise(readAdr(md.adr)),
				fullPath: md.fullPath,
				relativePath: md.relativePath,
				fileName: md.fileName,
			}));
		} catch (error) {
			// Called without waiting from file and settings events: say so instead of losing the error.
			vscode.window.showErrorMessage(`ADR Manager couldn't refresh the ADR list: ${error instanceof Error ? error.message : String(error)}`);
			return;
		}
		this._panel.webview.postMessage({ command: "fetchAdrs", adrs: JSON.stringify(allAdrs) });
	}

	/**
	 * Sends the current workspace folder names to the webview.
	 */
	private async sendWorkspaceFolders() {
		// only need to update if the main webview is currently showing
		if (this._page !== "main") {
			return;
		}
		let workspaceFolders = [] as string[];
		try {
			if (
				isSingleRootWorkspace() &&
				treatAsMultiRoot() &&
				(await containsOnlyRootFolders(getWorkspaceFolders()[0].uri))
			) {
				workspaceFolders = await getAllChildRootFoldersAsStrings(getWorkspaceFolders()[0].uri);
			} else {
				workspaceFolders = getWorkspaceFolderNames();
			}
		} catch (error) {
			vscode.window.showErrorMessage(`ADR Manager couldn't list the workspace folders: ${error instanceof Error ? error.message : String(error)}`);
			return;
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
		if (this._page !== "main") {
			return;
		}

		this._panel.webview.postMessage({ command: "getAdrDirectory", adrDirectory: getAdrDirectoryString() });
	}
}
