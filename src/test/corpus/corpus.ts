/**
 * Shared harness for the ADR corpus suites.
 *
 * The corpus checks describe the target behaviour from the rework plan: every ADR opens,
 * and opening + saving it without changes leaves every byte as it was, for LF, CRLF and
 * BOM variants alike, both directly and through the webview editor's field mapping.
 */
import * as fs from "fs";
import * as path from "path";
import { readAdr } from "../../adr/read";
import { fromWebview, toWebview } from "../../adr/webview";
import { writeAdr } from "../../adr/write";
import { webviewSave } from "../webview-save";

export const adapter = {
	/** Reads an ADR the way the extension does when it opens one. */
	read(text: string) {
		return { title: readAdr(text).fields.title.trim() };
	},
	/** Opens and saves an ADR without changing anything. */
	noopSave(text: string): string {
		const fields = readAdr(text).fields;
		return writeAdr(text, fields, fields).text;
	},
	/** Opens an ADR in the webview editor and saves it without changing anything. */
	noopWebviewSave(text: string): string {
		const fields = readAdr(text).fields;
		return writeAdr(text, fields, fromWebview(webviewSave(toWebview(fields, "/adr.md")), fields)).text;
	},
};

const ROOT = path.join(__dirname, "..", "..", "..");
const FIXTURES = path.join(__dirname, "..", "fixtures");
const STUDY = path.join(ROOT, "docs", "evaluation", "material-during-study", "tasks", "Snackato Inc");

/**
 * Every public ADR the suites run on: this repo's own ADRs, the user-study ADRs, and the
 * fixtures (made-up patterns from private ADRs, files the old extension wrote, sample ADRs,
 * and the old parser tests' inputs). Private ADRs are only tested locally (see README.md).
 */
export function publicCorpus(): CorpusFile[] {
	return [
		...loadDir(path.join(ROOT, "docs", "decisions"), "repo"),
		...["IT", "Marketing", "Procurement", "R&D"].flatMap((dept) => loadDir(path.join(STUDY, dept, "docs", "decisions"), dept)),
		...loadDir(path.join(FIXTURES, "patterns"), "patterns"),
		...loadDir(path.join(FIXTURES, "extension-generated"), "extension"),
		...loadDir(path.join(FIXTURES, "samples"), "samples"),
		...loadDir(path.join(FIXTURES, "legacy-tests"), "legacy"),
	];
}

export interface CorpusFile {
	/** Stable id used in test names and the known-failures list, e.g. `repo/0005-demo.md`. */
	id: string;
	/** File content with line endings normalised to LF and any BOM removed. */
	lf: string;
}

export type Variant = "lf" | "crlf" | "bom";
export const VARIANTS: Variant[] = ["lf", "crlf", "bom"];

export function variant(file: CorpusFile, v: Variant): string {
	switch (v) {
		case "lf":
			return file.lf;
		case "crlf":
			return file.lf.replace(/\n/g, "\r\n");
		case "bom":
			return "\uFEFF" + file.lf;
	}
}

/**
 * Loads every ADR-like `.md` file directly inside `dir` (not recursive).
 * Line endings are normalised because Git rewrites them on checkout (`core.autocrlf`),
 * so the bytes on disk differ between Windows and Linux; each variant is then tested explicitly.
 */
export function loadDir(dir: string, label: string): CorpusFile[] {
	return fs
		.readdirSync(dir)
		.filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
		.sort()
		.map((f) => ({
			id: `${label}/${f}`,
			lf: fs.readFileSync(path.join(dir, f), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"),
		}));
}

/** Returns the first differing line, to keep failure messages short and readable. */
export function firstDifference(expected: string, actual: string): string {
	const a = expected.split("\n");
	const b = actual.split("\n");
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		if (a[i] !== b[i]) {
			return `line ${i + 1}:\n  expected: ${JSON.stringify(a[i])}\n  actual:   ${JSON.stringify(b[i])}`;
		}
	}
	return "no line differs (difference is in line endings or BOM)";
}

export type Check = "opens" | "has-title" | `noop-save-${Variant}` | "noop-webview-save";

/**
 * Registers the corpus checks for one file.
 * `isKnownFailure` marks checks that are expected to fail today: those run as `test.failing`,
 * which passes while the check fails and turns red the moment it starts passing,
 * prompting removal of the entry. So CI stays green now, and fixes can't go unnoticed.
 */
export function registerChecks(file: CorpusFile, isKnownFailure: (id: string, check: Check) => boolean) {
	const testFor = (check: Check) =>
		isKnownFailure(file.id, check) ? (test as unknown as { failing: typeof test }).failing : test;

	describe(file.id, () => {
		testFor("opens")("opens", () => {
			expect(() => adapter.read(file.lf)).not.toThrow();
		});
		testFor("has-title")("has-title", () => {
			expect(adapter.read(file.lf).title).not.toBe("");
		});
		for (const v of VARIANTS) {
			testFor(`noop-save-${v}`)(`noop-save-${v}`, () => {
				const input = variant(file, v);
				const output = adapter.noopSave(input);
				if (output !== input) {
					throw new Error(`no-op save changed the file (${v}), first difference at ${firstDifference(input, output)}`);
				}
			});
		}
		testFor("noop-webview-save")("noop-webview-save", () => {
			const output = adapter.noopWebviewSave(file.lf);
			if (output !== file.lf) {
				throw new Error(`webview save without edits changed the file, first difference at ${firstDifference(file.lf, output)}`);
			}
		});
	});
}
