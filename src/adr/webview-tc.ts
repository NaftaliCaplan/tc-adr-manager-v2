/**
 * The Technical Credit block as the webview editor holds it, and what "empty" means there.
 * Pure and dependency-free: the webview bundle imports it.
 */

/** The old TC object the webview edits. */
export interface WebviewTc {
	benefit: string;
	category: string;
	conditions: string;
	signals: { tags: string[]; note?: string };
	confidence: number;
	status?: string;
	related?: string[];
}

/** Confidence the editor shows when the ADR sets none. */
export const DEFAULT_CONFIDENCE = 3;

/**
 * Whether the editor's TC block has content. The confidence slider always shows a value, so
 * its default doesn't count. A block without content is saved as "no TC annotation".
 */
export function webviewTcHasContent(tc: WebviewTc | undefined | null): boolean {
	return Boolean(
		tc &&
			(tc.benefit ||
				tc.category ||
				tc.conditions ||
				tc.status ||
				(tc.confidence && tc.confidence !== DEFAULT_CONFIDENCE) ||
				tc.signals?.tags?.length ||
				tc.signals?.note ||
				tc.related?.length)
	);
}

/** Empties `tc` in place (the editor's fields are bound to it), so saving removes the annotation. */
export function clearWebviewTc(tc: WebviewTc): void {
	tc.benefit = "";
	tc.category = "";
	tc.conditions = "";
	tc.signals = { tags: [], note: "" };
	tc.confidence = DEFAULT_CONFIDENCE;
	tc.status = "";
	tc.related = [];
}
