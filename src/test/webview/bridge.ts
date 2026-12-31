/**
 * Runs the ADR Manager's real webview pages (dist/web) in headless Chrome or Edge, connected to the
 * real WebPanel on the in-memory VS Code of src/test/host/vscode-mock.ts. The panel's HTML is
 * loaded in the browser, its posted messages go to the page, and the page's `vscode.postMessage`
 * calls reach the panel, as in VS Code. There is no second copy of the extension's behaviour to
 * keep in step.
 *
 * Needs a built webview (`npm run compile-web`, or F5's watcher) and an installed Chrome or Edge
 * (or CHROME_PATH). Without a browser the tests are skipped locally and fail on CI.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { pathToFileURL } from "url";
import puppeteer, { Browser, Page } from "puppeteer-core";
import { state, Uri } from "../host/vscode-mock";

export const REPO = path.resolve(__dirname, "../../..");

const CANDIDATES = [
	process.env.CHROME_PATH,
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
	"C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
	"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
	"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	"/usr/bin/google-chrome",
	"/usr/bin/google-chrome-stable",
	"/usr/bin/chromium",
	"/usr/bin/chromium-browser",
];
export const browserPath = CANDIDATES.find((p): p is string => !!p && fs.existsSync(p));
if (!browserPath && process.env.CI) {
	throw new Error("The webview tests need Chrome or Edge on CI; set CHROME_PATH");
}
/** `describe` when a browser is available, otherwise `describe.skip` (with a note). */
export const describeInBrowser: jest.Describe = browserPath ? describe : describe.skip;
if (!browserPath) {
	console.warn("Webview tests skipped: no Chrome or Edge found (set CHROME_PATH)");
}

/**
 * Fails if a built page is older than any file it is built from (listed by the build in
 * dist/web-inputs, see rollup.config.js), so a stale build is never what's tested.
 */
export function assertWebviewBuilt(): void {
	const built = path.join(REPO, "dist", "web");
	const pages = fs.existsSync(built) ? fs.readdirSync(built).filter((f) => f.endsWith(".js")) : [];
	if (pages.length === 0) {
		throw new Error("dist/web is missing: run `npm run compile-web` first");
	}
	const stale = pages.filter((page) => {
		const list = path.join(REPO, "dist", "web-inputs", page.replace(/\.js$/, ".json"));
		if (!fs.existsSync(list)) {
			return true;
		}
		const builtAt = fs.statSync(path.join(built, page)).mtimeMs;
		const inputs: string[] = JSON.parse(fs.readFileSync(list, "utf8"));
		return inputs.some((file) => !fs.existsSync(path.join(REPO, file)) || fs.statSync(path.join(REPO, file)).mtimeMs > builtAt);
	});
	if (stale.length > 0) {
		throw new Error(`dist/web is older than its sources (${stale.join(", ")}): run \`npm run compile-web\` first, or wait for F5's watcher`);
	}
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the bridge adds to the page's window: VS Code's API, and the two functions it calls in Node. */
interface WebviewWindow {
	acquireVsCodeApi(): { postMessage(m: unknown): void; getState(): unknown; setState(s: unknown): unknown };
	bridgeToExtension(json: string): void;
	bridgeSetState(json: string): void;
}

export class WebviewBridge {
	/** Uncaught page errors, console errors and warnings (CSP violations included). */
	readonly problems: string[] = [];
	private browser!: Browser;
	page!: Page;
	private dir = fs.mkdtempSync(path.join(os.tmpdir(), "tc-adr-webview-"));
	/** Counts HTML loads: messages posted for a page that has since been replaced are dropped. */
	private generation = 0;
	/** Page loads and message deliveries, in order. */
	private queue: Promise<void> = Promise.resolve();
	/** The webview's `vscode.setState` value, kept across page loads as VS Code does. */
	private webviewState: unknown;
	private stateScript: string | undefined;

	static async start(): Promise<WebviewBridge> {
		const bridge = new WebviewBridge();
		bridge.browser = await puppeteer.launch({
			executablePath: browserPath,
			headless: true,
			args: [
				"--allow-file-access-from-files",
				"--no-first-run",
				"--window-size=1200,900",
				// GitHub's Ubuntu runners don't allow Chrome's sandbox; the pages are only local files.
				...(process.env.CI && process.platform === "linux" ? ["--no-sandbox"] : []),
			],
			defaultViewport: { width: 1200, height: 900 },
		});
		bridge.page = await bridge.browser.newPage();
		bridge.page.on("pageerror", (e) => bridge.problems.push(`page error: ${e instanceof Error ? e.message : String(e)}`));
		bridge.page.on("console", (m) => {
			if (m.type() === "error" || m.type() === "warn") {
				bridge.problems.push(`console.${m.type()}: ${m.text()}`);
			}
		});
		await bridge.page.exposeFunction("bridgeToExtension", (json: string) => state.receive?.(JSON.parse(json)));
		await bridge.page.exposeFunction("bridgeSetState", (json: string) => {
			bridge.webviewState = JSON.parse(json);
		});
		return bridge;
	}

	/** Connects the bridge to the vscode mock; call after each `reset()`. */
	attach(): void {
		this.webviewState = undefined;
		this.problems.length = 0;
		state.cspSource = "file:";
		state.asWebviewUri = (u: Uri) => pathToFileURL(u.path).href;
		state.onHtml = (html) => this.load(html);
		state.onPost = (message) => this.deliver(message);
	}

	/** Waits until every page load and message so far is done and nothing new happened for `quiet` ms. */
	async idle(quiet = 50): Promise<void> {
		let queue;
		do {
			queue = this.queue;
			await queue;
			await sleep(quiet);
		} while (queue !== this.queue);
	}

	/** Waits until `done()` holds (checked in Node), for up to 5 s. */
	async until(what: string, done: () => boolean | Promise<boolean>): Promise<void> {
		for (const deadline = Date.now() + 5000; Date.now() < deadline; await sleep(20)) {
			if (await done()) {
				await this.idle();
				return;
			}
		}
		// The extension's messages usually say why (a save it refused names its reason).
		const messages = state.prompts.map((p) => p.msg).join(" | ");
		throw new Error(`timed out waiting for: ${what}; messages shown: ${messages}; problems: ${this.problems.join(" | ")}`);
	}

	async stop(): Promise<void> {
		await this.browser?.close();
		fs.rmSync(this.dir, { recursive: true, force: true });
	}

	private load(html: string) {
		const generation = ++this.generation;
		this.enqueue(async () => {
			if (generation !== this.generation) {
				return;
			}
			if (this.stateScript) {
				await this.page.removeScriptToEvaluateOnNewDocument(this.stateScript);
			}
			// acquireVsCodeApi as VS Code provides it, with the state the webview last saved.
			this.stateScript = (
				await this.page.evaluateOnNewDocument((saved: string) => {
					const page = window as unknown as WebviewWindow;
					let current: unknown = JSON.parse(saved);
					page.acquireVsCodeApi = () => ({
						postMessage: (m) => page.bridgeToExtension(JSON.stringify(m)),
						getState: () => current,
						setState: (s) => {
							current = s;
							page.bridgeSetState(JSON.stringify(s ?? null));
							return s;
						},
					});
				}, JSON.stringify(this.webviewState ?? null))
			).identifier;
			const file = path.join(this.dir, `page-${generation}.html`);
			fs.writeFileSync(file, html);
			await this.page.goto(pathToFileURL(file).href, { waitUntil: "load" });
		});
	}

	private deliver(message: unknown) {
		const generation = this.generation;
		this.enqueue(async () => {
			if (generation === this.generation) {
				// As JSON, the way VS Code copies messages between the extension and the page.
				await this.page.evaluate((json) => window.postMessage(JSON.parse(json), "*"), JSON.stringify(message));
			}
		});
	}

	private enqueue(step: () => Promise<void>) {
		this.queue = this.queue.then(step).catch((e) => {
			this.problems.push(`bridge: ${e instanceof Error ? e.message : String(e)}`);
		});
	}

	// ---- reading and using the page ----

	values(selector: string): Promise<string[]> {
		return this.page.$$eval(selector, (els) => els.map((e) => (e as HTMLInputElement).value));
	}
	texts(selector: string): Promise<string[]> {
		return this.page.$$eval(selector, (els) => els.map((e) => (e as HTMLElement).innerText.trim()));
	}
	count(selector: string): Promise<number> {
		return this.page.$$eval(selector, (els) => els.length);
	}
	bodyText(): Promise<string> {
		return this.page.evaluate(() => document.body.innerText);
	}
	async disabled(selector: string): Promise<boolean> {
		return this.page.$eval(selector, (e) => (e as HTMLButtonElement).disabled);
	}
	async click(selector: string, nth = 0): Promise<void> {
		const el = (await this.page.$$(selector))[nth];
		if (!el) {
			throw new Error(`no element ${selector} #${nth}`);
		}
		await el.evaluate((e) => e.scrollIntoView({ block: "center" }));
		await el.click();
		await this.idle();
	}
	/** Drags the nth `from` (a drag handle) with the mouse and drops it at `at` of the nth `to`'s height. */
	async drag(from: string, fromNth: number, to: string, toNth: number, at = 0.8): Promise<void> {
		const handle = (await this.page.$$(from))[fromNth];
		const target = (await this.page.$$(to))[toNth];
		if (!handle || !target) {
			throw new Error(`no element to drag: ${from} #${fromNth} → ${to} #${toNth}`);
		}
		await handle.evaluate((e) => e.scrollIntoView({ block: "center" }));
		const a = (await handle.boundingBox())!;
		const b = (await target.boundingBox())!;
		const [x, y] = [a.x + a.width / 2, a.y + a.height / 2];
		await this.page.mouse.move(x, y);
		await this.page.mouse.down();
		for (let i = 1; i <= 10; i++) {
			await this.page.mouse.move(x, y + ((b.y + b.height * at - y) * i) / 10);
			await sleep(30);
		}
		await this.page.mouse.up();
		await this.idle(200);
	}

	/** Types into the nth match like a user: at the end of its text, or replacing it all with `replace`. */
	async type(selector: string, nth: number, text: string, replace = false): Promise<void> {
		const el = (await this.page.$$(selector))[nth];
		if (!el) {
			throw new Error(`no element ${selector} #${nth}`);
		}
		await el.evaluate((e, replace) => {
			const input = e as HTMLInputElement;
			input.scrollIntoView({ block: "center" });
			input.focus();
			if (replace) {
				input.select();
			} else {
				try {
					input.setSelectionRange(input.value.length, input.value.length);
				} catch {
					// Inputs such as type="date" have no text selection; the caret is already at the end.
				}
			}
		}, replace);
		if (replace) {
			await this.page.keyboard.press("Backspace");
		}
		await this.page.keyboard.type(text);
		await this.idle();
	}
}
