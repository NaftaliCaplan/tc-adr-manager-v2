/**
 * Field edits the writer tests apply to every corpus file. Shared with the ad hoc runs over the
 * private ADRs, so both exercise exactly the same cases.
 */
import type { IncomingFields } from "../../adr/write";

/** Single-field edits applied to every corpus file; each one is verified by the writer itself. */
export const MUTATIONS: [string, (f: IncomingFields) => void][] = [
	["status", (f) => (f.status = "superseded")],
	["date", (f) => (f.date = "2026-12-13")],
	["decision makers", (f) => (f.decisionMakers = [...f.decisionMakers, "New Person"])],
	["consulted cleared", (f) => (f.consulted = [])],
	["title", (f) => (f.title = "A brand new title")],
	["context appended", (f) => (f.contextAndProblemStatement += "\n\nOne more paragraph.")],
	["context cleared", (f) => (f.contextAndProblemStatement = "")],
	["driver added", (f) => f.decisionDrivers.push("A new driver")],
	["first driver removed", (f) => f.decisionDrivers.splice(0, 1)],
	["drivers reversed", (f) => f.decisionDrivers.reverse()],
	["drivers cleared", (f) => (f.decisionDrivers = [])],
	["first option renamed", (f) => f.consideredOptions.length && (f.consideredOptions[0].title = "Renamed option")],
	["last option removed", (f) => f.consideredOptions.pop()],
	[
		"option added with arguments",
		(f) => f.consideredOptions.push({ title: "Brand new option", description: "", args: [{ kind: "good", text: "it is new" }] }),
	],
	["option added bare", (f) => f.consideredOptions.push({ title: "Bare option", description: "", args: [] })],
	["first option argument added", (f) => f.consideredOptions[0]?.args.push({ kind: "bad", qualifier: "deferred", text: "later" })],
	["first option arguments cleared", (f) => f.consideredOptions[0] && (f.consideredOptions[0].args = [])],
	["first option description", (f) => f.consideredOptions[0] && (f.consideredOptions[0].description = "Described now.")],
	["options text", (f) => f.consideredOptionsText && (f.consideredOptionsText += "\n\nAnother option paragraph.")],
	["chosen option changed", (f) => f.consideredOptions[1] && (f.decisionOutcome.chosenOption = f.consideredOptions[1].title)],
	["chosen option cleared", (f) => (f.decisionOutcome.chosenOption = "")],
	["explanation changed", (f) => (f.decisionOutcome.explanation = "it was simply the best fit")],
	["explanation cleared", (f) => (f.decisionOutcome.explanation = "")],
	["consequence added", (f) => f.decisionOutcome.consequences.push({ kind: "good", text: "a new upside" })],
	["consequences cleared", (f) => (f.decisionOutcome.consequences = [])],
	["neutral consequence added", (f) => f.decisionOutcome.consequences.push({ kind: "neutral", text: "a side effect" })],
	["consequences text set", (f) => (f.decisionOutcome.consequencesText = "Builds get faster.\n\nTests take longer.")],
	["consequences text cleared", (f) => (f.decisionOutcome.consequencesText = "")],
	["confirmation set", (f) => (f.decisionOutcome.confirmation = "Checked in review.")],
	["confirmation cleared", (f) => (f.decisionOutcome.confirmation = "")],
	["more information set", (f) => (f.moreInformation = "See the wiki.")],
	["more information cleared", (f) => (f.moreInformation = "")],
	["tech debt added", (f) => f.knownTechDebt.push("Retry logic is missing")],
	["links added", (f) => f.links.push("[Docs](https://example.com)")],
	["tc removed", (f) => (f.tc = null)],
	[
		"tc confidence",
		(f) =>
			(f.tc = {
				...(f.tc ?? { benefit: "b", category: "modularity", conditions: "c", signals: [], signalsNote: "", status: "anticipated", related: [] }),
				confidence: 4,
			}),
	],
];


/** Edits combined in pairs: removals, insertions and outcome changes that can meet in one save. */
export const PAIR_EDITS: [string, (f: IncomingFields) => void][] = [
	["context cleared", (f) => (f.contextAndProblemStatement = "")],
	["context changed", (f) => (f.contextAndProblemStatement = "C2")],
	["title changed", (f) => (f.title = "T2")],
	["drivers cleared", (f) => (f.decisionDrivers = [])],
	["driver added", (f) => (f.decisionDrivers = [...f.decisionDrivers, "d"])],
	["options cleared", (f) => (f.consideredOptions = [])],
	["first option removed", (f) => f.consideredOptions.splice(0, 1)],
	["first option renamed", (f) => f.consideredOptions[0] && (f.consideredOptions[0].title = "Renamed")],
	["first option arguments cleared", (f) => f.consideredOptions[0] && (f.consideredOptions[0].args = [])],
	["all option sections emptied", (f) => f.consideredOptions.forEach((o) => ((o.args = []), (o.description = "")))],
	[
		"option ensured",
		(f) =>
			f.consideredOptions.length === 0 &&
			f.consideredOptions.push({ title: "A", description: "", args: [{ kind: "good", text: "g" }] }),
	],
	["chosen option changed", (f) => (f.decisionOutcome.chosenOption = f.consideredOptions[1]?.title ?? "X")],
	["explanation changed", (f) => (f.decisionOutcome.explanation = "new reason")],
	["explanation cleared", (f) => (f.decisionOutcome.explanation = "")],
	["outcome cleared", (f) => ((f.decisionOutcome.chosenOption = ""), (f.decisionOutcome.explanation = ""))],
	["consequences cleared", (f) => (f.decisionOutcome.consequences = [])],
	["consequence added", (f) => f.decisionOutcome.consequences.push({ kind: "good", text: "x" })],
	["confirmation cleared", (f) => (f.decisionOutcome.confirmation = "")],
	["confirmation set", (f) => (f.decisionOutcome.confirmation = "C.")],
	["more information cleared", (f) => (f.moreInformation = "")],
	["more information set", (f) => (f.moreInformation = "M.")],
	["tech debt added", (f) => f.knownTechDebt.push("t")],
	["links cleared", (f) => (f.links = [])],
	["link added", (f) => f.links.push("[l](u)")],
];
