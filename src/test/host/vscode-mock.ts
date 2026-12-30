/**
 * An in-memory stand-in for the `vscode` module, enough to drive `WebPanel` and the save and
 * upgrade code in Jest: documents, files, workspace edits, prompts (which wait until a test
 * answers them) and the messages the panel posts to its webview.
 *
 * Use it with `jest.mock("vscode", () => require("./vscode-mock"), { virtual: true })`.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- stands in for loosely typed VS Code objects */
/* eslint-disable @typescript-eslint/naming-convention -- names match the real vscode API */
type Listener = (e: any) => any;

/** A prompt shown to the user; `answer` resolves it as if they clicked that item. */
export interface Prompt {
	msg: string;
	items: string[];
	answer: (item: string | undefined) => void;
}

export const state = {
	docs: new Map<string, any>(),
	/** What each file holds on disk. */
	files: new Map<string, string>(),
	/** Folders created with `fs.createDirectory` (folders holding files exist anyway). */
	dirs: new Set<string>(),
	posted: [] as any[],
	prompts: [] as Prompt[],
	receive: undefined as undefined | Listener,
	commands: new Map<string, (...args: any[]) => any>(),
	config: {} as Record<string, unknown>,
	/** What `TextDocument.save()` returns. */
	saveResult: true,
	/** The webview's `cspSource` and `asWebviewUri`, and what it does with its HTML and posted messages
	 * (src/test/webview/bridge.ts runs the page in a browser through these). */
	cspSource: "csp",
	asWebviewUri: (u: Uri): { toString(): string } => u,
	onHtml: undefined as undefined | ((html: string) => void),
	onPost: undefined as undefined | ((message: unknown) => void),
};

/** Forgets every document, file, message, prompt, command and setting. */
export function reset() {
	state.docs.clear();
	state.files.clear();
	state.dirs.clear();
	workspace.workspaceFolders = undefined;
	state.posted.length = 0;
	state.prompts.length = 0;
	state.receive = undefined;
	state.commands.clear();
	state.config = {};
	state.saveResult = true;
	state.cspSource = "csp";
	state.asWebviewUri = (u) => u;
	state.onHtml = undefined;
	state.onPost = undefined;
}

export class Uri {
	readonly authority = "";
	readonly fragment = "";
	constructor(public scheme: string, public path: string, public query = "") {}
	static file(p: string) {
		return new Uri("file", p.replace(/\\/g, "/"));
	}
	static parse(s: string) {
		return new Uri("file", s);
	}
	static joinPath(u: Uri, ...parts: string[]) {
		return new Uri(u.scheme, [u.path, ...parts].join("/").replace(/\/+/g, "/"));
	}
	with(o: Partial<Uri>) {
		return new Uri(o.scheme ?? this.scheme, o.path ?? this.path, o.query ?? this.query);
	}
	get fsPath() {
		return this.path;
	}
	toString() {
		return `${this.scheme}://${this.path}${this.query ? "?" + this.query : ""}`;
	}
	toJSON() {
		return { scheme: this.scheme, path: this.path, query: this.query };
	}
}
export class Position {
	constructor(public line: number, public character: number) {}
}
export class Range {
	start: Position;
	end: Position;
	constructor(a: any, b: any, c?: any, d?: any) {
		if (typeof a === "number") {
			this.start = new Position(a, b);
			this.end = new Position(c, d);
		} else {
			this.start = a;
			this.end = b;
		}
	}
}
type EditOp = { kind: "replace"; uri: Uri; range: Range; text: string } | { kind: "rename"; from: Uri; to: Uri; opts: unknown };
type Op<K extends EditOp["kind"]> = Extract<EditOp, { kind: K }>;
const isOp =
	<K extends EditOp["kind"]>(kind: K) =>
	(op: EditOp): op is Op<K> =>
		op.kind === kind;

export class WorkspaceEdit {
	ops: EditOp[] = [];
	replace(uri: Uri, range: Range, text: string) {
		this.ops.push({ kind: "replace", uri, range, text });
	}
	renameFile(from: Uri, to: Uri, opts: unknown) {
		this.ops.push({ kind: "rename", from, to, opts });
	}
}
export class EventEmitter {
	event = () => ({ dispose() {} });
	fire() {}
}
export class TreeItem {
	constructor(public label: string) {}
}
export class ThemeIcon {
	constructor(public id: string) {}
}
export class ThemeColor {
	constructor(public id: string) {}
}
export enum EndOfLine {
	LF = 1,
	CRLF = 2,
}
export enum ViewColumn {
	One = 1,
}
export enum FileType {
	File = 1,
	Directory = 2,
}
export enum TreeItemCollapsibleState {
	None,
	Collapsed,
	Expanded,
}
export enum ExtensionMode {
	Production = 1,
	Test = 3,
}
const disposable = { dispose() {} };
const noEvent = () => () => disposable;

function offsetAt(text: string, p: Position) {
	const lines = text.split("\n");
	let offset = 0;
	for (let i = 0; i < p.line; i++) {
		offset += lines[i].length + 1;
	}
	return offset + p.character;
}

const crlfLines = (text: string) => (text.match(/\r\n/g) ?? []).length;

/** Opens a document for a file that holds `text` on disk. */
export function makeDoc(uri: Uri, text: string) {
	const doc: any = {
		uri,
		text,
		isDirty: false,
		// As in VS Code: the line ending most of the lines use.
		eol: crlfLines(text) * 2 > (text.match(/\n/g) ?? []).length ? EndOfLine.CRLF : EndOfLine.LF,
		getText: () => doc.text,
		positionAt(o: number) {
			const pre = doc.text.slice(0, o).split("\n");
			return new Position(pre.length - 1, pre[pre.length - 1].length);
		},
		async save() {
			if (!state.saveResult) {
				return false;
			}
			state.files.set(doc.uri.toString(), doc.text);
			doc.isDirty = false;
			return true;
		},
	};
	state.docs.set(uri.toString(), doc);
	state.files.set(uri.toString(), text);
	return doc;
}

/** Names and types of what's directly inside folder `path`, from the files and folders known. */
function listFolder(path: string): [string, FileType][] {
	const inside = new Map<string, FileType>();
	const prefix = path.replace(/\/$/, "") + "/";
	const add = (p: string, isFile: boolean) => {
		if (p.startsWith(prefix)) {
			const [name, ...rest] = p.slice(prefix.length).split("/");
			inside.set(name, isFile && rest.length === 0 ? FileType.File : FileType.Directory);
		}
	};
	state.files.forEach((_text, key) => add(key.replace(/^file:\/\//, ""), true));
	state.dirs.forEach((dir) => add(dir, false));
	return [...inside.entries()];
}

export const workspace = {
	workspaceFolders: undefined as undefined | { uri: Uri; name: string; index: number }[],
	async openTextDocument(uri: Uri) {
		const doc = state.docs.get(uri.toString());
		if (!doc) {
			throw new Error(`no document ${uri}`);
		}
		return doc;
	},
	async applyEdit(edit: WorkspaceEdit) {
		// As in VS Code, every replacement's range refers to the document before the edit.
		const replacements = edit.ops
			.filter(isOp("replace"))
			.map((op) => {
				const doc = state.docs.get(op.uri.toString());
				// As in VS Code, inserted line breaks take the document's line ending.
				const text = op.text.replace(/\r?\n/g, doc.eol === EndOfLine.CRLF ? "\r\n" : "\n");
				return { doc, start: offsetAt(doc.text, op.range.start), end: offsetAt(doc.text, op.range.end), text };
			})
			.sort((a, b) => b.start - a.start);
		for (const { doc, start, end, text } of replacements) {
			doc.text = doc.text.slice(0, start) + text + doc.text.slice(end);
			doc.isDirty = true;
		}
		for (const op of edit.ops.filter(isOp("rename"))) {
			const from = op.from.toString();
			const to = op.to.toString();
			if (state.files.has(to)) {
				return false;
			}
			const doc = state.docs.get(from);
			state.docs.delete(from);
			state.files.delete(from);
			doc.uri = op.to;
			state.docs.set(to, doc);
			state.files.set(to, doc.text);
		}
		return true;
	},
	fs: {
		async stat(uri: Uri) {
			if (!state.files.has(uri.toString())) {
				throw new Error("ENOENT");
			}
			return {};
		},
		async readDirectory(uri: Uri) {
			return listFolder(uri.path);
		},
		async readFile(uri: Uri) {
			return new TextEncoder().encode(state.files.get(uri.toString()));
		},
		async writeFile(uri: Uri, bytes: Uint8Array) {
			state.files.set(uri.toString(), new TextDecoder().decode(bytes));
		},
		async delete() {},
		async createDirectory(uri: Uri) {
			const parts = uri.path.split("/");
			for (let i = 2; i <= parts.length; i++) {
				state.dirs.add(parts.slice(0, i).join("/"));
			}
		},
	},
	getConfiguration: () => ({
		get: (key: string, fallback?: unknown) => state.config[key] ?? fallback,
		update: async () => {},
	}),
	createFileSystemWatcher: () => ({ onDidCreate: noEvent(), onDidChange: noEvent(), onDidDelete: noEvent(), dispose() {} }),
	onDidChangeWorkspaceFolders: noEvent(),
	onDidChangeTextDocument: noEvent(),
	onDidChangeConfiguration: noEvent(),
	onDidOpenTextDocument: noEvent(),
	onDidCloseTextDocument: noEvent(),
	registerTextDocumentContentProvider: () => disposable,
	textDocuments: [],
};

function prompt(msg: string, ...rest: unknown[]) {
	const items = rest.filter((x): x is string => typeof x === "string");
	return new Promise<string | undefined>((answer) => state.prompts.push({ msg, items, answer }));
}
export const window = {
	activeTextEditor: undefined,
	showInformationMessage: prompt,
	showWarningMessage: prompt,
	showErrorMessage: prompt,
	/** An input box is a prompt whose message is its `prompt` text; answer it with the typed value. */
	showInputBox: (options: { prompt?: string } = {}) => prompt(options.prompt ?? ""),
	showTextDocument: async () => undefined,
	createWebviewPanel: () => ({
		title: "",
		iconPath: undefined,
		webview: {
			_html: "",
			get html() {
				return this._html;
			},
			set html(html: string) {
				this._html = html;
				state.onHtml?.(html);
			},
			get cspSource() {
				return state.cspSource;
			},
			asWebviewUri: (u: Uri) => state.asWebviewUri(u),
			postMessage: async (m: unknown) => {
				state.posted.push(m);
				state.onPost?.(m);
				return true;
			},
			onDidReceiveMessage: (l: Listener) => {
				state.receive = l;
				return disposable;
			},
		},
		onDidDispose: () => disposable,
		reveal() {},
		dispose() {},
	}),
};
export const commands = {
	executeCommand: async (id: string, ...args: unknown[]) => state.commands.get(id)?.(...args),
	registerCommand(id: string, f: (...args: any[]) => any) {
		state.commands.set(id, f);
		return disposable;
	},
};
export const extensions = { getExtension: () => ({ extensionPath: "/ext" }) };
export const languages = {
	createDiagnosticCollection: () => ({ set() {}, delete() {}, clear() {}, dispose() {} }),
	registerCodeActionsProvider: () => disposable,
};
