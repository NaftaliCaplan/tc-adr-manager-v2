/**
 * One-shot generator for the fixtures in this folder: ADRs exactly as the v0.2.4 extension's
 * Add ADR editor writes them. It mirrors `createBasicAdr` / `createProfessionalAdr`
 * (src/extension-functions.ts): build an ArchitecturalDecisionRecord from the editor's fields,
 * call `cleanUp()`, then `adr2md(adr, mode)`. Those functions import `vscode`, so they can't run here.
 *
 * Jest is the runner because the old parser only loads through Jest's ESM transform (antlr4):
 *   npx jest --testRegex "generate\.fixtures\.ts$" --testPathIgnorePatterns=dist
 * The old parser is removed in Phase 2 step 5; this generator goes with it, and the
 * committed .md files stay as the record of what v0.2.4 produced.
 */
import * as fs from "fs";
import * as path from "path";
import { ArchitecturalDecisionRecord } from "../../../plugins/classes";
import { adr2md } from "../../../plugins/parser.js";
import { TcAnnotation } from "../../../plugins/tc-types";

type Option = { title: string; description: string; pros: string[]; neutral: string[]; cons: string[] };
const option = (title: string, rest: Partial<Option> = {}): Option => ({
	title,
	description: "",
	pros: [],
	neutral: [],
	cons: [],
	...rest,
});

/** Same mapping as `getAdrObjectFromFields` in src/extension-functions.ts. */
function adrFrom(fields: {
	title: string;
	date?: string;
	status?: string;
	decisionMakers?: string[];
	consulted?: string[];
	informed?: string[];
	contextAndProblemStatement: string;
	decisionDrivers?: string[];
	consideredOptions: Option[];
	chosenOption: string;
	explanation: string;
	consequences?: { good: string[]; bad: string[] };
	confirmation?: string;
	moreInformation?: string;
	links?: string[];
	tc?: TcAnnotation;
}) {
	const adr = new ArchitecturalDecisionRecord({
		yaml: "",
		title: fields.title,
		date: fields.date ?? "",
		status: fields.status ?? "",
		decisionMakers: fields.decisionMakers ?? [],
		consulted: fields.consulted ?? [],
		informed: fields.informed ?? [],
		contextAndProblemStatement: fields.contextAndProblemStatement,
		decisionDrivers: fields.decisionDrivers || [],
		consideredOptions: fields.consideredOptions,
		decisionOutcome: {
			chosenOption: fields.chosenOption,
			explanation: fields.explanation,
			consequences: fields.consequences ?? { good: [], bad: [] },
			confirmation: fields.confirmation ?? "",
		},
		moreInformation: fields.moreInformation ?? "",
		links: fields.links || [],
		tc: fields.tc,
	});
	adr.cleanUp();
	return adr;
}

const FIXTURES: [string, "basic" | "professional", Parameters<typeof adrFrom>[0]][] = [
	[
		"0001-use-postgres-for-notes.md",
		"basic",
		{
			title: "Use Postgres for notes",
			contextAndProblemStatement: "Notes are stored in flat files and search is slow. Which database should store them?",
			consideredOptions: [option("Postgres"), option("SQLite"), option("Keep flat files")],
			chosenOption: "Postgres",
			explanation: "it has full-text search built in and the team already runs it.",
		},
	],
	[
		"0002-cache-search-results.md",
		"basic",
		{
			title: "Cache search results",
			contextAndProblemStatement: "Repeated searches hit the database every time.",
			consideredOptions: [option("In-memory cache"), option("No cache")],
			chosenOption: "In-memory cache",
			explanation: "most searches repeat within a minute.",
			tc: {
				benefit: "Search stays fast as notes grow, and the cache is one module that's easy to remove",
				category: "modularity",
				conditions: "Holds while searches repeat often and the cache doesn't hold stale notes",
				signals: { tags: ["reduced-change-scope"] },
				confidence: 3,
			},
		},
	],
	[
		"0003-sync-over-websockets.md",
		"professional",
		{
			title: "Sync over websockets",
			status: "proposed",
			contextAndProblemStatement: "Devices poll the server for changes every 30 seconds.",
			consideredOptions: [option("Websockets"), option("Keep polling")],
			chosenOption: "Websockets",
			explanation: "changes arrive at once and the server does less work.",
		},
	],
	[
		"0004-store-attachments-in-object-storage.md",
		"professional",
		{
			title: "Store attachments in object storage",
			status: "accepted",
			date: "2026-02-14",
			decisionMakers: ["Sam Rivera", "Alex Kim"],
			consulted: ["Jordan Lee"],
			informed: ["the mobile team"],
			contextAndProblemStatement:
				"Attachments are stored in the database, which makes backups slow.\n\nThe database is also the most expensive storage we pay for.",
			decisionDrivers: ["Backups must finish in under an hour", "Attachments must survive a database restore"],
			consideredOptions: [
				option("Object storage", {
					description: "Store files in an S3-compatible bucket and keep only keys in the database.",
					pros: ["backups shrink to the metadata", "storage is cheap"],
					neutral: ["needs a second set of credentials"],
					cons: ["two systems must stay in step"],
				}),
				option("Keep files in the database", { pros: ["one system"], cons: ["backups stay slow"] }),
				option("Local disk"),
			],
			chosenOption: "Object storage",
			explanation: "* backups get fast\n* storage costs drop",
			consequences: {
				good: ["backups take minutes instead of hours"],
				bad: ["deleting a note must also delete its files"],
			},
			confirmation: "A nightly job checks that every attachment key in the database exists in the bucket.",
			moreInformation: "Revisit if we move away from S3-compatible storage. See ADR-0001.",
			links: ["Refines [ADR-0001](0001-use-postgres-for-notes.md)"],
			tc: {
				benefit: "Backups stay fast as attachments grow, and storage can't fill the database",
				category: "abstraction",
				conditions: "Holds while the bucket and the database are only linked by keys",
				signals: { tags: ["reduced-change-scope", "interface-stability"], note: "Watch backup duration monthly" },
				confidence: 4,
				status: "anticipated",
				related: ["ADR-0001"],
			},
		},
	],
];

test("generate extension-made ADR fixtures with the v0.2.4 writer", () => {
	for (const [name, mode, fields] of FIXTURES) {
		fs.writeFileSync(path.join(__dirname, name), adr2md(adrFrom(fields), mode));
	}
});
