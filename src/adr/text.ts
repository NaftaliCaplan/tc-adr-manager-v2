/**
 * Line handling that never loses a byte: every line keeps its own terminator, so joining
 * `text + eol` for all lines (after the BOM) reproduces the source exactly.
 */

export type Eol = "\n" | "\r\n" | "\r" | "";

export interface Line {
	/** Line content without its terminator. */
	text: string;
	/** This line's own terminator; "" only for a last line without a final newline. */
	eol: Eol;
}

export interface SplitText {
	/** True when the source starts with a UTF-8 byte order mark (U+FEFF). */
	bom: boolean;
	lines: Line[];
}

const BOM = "﻿";

export function splitLines(source: string): SplitText {
	const bom = source.startsWith(BOM);
	const body = bom ? source.slice(BOM.length) : source;
	const lines: Line[] = [];
	const re = /\r\n|\n|\r/g;
	let start = 0;
	let match: RegExpExecArray | null;
	while ((match = re.exec(body)) !== null) {
		lines.push({ text: body.slice(start, match.index), eol: match[0] as Eol });
		start = match.index + match[0].length;
	}
	if (start < body.length) {
		lines.push({ text: body.slice(start), eol: "" });
	}
	return { bom, lines };
}

export function joinLines({ bom, lines }: SplitText): string {
	return (bom ? BOM : "") + lines.map((l) => l.text + l.eol).join("");
}

/** The most common terminator in the file, used for lines the writer adds. Ties prefer "\n". */
export function dominantEol(lines: Line[]): Exclude<Eol, ""> {
	const count = (eol: Eol) => lines.filter((l) => l.eol === eol).length;
	const lf = count("\n");
	const crlf = count("\r\n");
	const cr = count("\r");
	if (crlf > lf && crlf >= cr) {
		return "\r\n";
	}
	return cr > lf ? "\r" : "\n";
}
