/** @jest-environment node */
import { contentSecurityPolicy, newNonce, webviewHtml } from "../webview-html";

describe("the webview page's Content Security Policy", () => {
	const page = { cspSource: "https://file+.vscode-resource.example", nonce: "abc123", script: "S.js", styles: ["A.css", "B.css"] };
	const html = webviewHtml(page);
	const policy = contentSecurityPolicy(page.cspSource, page.nonce);

	test("blocks everything not allowed explicitly, and never allows inline code or eval", () => {
		expect(policy.split("; ")).toEqual([
			"default-src 'none'",
			"script-src 'nonce-abc123'",
			`style-src ${page.cspSource}`,
			`font-src ${page.cspSource}`,
			`img-src ${page.cspSource}`,
		]);
		expect(policy).not.toMatch(/unsafe|\*/);
	});

	test("is set in the page's head, before anything loads", () => {
		const meta = html.indexOf('http-equiv="Content-Security-Policy"');
		expect(meta).toBeGreaterThan(-1);
		expect(meta).toBeLessThan(html.indexOf("<link"));
		expect(html).toContain(`content="${policy}"`);
	});

	test("every script carries the nonce; styles are the extension's files", () => {
		const scripts = html.match(/<script[^>]*>/g)!;
		expect(scripts).toHaveLength(2);
		scripts.forEach((tag) => expect(tag).toContain('nonce="abc123"'));
		expect(html).toContain('src="S.js"');
		expect(html.match(/<link[^>]*>/g)).toEqual(['<link href="A.css" rel="stylesheet">', '<link href="B.css" rel="stylesheet">']);
	});

	test("each page load gets a new 128-bit nonce", () => {
		const nonces = new Set(Array.from({ length: 50 }, newNonce));
		expect(nonces.size).toBe(50);
		nonces.forEach((n) => expect(n).toMatch(/^[0-9a-f]{32}$/));
	});
});
