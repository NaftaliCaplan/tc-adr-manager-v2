/**
 * @jest-environment node
 *
 * Editing in the ADR Manager's pages and saving: what reaches the file (audit 2026-12; was the
 * harness's v-*.mjs checks). Each test types or clicks like a user and checks the saved file.
 */
jest.mock("vscode", () => require("../host/vscode-mock"), { virtual: true });
import { describeInBrowser } from "./bridge";
import { GROUPED, MADR2, MADR3, MADR4, MADR4_TC, NYGARD } from "./fixtures";
import { addAdrs, answer, fileText, openAdr, save, shown, useWebview } from "./setup";
import { state, Uri } from "../host/vscode-mock";
import { UPGRADE_COMMAND, upgradeAdr } from "../../upgrade-command";

/** The lines of a section's list, from its heading to the next heading. */
function listUnder(text: string, heading: string): string[] {
	const lines = text.split(/\r?\n/);
	const start = lines.indexOf(heading);
	const end = lines.findIndex((l, i) => i > start && /^#/.test(l));
	return lines.slice(start + 1, end === -1 ? undefined : end).filter((l) => /^[*-] /.test(l));
}

const row = (scope: string) => `${scope} .list-row:not(.new-row) textarea`;
const newRow = (scope: string) => `${scope} .new-row textarea`;
const DRIVERS = "#decision-drivers-container";

describeInBrowser("editing in the ADR Manager", () => {
	const session = useWebview();
	afterEach(() => {
		expect(session.bridge.problems).toEqual([]);
		// Only the "ADR saved" question and the upgrade's report; a warning would mean a field wasn't saved.
		expect(shown().filter((m) => !m.startsWith("ADR saved.") && !m.endsWith("is now in MADR 4.0 format."))).toEqual([]);
	});

	describe("lists", () => {
		test("replacing a decision driver's whole text keeps it a separate bullet", async () => {
			addAdrs({ "0001-a.md": MADR4 });
			await openAdr(session, "0001-a.md");
			await session.bridge.type(row(DRIVERS), 0, "New driver", true);
			await save(session);
			expect(listUnder(fileText("0001-a.md")!, "## Decision Drivers")).toEqual([
				"* New driver",
				"* Search must stay fast with 10,000 notes",
			]);
		});

		test("deleting a driver's text key by key and typing again", async () => {
			addAdrs({ "0001-a.md": MADR4 });
			await openAdr(session, "0001-a.md");
			await session.bridge.type(row(DRIVERS), 0, "");
			for (const _ of "Users can read and edit notes without the app") {
				await session.bridge.page.keyboard.press("Backspace");
			}
			await session.bridge.page.keyboard.type("Typed again");
			await save(session);
			expect(listUnder(fileText("0001-a.md")!, "## Decision Drivers")).toEqual([
				"* Typed again",
				"* Search must stay fast with 10,000 notes",
			]);
		});

		test("adding a link and replacing the first one", async () => {
			addAdrs({ "0001-a.md": MADR2 });
			await openAdr(session, "0001-a.md");
			await session.bridge.type(newRow("#links"), 0, "Second link");
			await session.bridge.type(row("#links"), 0, "New link", true);
			await save(session);
			expect(listUnder(fileText("0001-a.md")!, "## Links")).toEqual(["* New link", "* Second link"]);
		});

		test("adding a pro to an option and replacing its first one", async () => {
			addAdrs({ "0001-a.md": MADR4 });
			await openAdr(session, "0001-a.md");
			await session.bridge.click(".expand-arrow", 0);
			const pros = "#professional-option-container #pros-container";
			await session.bridge.type(newRow(pros), 0, "second pro");
			await session.bridge.type(row(pros), 0, "New pro", true);
			await save(session);
			expect(listUnder(fileText("0001-a.md")!, "### Markdown files with a search index")).toEqual([
				"* Good, because New pro",
				"* Good, because second pro",
				"* Neutral, because the index needs a file watcher",
				"* Bad, because the format can't store per-note app settings",
			]);
		});
	});

	describe("reordering by dragging", () => {
		const grabber = `${DRIVERS} .list-grabber`;

		test("dragging a driver below the next one saves the new order", async () => {
			addAdrs({ "0001-a.md": MADR4 });
			await openAdr(session, "0001-a.md");
			await session.bridge.drag(grabber, 0, row(DRIVERS), 1);
			await save(session);
			expect(listUnder(fileText("0001-a.md")!, "## Decision Drivers")).toEqual([
				"* Search must stay fast with 10,000 notes",
				"* Users can read and edit notes without the app",
			]);
		});

		test("dragging a driver past the empty new row keeps one new row, and an edit after it is saved", async () => {
			addAdrs({ "0001-a.md": MADR4 });
			await openAdr(session, "0001-a.md");
			await session.bridge.drag(grabber, 0, newRow(DRIVERS), 0, 1.5);
			expect(await session.bridge.count(newRow(DRIVERS))).toBe(1);
			expect(await session.bridge.count(row(DRIVERS))).toBe(2);
			await session.bridge.type(row(DRIVERS), 1, " (edited)");
			await save(session);
			const drivers = listUnder(fileText("0001-a.md")!, "## Decision Drivers");
			expect(drivers).toHaveLength(2);
			expect(drivers[1]).toMatch(/ \(edited\)$/);
		});
	});

	test("grouped options turned into one plain list are then edited as options", async () => {
		addAdrs({ "0001-a.md": GROUPED });
		await openAdr(session, "0001-a.md");
		await session.bridge.type(".freeform-text", 0, "* A\n* B", true);
		await save(session);
		expect(listUnder(fileText("0001-a.md")!, "## Considered Options")).toEqual(["* A", "* B"]);
		expect(await session.bridge.count(".freeform-text")).toBe(0);
		expect(await session.bridge.values("#professional-option-container > input")).toEqual(["A", "B"]);
	});

	test("the fields are labelled and ordered as the sections they save to", async () => {
		addAdrs({ "0001-a.md": MADR4 });
		await openAdr(session, "0001-a.md");
		expect(await session.bridge.texts("#more-information-container h2")).toEqual(["More Information"]);
		// In file order: after the Decision Outcome, not up with the frontmatter fields.
		expect(await session.bridge.count("#template > #decision-outcome-container ~ #more-information-container")).toBe(1);
		expect(await session.bridge.texts("#date-status-decision-makers-container p")).toContain("Decision-makers:");
		await session.bridge.type("#more-information-container textarea", 0, "Revisit in a year.", true);
		await save(session);
		const lines = fileText("0001-a.md")!.split(/\r?\n/);
		expect(lines[lines.indexOf("## More Information") + 2]).toBe("Revisit in a year.");
	});

	describe("option titles", () => {
		const titles = "#professional-option-container > input";

		test("an option without a title can't be saved; with a new one it is renamed", async () => {
			addAdrs({ "0001-a.md": MADR4 });
			await openAdr(session, "0001-a.md");
			await session.bridge.type(titles, 1, "", true);
			expect(await session.bridge.disabled("#createButton")).toBe(true);
			await session.bridge.type(titles, 1, "Renamed option");
			expect(await session.bridge.disabled("#createButton")).toBe(false);
			await save(session);
			expect(listUnder(fileText("0001-a.md")!, "## Considered Options")).toEqual([
				"* Markdown files with a search index",
				"* Renamed option",
				"* SQLite database with a Markdown export",
			]);
		});

		test("basic mode: a rename answered after the option list changed is not applied to another option", async () => {
			session.viewMode = "view-basic";
			addAdrs({ "0001-a.md": MADR4 });
			await openAdr(session, "0001-a.md");
			const shownTitles = () => session.bridge.texts("#option-box #text");
			await session.bridge.click("#edit-icon-container", 0);
			await session.bridge.click("#delete-icon-container", 0);
			const left = await shownTitles();
			await answer(session, "Enter a concise name for the option", "Late rename");
			expect(await shownTitles()).toEqual(left);

			await session.bridge.click("#edit-icon-container", 0);
			await answer(session, "Enter a concise name for the option", "Fresh rename");
			expect((await shownTitles())[0]).toBe("Fresh rename");
		});
	});

	describe("status and date", () => {
		const withMeta = (status: string, date: string) =>
			MADR4.replace("status: proposed", `status: ${status}`).replace("date: 2026-02-14", `date: ${date}`);

		test("a status and a date that aren't the usual words are shown and saved as typed", async () => {
			addAdrs({ "0001-a.md": withMeta("superseded by ADR-0008", "January 2020") });
			await openAdr(session, "0001-a.md");
			expect(await session.bridge.values("#status")).toEqual(["superseded by ADR-0008"]);
			expect(await session.bridge.page.$eval("#date", (e) => (e as HTMLInputElement).type)).toBe("text");
			expect(await session.bridge.values("#date")).toEqual(["January 2020"]);
			await session.bridge.type("#status", 0, "Deprecated", true);
			await session.bridge.type("#date", 0, " (approx.)");
			await save(session);
			// Line by line: the fixture is CRLF on a Windows checkout.
			const lines = fileText("0001-a.md")!.split(/\r?\n/);
			expect(lines).toContain("status: Deprecated");
			expect(lines).toContain("date: January 2020 (approx.)");
		});

		test("an ISO date gets the date picker, and the status has suggestions", async () => {
			addAdrs({ "0001-a.md": withMeta("accepted", "2024-05-01") });
			await openAdr(session, "0001-a.md");
			expect(await session.bridge.page.$eval("#date", (e) => (e as HTMLInputElement).type)).toBe("date");
			expect(await session.bridge.values("#date")).toEqual(["2024-05-01"]);
			expect(await session.bridge.values("#status-suggestions option")).toEqual([
				"proposed",
				"accepted",
				"rejected",
				"deprecated",
				"superseded by ADR-",
			]);
		});
	});

	describe("Technical Credit", () => {
		const related = 'input[placeholder^="Which other decisions"]';

		test("related decisions can be typed with commas, and the signals note is saved", async () => {
			addAdrs({ "0001-a.md": MADR4_TC });
			await openAdr(session, "0001-a.md");
			expect(await session.bridge.values(related)).toEqual(["ADR-0003"]);
			await session.bridge.type(related, 0, "ADR-0003, ADR-0007", true);
			expect(await session.bridge.values(related)).toEqual(["ADR-0003, ADR-0007"]);
			await session.bridge.type("input.signals-note", 0, "Check after the Q3 release");
			await save(session);
			expect(fileText("0001-a.md")).toContain("tc-related: [ADR-0003, ADR-0007]");
			expect(fileText("0001-a.md")).toContain("tc-signals-note: Check after the Q3 release");
		});

		test("Remove TC annotation empties the fields, and saving removes every tc- key", async () => {
			addAdrs({ "0001-a.md": MADR4_TC });
			await openAdr(session, "0001-a.md");
			await session.bridge.click(".remove-tc");
			expect(await session.bridge.values(related)).toEqual([""]);
			await save(session);
			expect(fileText("0001-a.md")).not.toMatch(/^tc-/m);
		});

		test("basic mode lists the fields it doesn't show", async () => {
			session.viewMode = "view-basic";
			addAdrs({ "0001-a.md": MADR4_TC });
			await openAdr(session, "0001-a.md");
			const note = (await session.bridge.texts(".banner")).find((t) => t.startsWith("Not shown"));
			expect(note).toContain("TC status");
			expect(note).toContain("TC related decisions");
		});
	});

	describe("older formats", () => {
		test("a Nygard ADR is shown read-only", async () => {
			addAdrs({ "0001-a.md": NYGARD });
			await openAdr(session, "0001-a.md");
			expect(await session.bridge.bodyText()).toContain("Michael Nygard's format");
			expect(await session.bridge.count("#createButton, #save-button")).toBe(0);
		});

		test("upgrading a MADR 3 ADR from its format note updates the note and keeps an unsaved edit", async () => {
			state.commands.set(UPGRADE_COMMAND, (uri: Uri) => upgradeAdr(uri, async () => true));
			addAdrs({ "0001-a.md": MADR3 });
			await openAdr(session, "0001-a.md");
			expect(await session.bridge.bodyText()).toContain("MADR 3 format");
			await session.bridge.type("#title-container input", 0, " edited");
			const title = (await session.bridge.values("#title-container input"))[0];
			await session.bridge.click(".banner button");
			await session.bridge.until("the format note to go", async () => !(await session.bridge.bodyText()).includes("MADR 3 format"));
			expect(fileText("0001-a.md")).toContain("decision-makers:");
			expect((await session.bridge.values("#title-container input"))[0]).toBe(title);
		});
	});
});
