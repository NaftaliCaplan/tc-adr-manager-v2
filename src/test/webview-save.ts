/**
 * Simulates the webview's save message, so tests can run the whole open-edit-save path
 * without a browser. Keep in step with `saveAdr()` in web/mixins/save-adr.ts.
 */
import type { WebviewAdr, WebviewSave } from "../adr/webview";

/** What `saveAdr()` in web/mixins/save-adr.ts sends for the values the webview holds. */
export function webviewSave(w: WebviewAdr): WebviewSave {
	const split = (s: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);
	const tc = w.tc;
	const tcHasContent =
		tc &&
		(tc.benefit ||
			tc.category ||
			tc.conditions ||
			tc.status ||
			(tc.confidence && tc.confidence !== 3) ||
			tc.signals?.tags?.length ||
			tc.signals?.note ||
			tc.related?.length);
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
				consequences: { good: w.decisionOutcome.positiveConsequences, bad: w.decisionOutcome.negativeConsequences },
				confirmation: w.decisionOutcome.confirmation,
			},
			moreInformation: w.technicalStory,
			links: w.links,
			tc: tcHasContent ? tc : undefined,
		})
	);
}
