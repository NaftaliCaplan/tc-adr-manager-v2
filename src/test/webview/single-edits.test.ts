/**
 * @jest-environment node
 *
 * One edit in the editor, then Save: the file must change in exactly the edited fields, with the
 * value typed (audit 2026-12; was the harness's editing-v2.mjs). Fields are compared as the
 * reader sees the saved file, so this covers the page, the panel and the writer together.
 */
jest.mock("vscode", () => require("../host/vscode-mock"), { virtual: true });
import { differingFields } from "../../adr/compare";
import type { AdrFields } from "../../adr/model";
import { readAdr } from "../../adr/read";
import { describeInBrowser, WebviewBridge } from "./bridge";
import * as A from "./fixtures";
import { addAdrs, answer, fileText, openAdr, save, Session, shown, useWebview } from "./setup";

type Page = "view-basic" | "view-professional";
interface Scenario {
	name: string;
	adr: string;
	page: Page;
	/** The fields the edit may change: no more, no fewer. */
	changes: string[];
	act: (b: WebviewBridge, s: Session) => Promise<void>;
	/** What the saved file must say. */
	check?: (f: AdrFields) => unknown;
}

const P: Page = "view-professional";
const B: Page = "view-basic";
const OPTION_NAME = "Enter a concise name for the option";
const texts = (args: { kind: string; text: string }[], kind: string) => args.filter((a) => a.kind === kind).map((a) => a.text);

/** Selects `value` in the nth `<select>` matching `selector`. */
const choose = async (b: WebviewBridge, selector: string, nth: number, value: string) => {
	await (await b.page.$$(selector))[nth].select(value);
	await b.idle();
};
/** Sets a range input as dragging its thumb does. */
const slide = async (b: WebviewBridge, selector: string, value: string) => {
	await b.page.$eval(
		selector,
		(e, v) => {
			(e as HTMLInputElement).value = v;
			e.dispatchEvent(new Event("input", { bubbles: true }));
			e.dispatchEvent(new Event("change", { bubbles: true }));
		},
		value
	);
	await b.idle();
};
/** Clicks `inner` inside the nth `outer`. */
const clickIn = async (b: WebviewBridge, outer: string, nth: number, inner: string) => {
	await (await (await b.page.$$(outer))[nth].$(inner))!.click();
	await b.idle();
};

const DRIVERS = "#decision-drivers-container .list-text";
const OPTION = "#professional-option-container";
const CONSEQUENCE_COLUMN = (n: number) => `#consequences-container .consequences-column:nth-child(${n})`;
const RELATED = 'input[placeholder^="Which other decisions"]';

const SCENARIOS: Scenario[] = [
	// ---- professional ----
	{ name: "title", adr: A.MADR4, page: P, changes: ["title"], act: (b) => b.type("#title-container input", 0, "New Title", true), check: (f) => f.title === "New Title" },
	{ name: "status", adr: A.MADR4, page: P, changes: ["status"], act: (b) => b.type("#status", 0, "accepted", true), check: (f) => f.status === "accepted" },
	{ name: "decision-makers", adr: A.MADR4, page: P, changes: ["decisionMakers"], act: (b) => b.type("#decision-makers", 0, "Sam Rivera, Alex Kim, New Person", true), check: (f) => f.decisionMakers.join("|") === "Sam Rivera|Alex Kim|New Person" },
	{ name: "consulted and informed", adr: A.MADR4, page: P, changes: ["consulted", "informed"], act: async (b) => { await b.type("#consulted", 0, "X", true); await b.type("#informed", 0, "Y, Z", true); }, check: (f) => f.consulted.join() === "X" && f.informed.join() === "Y,Z" },
	{ name: "context", adr: A.MADR4, page: P, changes: ["contextAndProblemStatement"], act: (b) => b.type("#auto-grow-context-problem-statement", 0, "New context", true), check: (f) => f.contextAndProblemStatement === "New context" },
	{ name: "more information", adr: A.MADR4, page: P, changes: ["moreInformation"], act: (b) => b.type("#auto-grow-more-information", 0, "More info edited", true), check: (f) => f.moreInformation === "More info edited" },
	{ name: "edit a driver", adr: A.MADR4, page: P, changes: ["decisionDrivers"], act: (b) => b.type(DRIVERS, 0, "Driver one edited", true), check: (f) => f.decisionDrivers.join("|") === "Driver one edited|Search must stay fast with 10,000 notes" },
	{ name: "add two drivers", adr: A.MADR4, page: P, changes: ["decisionDrivers"], act: async (b) => { await b.type(DRIVERS, 2, "Third"); await b.type(DRIVERS, 3, "Fourth"); }, check: (f) => f.decisionDrivers.slice(2).join("|") === "Third|Fourth" },
	{ name: "remove a driver", adr: A.MADR4, page: P, changes: ["decisionDrivers"], act: (b) => b.click("#decision-drivers-container .list-delete", 0), check: (f) => f.decisionDrivers.join("|") === "Search must stay fast with 10,000 notes" },
	{ name: "rename the chosen option", adr: A.MADR4, page: P, changes: ["consideredOptions", "chosenOption"], act: (b) => b.type(`${OPTION} > input`, 0, "Markdown files", true), check: (f) => f.decisionOutcome.chosenOption === "Markdown files" && f.consideredOptions[0].title === "Markdown files" },
	{ name: "rename another option", adr: A.MADR4, page: P, changes: ["consideredOptions"], act: (b) => b.type(`${OPTION} > input`, 1, "Binary + export", true), check: (f) => f.consideredOptions[1].title === "Binary + export" },
	{ name: "option description", adr: A.MADR4, page: P, changes: ["consideredOptions"], act: async (b) => { await b.click(".expand-arrow", 1); await b.type(".auto-grow-description", 1, "A description"); }, check: (f) => f.consideredOptions[1].description === "A description" },
	{ name: "add a pro", adr: A.MADR4, page: P, changes: ["consideredOptions"], act: async (b) => { await b.click(".expand-arrow", 0); await b.type(`${OPTION} #pros-container .list-text`, 1, "new pro"); }, check: (f) => texts(f.consideredOptions[0].args, "good").join("|") === "the files are readable without the app|new pro" },
	{ name: "remove a con", adr: A.MADR4, page: P, changes: ["consideredOptions"], act: async (b) => { await b.click(".expand-arrow", 0); await b.click(`${OPTION} #cons-container .list-delete`, 0); }, check: (f) => texts(f.consideredOptions[0].args, "bad").length === 0 },
	{ name: "delete another option", adr: A.MADR4, page: P, changes: ["consideredOptions"], act: (b) => b.click(".delete-option-icon", 2), check: (f) => f.consideredOptions.length === 2 && f.decisionOutcome.chosenOption === "Markdown files with a search index" },
	{ name: "choose another option", adr: A.MADR4, page: P, changes: ["chosenOption"], act: (b) => clickIn(b, OPTION, 1, "h4"), check: (f) => f.decisionOutcome.chosenOption === "Keep the binary format, add an export" },
	{ name: "add an option", adr: A.MADR4, page: P, changes: ["consideredOptions"], act: async (b, s) => { await b.click("#add-option-icon"); await answer(s, OPTION_NAME, "Brand new option"); }, check: (f) => f.consideredOptions.length === 4 && f.consideredOptions[3].title === "Brand new option" },
	{ name: "explanation", adr: A.MADR4, page: P, changes: ["explanation"], act: (b) => b.type("#auto-grow-explanation", 0, "it is simplest", true), check: (f) => f.decisionOutcome.explanation === "it is simplest" },
	{ name: "add a good consequence", adr: A.MADR4, page: P, changes: ["consequences"], act: (b) => b.type(`${CONSEQUENCE_COLUMN(1)} .new-row textarea`, 0, "good one"), check: (f) => texts(f.decisionOutcome.consequences, "good").join("|") === "notes open in any text editor|good one" },
	{ name: "edit a bad consequence", adr: A.MADR4, page: P, changes: ["consequences"], act: (b) => b.type(`${CONSEQUENCE_COLUMN(3)} .list-row:not(.new-row) textarea`, 0, "edited bad", true), check: (f) => texts(f.decisionOutcome.consequences, "bad").join("|") === "edited bad" },
	{ name: "remove a neutral consequence", adr: A.MADR4, page: P, changes: ["consequences"], act: (b) => b.click(`${CONSEQUENCE_COLUMN(2)} .list-delete`, 0), check: (f) => texts(f.decisionOutcome.consequences, "neutral").length === 0 },
	{ name: "confirmation", adr: A.MADR4, page: P, changes: ["confirmation"], act: (b) => b.type("#confirmation-input", 0, "Confirmed by test", true), check: (f) => f.decisionOutcome.confirmation === "Confirmed by test" },
	{ name: "add a link", adr: A.MADR4, page: P, changes: ["links"], act: (b) => b.type("#links .list-text", 0, "[ADR-1](0001.md)"), check: (f) => f.links.join("|") === "[ADR-1](0001.md)" },
	{ name: "TC: a category on an ADR without TC", adr: A.MADR4, page: P, changes: ["tc"], act: (b) => choose(b, ".category-select", 0, "modularity"), check: (f) => f.tc?.category === "modularity" },
	{ name: "TC: related decisions typed with a comma", adr: A.MADR4, page: P, changes: ["tc"], act: (b) => b.type(RELATED, 0, "ADR-1, ADR-2"), check: (f) => f.tc?.related.join("|") === "ADR-1|ADR-2" },
	{ name: "TC: confidence only", adr: A.MADR4, page: P, changes: ["tc"], act: (b) => slide(b, "input[type=range]", "5"), check: (f) => f.tc?.confidence === 5 },
	{ name: "TC: benefit", adr: A.MADR4_TC, page: P, changes: ["tc"], act: (b) => b.type(".frontmatter-fields textarea", 0, "Changed benefit", true), check: (f) => f.tc?.benefit === "Changed benefit" && f.tc.status === "partial" },
	{ name: "TC: a signal", adr: A.MADR4_TC, page: P, changes: ["tc"], act: (b) => b.click("#interface-stability"), check: (f) => f.tc?.signals.join("|") === "user-research-integration|interface-stability" },
	{ name: "TC: status", adr: A.MADR4_TC, page: P, changes: ["tc"], act: (b) => choose(b, ".category-select", 1, "realised"), check: (f) => f.tc?.status === "realised" },
	{ name: "TC: remove", adr: A.MADR4_TC, page: P, changes: ["tc"], act: (b) => b.click(".remove-tc"), check: (f) => f.tc === null },
	{ name: "known tech debt: add an item", adr: A.TECH_DEBT, page: P, changes: ["knownTechDebt"], act: async (b) => b.type(".editable-list .new-row textarea", (await b.count(".editable-list .new-row textarea")) - 2, "debt item"), check: (f) => f.knownTechDebt.includes("debt item") },
	{ name: "prose consequences", adr: A.PROSE_CONSEQUENCES, page: P, changes: ["consequencesText"], act: (b) => b.type("#consequences-text-input", 0, "New prose.", true), check: (f) => f.decisionOutcome.consequencesText === "New prose." },
	// The reader also lists the options it finds in grouped text, so both fields change.
	{ name: "grouped options as text", adr: A.GROUPED, page: P, changes: ["consideredOptionsText", "consideredOptions"], act: (b) => b.type(".freeform-text", 0, "**Group**\n\n* A\n* B", true), check: (f) => f.consideredOptionsText === "**Group**\n\n* A\n* B" },
	{ name: "grouped options turned into one plain list", adr: A.GROUPED, page: P, changes: ["consideredOptionsText", "consideredOptions"], act: (b) => b.type(".freeform-text", 0, "* A\n* B", true), check: (f) => f.consideredOptionsText === "" && f.consideredOptions.map((o) => o.title).join() === "A,B" },
	{ name: "MADR 2: title and a neutral consequence", adr: A.MADR2, page: P, changes: ["title", "consequences"], act: async (b) => { await b.type("#title-container input", 0, "JSON it is", true); await b.type("#consequences-container .new-row textarea", 1, "n"); }, check: (f) => f.title === "JSON it is" && texts(f.decisionOutcome.consequences, "neutral").join() === "n" },
	{ name: "MADR 3: deciders", adr: A.MADR3, page: P, changes: ["decisionMakers"], act: (b) => b.type("#decision-makers", 0, "Only One", true), check: (f) => f.decisionMakers.join() === "Only One" },
	{ name: "YAML errors: the title still saves", adr: A.YAML_ERRORS, page: P, changes: ["title"], act: (b) => b.type("#title-container input", 0, "Fixed Title", true), check: (f) => f.title === "Fixed Title" },
	// ---- basic ----
	{ name: "title", adr: A.MADR4, page: B, changes: ["title"], act: (b) => b.type("#title-container input", 0, "Basic Title", true), check: (f) => f.title === "Basic Title" },
	{ name: "context", adr: A.MADR4, page: B, changes: ["contextAndProblemStatement"], act: (b) => b.type("#auto-grow-context-problem-statement", 0, "ctx", true), check: (f) => f.contextAndProblemStatement === "ctx" },
	{ name: "explanation", adr: A.MADR4, page: B, changes: ["explanation"], act: (b) => b.type("#auto-grow-explanation", 0, "expl", true), check: (f) => f.decisionOutcome.explanation === "expl" },
	{ name: "rename the chosen option", adr: A.MADR4, page: B, changes: ["consideredOptions", "chosenOption"], act: async (b, s) => { await b.click("#edit-icon-container", 0); await answer(s, OPTION_NAME, "Brand new option"); }, check: (f) => f.decisionOutcome.chosenOption === "Brand new option" && f.consideredOptions[0].title === "Brand new option" },
	{ name: "delete another option", adr: A.MADR4, page: B, changes: ["consideredOptions"], act: (b) => b.click("#delete-icon-container", 1), check: (f) => f.consideredOptions.length === 2 },
	{
		name: "delete the chosen option, then choose another (Save is off until then)",
		adr: A.MADR4,
		page: B,
		changes: ["consideredOptions", "chosenOption"],
		act: async (b) => {
			await b.click("#delete-icon-container", 0);
			expect(await b.disabled("#save-button")).toBe(true);
			await b.click("#option-box #text", 0);
		},
		check: (f) => f.consideredOptions.length === 2 && f.decisionOutcome.chosenOption === "Keep the binary format, add an export",
	},
	{ name: "choose another option", adr: A.MADR4, page: B, changes: ["chosenOption"], act: (b) => b.click("#option-box #text", 2), check: (f) => f.decisionOutcome.chosenOption === "SQLite database with a Markdown export" },
	{ name: "add an option", adr: A.MADR4, page: B, changes: ["consideredOptions"], act: async (b, s) => { await b.click("#add-option-icon"); await answer(s, OPTION_NAME, "Brand new option"); }, check: (f) => f.consideredOptions.length === 4 },
	{ name: "TC: benefit on an ADR without TC", adr: A.MADR4, page: B, changes: ["tc"], act: (b) => b.type(".frontmatter-fields textarea", 0, "Basic benefit"), check: (f) => f.tc?.benefit === "Basic benefit" },
	{ name: "TC: remove", adr: A.MADR4_TC, page: B, changes: ["tc"], act: (b) => b.click(".remove-tc"), check: (f) => f.tc === null },
	{ name: "TC: confidence keeps the fields basic mode doesn't show", adr: A.MADR4_TC, page: B, changes: ["tc"], act: (b) => slide(b, "input[type=range]", "4"), check: (f) => f.tc?.confidence === 4 && f.tc.status === "partial" && f.tc.related.join() === "ADR-0003" },
];

/** Edits, then a switch to the other page and back before saving: the edits survive, nothing else changes. */
const SWITCHED: Scenario[] = [
	{
		name: "title, driver, pro, consequence and TC category",
		adr: A.MADR4,
		page: P,
		changes: ["title", "decisionDrivers", "consideredOptions", "consequences", "tc"],
		act: async (b) => {
			await b.type("#title-container input", 0, "T2", true);
			await b.type(DRIVERS, 2, "D3");
			await b.click(".expand-arrow", 0);
			await b.type(`${OPTION} #pros-container .list-text`, 1, "P2");
			await b.type(`${CONSEQUENCE_COLUMN(1)} .new-row textarea`, 0, "G2");
			await choose(b, ".category-select", 0, "automation");
		},
		check: (f) => f.title === "T2" && f.decisionDrivers[2] === "D3" && f.tc?.category === "automation",
	},
	{
		name: "basic: title, TC benefit and renaming the chosen option",
		adr: A.MADR4,
		page: B,
		changes: ["title", "tc", "consideredOptions", "chosenOption"],
		act: async (b, s) => {
			await b.type("#title-container input", 0, "T3", true);
			await b.type(".frontmatter-fields textarea", 0, "ben");
			await b.click("#edit-icon-container", 0);
			await answer(s, OPTION_NAME, "Brand new option");
		},
		check: (f) => f.title === "T3" && f.tc?.benefit === "ben" && f.decisionOutcome.chosenOption === "Brand new option",
	},
	{ name: "removing TC", adr: A.MADR4_TC, page: P, changes: ["tc"], act: (b) => b.click(".remove-tc"), check: (f) => f.tc === null },
	{ name: "prose consequences", adr: A.PROSE_CONSEQUENCES, page: P, changes: ["consequencesText"], act: (b) => b.type("#consequences-text-input", 0, "P!", true), check: (f) => f.decisionOutcome.consequencesText === "P!" },
];

describeInBrowser("one edit, then Save", () => {
	const session = useWebview();

	async function run(scenario: Scenario, switchPages: boolean, eol: "LF" | "CRLF") {
		const { bridge } = session;
		const name = "0001-a.md";
		const adr = eol === "CRLF" ? A.crlf(scenario.adr) : scenario.adr;
		addAdrs({ [name]: adr });
		session.viewMode = scenario.page;
		await openAdr(session, name);
		await scenario.act(bridge, session);
		if (switchPages) {
			for (let i = 0; i < 2; i++) {
				await bridge.click("#toggle-container .toggle");
				await bridge.until("the other page", async () => (await bridge.count("#title-container input")) === 1);
			}
		}
		await save(session);
		const text = fileText(name)!;
		// The file keeps its line ending: no bare LF in a CRLF file, no CR in an LF one.
		expect(eol === "CRLF" ? /(^|[^\r])\n/.test(text) : text.includes("\r")).toBe(false);
		const saved = readAdr(text).fields;
		expect(differingFields(readAdr(adr).fields, saved).sort()).toEqual([...scenario.changes].sort());
		if (scenario.check) {
			expect(scenario.check(saved)).toBeTruthy();
		}
		// Only "ADR saved" and, for a new title, the rename question; a warning would mean a field wasn't saved.
		expect(shown().filter((m) => !m.startsWith("ADR saved.") && !m.startsWith("The title changed."))).toEqual([]);
		expect(bridge.problems).toEqual([]);
	}

	describe.each(["LF", "CRLF"] as const)("%s", (eol) => {
		test.each(SCENARIOS.map((s) => [`${s.page === P ? "professional" : "basic"}: ${s.name}`, s] as const))("%s", (_, s) => run(s, false, eol));
		test.each(SWITCHED.map((s) => [s.name, s] as const))("%s, switching pages before saving", (_, s) => run(s, true, eol));
	});
});
