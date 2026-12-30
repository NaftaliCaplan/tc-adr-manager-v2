/**
 * @jest-environment node
 *
 * Moving between the ADR Manager's pages: the overview keeps its scroll position, and a new ADR is
 * created from the Add form (audit 2026-12; the scroll bug passed every other check).
 */
jest.mock("vscode", () => require("../host/vscode-mock"), { virtual: true });
import { describeInBrowser } from "./bridge";
import { addAdrs, answer, fileText, openOverview, postedSince, useWebview } from "./setup";
import { state } from "../host/vscode-mock";

const adr = (n: number) =>
	`# Decision ${n}\n\n## Context and Problem Statement\n\nWhy ${n}.\n\n## Considered Options\n\n* A\n* B\n\n## Decision Outcome\n\nChosen option: "A", because it works.\n`;
const visibleErrors = (session: ReturnType<typeof useWebview>) =>
	session.bridge.page.$$eval(".error-message", (els) =>
		els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.textContent!.trim())
	);

describeInBrowser("moving between pages", () => {
	const session = useWebview();
	afterEach(() => expect(session.bridge.problems).toEqual([]));

	test("going back to the overview from an ADR keeps the list where it was scrolled", async () => {
		const { bridge } = session;
		const files: Record<string, string> = {};
		for (let n = 1; n <= 40; n++) {
			files[`${String(n).padStart(4, "0")}-decision-${n}.md`] = adr(n);
		}
		addAdrs(files);
		await openOverview(session);
		await bridge.until("the list", async () => (await bridge.count("#adr-box")) === 40);
		// Scroll as a user would before clicking an ADR far down the list.
		await bridge.page.$$eval("#adr-list #edit", (buttons) => buttons[20].scrollIntoView({ block: "center" }));
		await bridge.idle();
		const scrolled = await bridge.page.$eval("#adr-list", (list) => list.scrollTop);
		expect(scrolled).toBeGreaterThan(500);

		let from = state.posted.length;
		await bridge.click("#adr-list #edit", 20);
		await bridge.until("the ADR in the editor", () => postedSince(from).includes("fetchAdrValues"));
		from = state.posted.length;
		await bridge.click("#back-button");
		await bridge.until("the overview's list", async () => postedSince(from).includes("fetchAdrs") && (await bridge.count("#adr-box")) === 40);
		expect(await bridge.page.$eval("#adr-list", (list) => list.scrollTop)).toBe(scrolled);
	});

	test("a new basic ADR is created from the Add form, without errors shown before typing", async () => {
		const { bridge } = session;
		addAdrs({ "0001-decision-1.md": adr(1) });
		await openOverview(session);
		let from = state.posted.length;
		await bridge.click("#add-adr-button");
		await bridge.until("the Add form", async () => (await bridge.count("#create-button")) === 1);
		expect(await visibleErrors(session)).toEqual([]);
		expect(await bridge.disabled("#create-button")).toBe(true);

		await bridge.type("#title-container input", 0, "Use SQLite");
		await bridge.type("#auto-grow-context-problem-statement", 0, "We need a local database.");
		for (const option of ["SQLite", "Plain files"]) {
			await bridge.click("#add-option-icon");
			await answer(session, "Enter a concise name for the option", option);
		}
		await bridge.click("#option-box #text", 0);
		await bridge.type("#auto-grow-explanation", 0, "it needs no server");
		expect(await visibleErrors(session)).toEqual([]);
		expect(await bridge.disabled("#create-button")).toBe(false);

		from = state.posted.length;
		await bridge.click("#create-button");
		await answer(session, "ADR created.", "No");
		await bridge.until("the overview", () => postedSince(from).includes("fetchAdrs"));
		const created = fileText("0002-use-sqlite.md")!;
		expect(created).toContain("# Use SQLite");
		expect(created).toContain("We need a local database.");
		expect(created).toContain("* SQLite\n* Plain files");
		expect(created).toContain('Chosen option: "SQLite", because it needs no server');
		expect(await bridge.count("#adr-box")).toBe(2);
	});
});
