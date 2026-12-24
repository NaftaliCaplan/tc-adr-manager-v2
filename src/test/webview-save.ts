/**
 * Simulates the webview's save message, so tests can run the whole open-edit-save path
 * without a browser. Uses the editor's own code (src/adr/editor-fields.ts).
 */
import { editorFields, savePayload, WebviewAdr, WebviewSave } from "../adr/editor-fields";

/** What the webview sends on save after being given `w`: loaded as the editor loads it, sent as JSON. */
export function webviewSave(w: Partial<WebviewAdr>): WebviewSave {
	return JSON.parse(JSON.stringify(savePayload(editorFields(w))));
}
