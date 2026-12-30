// The VS Code API, acquired once by the page's HTML (src/webview-html.ts) under the constant "vscode".
declare const vscode: {
	postMessage(message: unknown): void;
	getState(): Record<string, unknown> | undefined;
	setState(state: Record<string, unknown>): void;
};

export default {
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
};
