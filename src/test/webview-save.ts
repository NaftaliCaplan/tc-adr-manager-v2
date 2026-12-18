/**
 * Simulates the webview's save message, so tests can run the whole open-edit-save path
 * without a browser. Keep in step with `saveAdr()` in web/mixins/save-adr.ts.
 */
import type { WebviewAdr, WebviewSave } from "../adr/webview";
import { webviewTcHasContent } from "../adr/webview-tc";

/** What `saveAdr()` in web/mixins/save-adr.ts sends for the values the webview holds. */
export function webviewSave(w: WebviewAdr): WebviewSave {
	const split = (s: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);
	return JSON.parse(
		JSON.stringify({
			title: w.title,
			date: w.date,
			status: w.status,
			decisionMakers: split(w.deciders),
			consulted: split(w.consulted),
			informed: split(w.informed),
			contextAndProblemStatement: w.contextAndProblemStatement,
			decisionDrivers: w.decisionDrivers,
			consideredOptions: w.consideredOptions.map((o) => ({ ...o, neutral: o.neutral ?? [] })),
			consideredOptionsText: w.consideredOptionsText,
			decisionOutcome: {
				chosenOption: w.decisionOutcome.chosenOption,
				explanation: w.decisionOutcome.explanation,
				consequences: {
					good: w.decisionOutcome.positiveConsequences,
					neutral: w.decisionOutcome.neutralConsequences,
					bad: w.decisionOutcome.negativeConsequences,
				},
				confirmation: w.decisionOutcome.confirmation,
			},
			moreInformation: w.technicalStory,
			knownTechDebt: w.knownTechDebt,
			links: w.links,
			tc: webviewTcHasContent(w.tc) ? w.tc : undefined,
		})
	);
}
