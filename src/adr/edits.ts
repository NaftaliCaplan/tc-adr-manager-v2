/**
 * Minimal text edits, shaped like VS Code's `TextEdit` so the extension can apply them
 * through a `WorkspaceEdit` (keeping undo and dirty buffers) and tests can apply them here.
 *
 * Positions count lines and characters after any BOM, the same way VS Code does.
 * `newText` is always written with "\n"; `applyEdits` converts it to the file's own line
 * ending, so the writer never has to think about CRLF.
 */
import { dominantEol, Eol, splitLines } from "./text";

export interface Position {
	line: number;
	character: number;
}

export interface TextEdit {
	range: { start: Position; end: Position };
	newText: string;
}

export function pos(line: number, character = 0): Position {
	return { line, character };
}

export function replace(start: Position, end: Position, newText: string): TextEdit {
	return { range: { start, end }, newText };
}

export function insert(at: Position, newText: string): TextEdit {
	return replace(at, at, newText);
}

const compare = (a: Position, b: Position) => a.line - b.line || a.character - b.character;

/** Converts "\n" in `text` to `eol`. */
export function withEol(text: string, eol: Exclude<Eol, "">): string {
	return eol === "\n" ? text : text.replace(/\n/g, eol);
}

/** Applies non-overlapping edits to `source`; new text gets the file's dominant line ending. */
export function applyEdits(source: string, edits: TextEdit[]): string {
	const split = splitLines(source);
	const eol = dominantEol(split.lines);
	const bom = split.bom ? "﻿" : "";
	const body = source.slice(bom.length);

	const lineStarts: number[] = [];
	let offset = 0;
	for (const line of split.lines) {
		lineStarts.push(offset);
		offset += line.text.length + line.eol.length;
	}
	lineStarts.push(offset); // a position on the line after the last one is the end of the file
	const toOffset = (p: Position) => {
		if (p.line < 0 || p.line >= lineStarts.length) {
			throw new RangeError(`line ${p.line} is outside the document`);
		}
		const lineLength = p.line < split.lines.length ? split.lines[p.line].text.length : 0;
		if (p.character < 0 || p.character > lineLength) {
			throw new RangeError(`character ${p.character} is outside line ${p.line}`);
		}
		return lineStarts[p.line] + p.character;
	};

	// At the same position, an insertion goes before a replacement that starts there.
	const isInsert = (e: TextEdit) => compare(e.range.start, e.range.end) === 0;
	const sorted = [...edits].sort(
		(a, b) => compare(a.range.start, b.range.start) || Number(isInsert(b)) - Number(isInsert(a))
	);
	for (let i = 1; i < sorted.length; i++) {
		if (compare(sorted[i - 1].range.end, sorted[i].range.start) > 0) {
			throw new RangeError("edits overlap");
		}
	}
	let result = body;
	for (const edit of sorted.reverse()) {
		result =
			result.slice(0, toOffset(edit.range.start)) +
			withEol(edit.newText, eol) +
			result.slice(toOffset(edit.range.end));
	}
	return bom + result;
}
