// Declare that the VS Code API has already been acquired in the WebPanel under the constant "vscode"
declare const vscode: any;

export default {
	methods: {
		sendMessage(command: string, data?: any | undefined) {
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
