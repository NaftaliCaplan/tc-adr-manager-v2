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
	posted: [] as any[],
	prompts: [] as Prompt[],
	receive: undefined as undefined | Listener,
	commands: new Map<string, (...args: any[]) => any>(),
	config: {} as Record<string, unknown>,
	/** What `TextDocument.save()` returns. */
	saveResult: true,
};

/** Forgets every document, file, message, prompt, command and setting. */
export function reset() {
	state.docs.clear();
	state.files.clear();
	state.posted.length = 0;
	state.prompts.length = 0;
	state.receive = undefined;
	state.commands.clear();
	state.config = {};
	state.saveResult = true;
}

export class Uri {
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
export class WorkspaceEdit {
	ops: any[] = [];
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

/** Opens a document for a file that holds `text` on disk. */
export function makeDoc(uri: Uri, text: string) {
	const doc: any = {
		uri,
		text,
		isDirty: false,
		eol: EndOfLine.LF,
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

export const workspace = {
	workspaceFolders: undefined,
	async openTextDocument(uri: Uri) {
		const doc = state.docs.get(uri.toString());
		if (!doc) {
			throw new Error(`no document ${uri}`);
		}
		return doc;
	},
	async applyEdit(edit: WorkspaceEdit) {
		for (const op of edit.ops) {
			if (op.kind === "replace") {
				const doc = state.docs.get(op.uri.toString());
				const s = offsetAt(doc.text, op.range.start);
				const e = offsetAt(doc.text, op.range.end);
				doc.text = doc.text.slice(0, s) + op.text + doc.text.slice(e);
				doc.isDirty = true;
			} else {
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
		async readDirectory() {
			return [];
		},
		async readFile(uri: Uri) {
			return new TextEncoder().encode(state.files.get(uri.toString()));
		},
		async writeFile() {},
		async delete() {},
		async createDirectory() {},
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
	showTextDocument: async () => undefined,
	createWebviewPanel: () => ({
		title: "",
		iconPath: undefined,
		webview: {
			html: "",
			cspSource: "csp",
			asWebviewUri: (u: Uri) => u,
			postMessage: async (m: unknown) => {
				state.posted.push(m);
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
