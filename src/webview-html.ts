/**
 * The HTML page the ADR Manager webview loads (no vscode imports, so it can be tested).
 *
 * The Content Security Policy lets the page run only the scripts carrying this page's nonce, and
 * load styles, fonts and images only from the extension's own files (`cspSource`). Everything
 * else (other scripts, inline styles and scripts, network requests, frames) is blocked.
 */
import { randomBytes } from "crypto";

/** A nonce for one page load: 128 random bits from a cryptographic source. */
export function newNonce(): string {
	return randomBytes(16).toString("hex");
}

export interface WebviewPage {
	/** `webview.cspSource`: the origin of the extension's files in the webview. */
	cspSource: string;
	/** A fresh random value for each page load. */
	nonce: string;
	/** Webview URI of the page's script. */
	script: string;
	/** Webview URIs of the page's style sheets. */
	styles: string[];
}

export function contentSecurityPolicy(cspSource: string, nonce: string): string {
	return [
		"default-src 'none'",
		`script-src 'nonce-${nonce}'`,
		`style-src ${cspSource}`,
		`font-src ${cspSource}`,
		`img-src ${cspSource}`,
	].join("; ");
}

export function webviewHtml(page: WebviewPage): string {
	const styles = page.styles.map((href) => `<link href="${href}" rel="stylesheet">`).join("\n\t\t");
	return `<!DOCTYPE html>
<html lang="en">
	<head>
		<meta charset="UTF-8">
		<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(page.cspSource, page.nonce)}">
		<meta name="viewport" content="width=device-width, initial-scale=1.0">
		${styles}
	</head>
	<body>
		<div id="app"></div>
		<script nonce="${page.nonce}">
			const vscode = acquireVsCodeApi();
		</script>
		<script nonce="${page.nonce}" src="${page.script}"></script>
	</body>
</html>`;
}
