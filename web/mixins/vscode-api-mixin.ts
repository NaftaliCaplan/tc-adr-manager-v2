// The VS Code API, acquired once by the page's HTML (src/webview-html.ts) under the constant "vscode".
import { defineComponent } from "vue";

declare const vscode: {
	postMessage(message: unknown): void;
	getState(): Record<string, unknown> | undefined;
	setState(state: Record<string, unknown>): void;
};

// defineComponent, not a plain object: a plain-object mixin makes Vue type every component that
// uses it loosely, and vue-tsc then accepts any name in their templates (a misspelt field included).
export default defineComponent({
	methods: {
		sendMessage(command: string, data?: unknown) {
			vscode.postMessage({
				command: command,
				data: data,
			});
		},
		/**
		 * Reads one value from the webview's saved state. VS Code keeps this state for as long as the panel is
		 * open, including when its page is replaced (e.g. going from an ADR back to the overview).
		 */
		loadState(key: string): unknown {
			return (vscode.getState() ?? {})[key];
		},
		/**
		 * Stores one value in the webview's saved state, keeping the other values.
		 */
		saveState(key: string, value: unknown) {
			vscode.setState({ ...(vscode.getState() ?? {}), [key]: value });
		},
	},
});
