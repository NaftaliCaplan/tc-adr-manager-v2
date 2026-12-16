/**
 * Which considered option the editor shows as chosen, and how that changes as options are
 * clicked, dragged, renamed and deleted.
 *
 * The chosen option's text is what the ADR's `Chosen option:` line says. It need not equal the
 * option's title: hand-written ADRs often name the option in short ("YAML frontmatter" for
 * "YAML frontmatter (`tc-*` keys alongside ...)"), and some name no option at all. So the
 * selection is tracked by index, and the text only changes when the user picks a different
 * option, renames the chosen one, or deletes it. Everything else (opening the ADR, dragging,
 * clicking inside the chosen option's card, deleting another option) leaves it as written.
 *
 * Pure and dependency-free: the webview bundle imports it.
 */

export interface Selection {
	/** Index of the chosen option in the editor's list, or -1 for none. */
	index: number;
	/** The chosen option's text, as the `Chosen option:` line will say it ("" for none). */
	chosen: string;
}

/** The user clicked option `index`. Clicking the option that's already chosen changes nothing. */
export function pickOption(sel: Selection, titles: string[], index: number): Selection {
	if (index === sel.index) {
		return sel;
	}
	return index === -1 ? { index: -1, chosen: "" } : { index, chosen: titles[index] };
}

/** Option `index` was renamed from `oldTitle` to `newTitle`; the chosen text follows its option. */
export function renameOption(sel: Selection, index: number, oldTitle: string, newTitle: string): Selection {
	if (index !== sel.index) {
		return sel;
	}
	// A short name ("YAML frontmatter") isn't the title, so it can't be renamed with it; the
	// file's writer keeps that line in step with the renamed option instead.
	return sel.chosen === oldTitle ? { index, chosen: newTitle } : sel;
}

/** Option `deleted` was removed. Deleting the chosen option leaves nothing chosen. */
export function deleteOption(sel: Selection, deleted: number): Selection {
	if (deleted === sel.index) {
		return { index: -1, chosen: "" };
	}
	return deleted < sel.index ? { ...sel, index: sel.index - 1 } : sel;
}

/** An option was dragged from `from` to `to`; the chosen option keeps being the same option. */
export function moveOption(sel: Selection, from: number, to: number): Selection {
	const i = sel.index;
	if (i === -1 || from === to) {
		return sel;
	}
	if (from === i) {
		return { ...sel, index: to };
	}
	if (from < i && to >= i) {
		return { ...sel, index: i - 1 };
	}
	if (from > i && to <= i) {
		return { ...sel, index: i + 1 };
	}
	return sel;
}

/**
 * Fields the editor insists on before it lets you save. A new ADR needs them all. An existing
 * ADR needs only the ones its file already has: saving edits the file in place, so a field the
 * file never had (no `Chosen option:` line, no Considered Options in a Nygard ADR) shouldn't
 * stop you saving your other edits.
 */
export interface RequiredFields {
	title: boolean;
	contextAndProblemStatement: boolean;
	consideredOptions: boolean;
	chosenOption: boolean;
	explanation: boolean;
}

export const ALL_REQUIRED: RequiredFields = {
	title: true,
	contextAndProblemStatement: true,
	consideredOptions: true,
	chosenOption: true,
	explanation: true,
};
