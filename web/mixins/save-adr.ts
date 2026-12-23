//@ts-nocheck
// Vue mixin which holds all the data used by the webview to save a new/edited ADR
import { TcAnnotation } from "../../src/plugins/tc-types";
import { ALL_REQUIRED } from "../../src/adr/selection";
import { webviewTcHasContent } from "../../src/adr/webview-tc";

export default {
	data() {
		return {
			validated: false,
			yaml: "",
			title: "",
			date: "",
			status: "",
			deciders: "",
			consulted: "",
			informed: "",
			technicalStory: "",
			contextAndProblemStatement: "",
			decisionDrivers: [] as string[],
			consideredOptions: [] as {
				title: string;
				description: string;
				pros: string[];
				neutral: string[];
				cons: string[];
			}[],
			decisionOutcome: {
				chosenOption: "",
				explanation: "",
				positiveConsequences: [] as string[],
				neutralConsequences: [] as string[],
				negativeConsequences: [] as string[],
				unlabelledConsequences: 0,
				confirmation: "",
			},
			knownTechDebt: [] as string[],
			// Sections the editor shows as text (see TemplateFreeformTextSection.vue).
			consideredOptionsText: "",
			optionsFreeform: false,
			outcomeFreeform: false,
			links: [] as string[],
			tc: {
				benefit: "",
				category: "",
				conditions: "",
				signals: {
					tags: [] as string[],
					note: "",
				},
				confidence: 3,
				status: "",
				related: [] as string[],
			} as Partial<TcAnnotation>,
			fullPath: "",
			// Carried between editor modes; see adr-data.ts.
			chosenIndex: -1,
			required: { ...ALL_REQUIRED },
			frontmatterProblems: [] as string[],
			// Whether the ADR's file is as the editor was given it ("ok"), changed outside the
			// editor while it has unsaved edits ("changed", naming `changedFields`), or gone ("missing").
			fileState: "ok" as "ok" | "changed" | "missing",
			changedFields: "",
		};
	},
	computed: {
		/**
		 * Returns the TC annotation object if the user has filled out any of its fields,
		 * otherwise undefined so that ADRs without a TC annotation are not polluted with
		 * empty tc-* YAML keys.
		 */
		tcForSaving() {
			return webviewTcHasContent(this.tc) ? this.tc : undefined;
		},
		/**
		 * Names of the fields that have content but aren't shown in the basic editor. Saving from the
		 * basic editor keeps them as they are.
		 */
		hiddenInBasic(): string[] {
			const any = (list: string[] | undefined) => (list ?? []).some((x) => x.trim() !== "");
			const outcome = this.decisionOutcome;
			const hidden: [string, unknown][] = [
				["Status", this.status],
				["Date", this.date],
				["Decision-makers", this.deciders],
				["Consulted", this.consulted],
				["Informed", this.informed],
				["Decision Drivers", any(this.decisionDrivers)],
				["Option descriptions", this.consideredOptions.some((o) => o.description)],
				["Pros and Cons", this.consideredOptions.some((o) => any(o.pros) || any(o.neutral) || any(o.cons))],
				[
					"Consequences",
					any(outcome.positiveConsequences) || any(outcome.neutralConsequences) || any(outcome.negativeConsequences),
				],
				["Confirmation", outcome.confirmation],
				["More Information", this.technicalStory],
				["Known Tech Debt", any(this.knownTechDebt)],
				["Links", any(this.links)],
			];
			return hidden.filter(([, value]) => Boolean(value)).map(([name]) => name);
		},
		/**
		 * Everything the view components send to the extension when switching editor mode, so the
		 * other mode opens with the same values.
		 */
		modeSwitchPayload() {
			return {
				yaml: this.yaml,
				title: this.title,
				date: this.date,
				status: this.status,
				deciders: this.deciders,
				consulted: this.consulted,
				informed: this.informed,
				technicalStory: this.technicalStory,
				contextAndProblemStatement: this.contextAndProblemStatement,
				decisionDrivers: this.decisionDrivers,
				consideredOptions: this.consideredOptions,
				decisionOutcome: this.decisionOutcome,
				consideredOptionsText: this.consideredOptionsText,
				optionsFreeform: this.optionsFreeform,
				outcomeFreeform: this.outcomeFreeform,
				knownTechDebt: this.knownTechDebt,
				links: this.links,
				tc: this.tc,
				fullPath: this.fullPath,
				chosenIndex: this.chosenIndex,
				required: this.required,
				frontmatterProblems: this.frontmatterProblems,
			};
		},
	},
	methods: {
		/**
		 * Saves the values of the MADR template in the view component's data variables.
		 * @param fields The values of the ADR fields
		 */
		getInput(fields: {
			yaml: string;
			title: string;
			date: string;
			status: string;
			deciders: string;
			consulted?: string;
			informed?: string;
			technicalStory: string;
			contextAndProblemStatement: string;
			decisionDrivers: string[];
			consideredOptions: {
				title: string;
				description: string;
				pros: string[];
				neutral?: string[];
				cons: string[];
			}[];
			decisionOutcome: {
				chosenOption: string;
				explanation: string;
				positiveConsequences: string[];
				negativeConsequences: string[];
				confirmation?: string;
			};
			links: string[];
			tc?: Partial<TcAnnotation>;
			fullPath: string;
			consideredOptionsText?: string;
			knownTechDebt?: string[];
			optionsFreeform?: boolean;
			outcomeFreeform?: boolean;
			chosenIndex?: number;
			required?: typeof ALL_REQUIRED;
			frontmatterProblems?: string[];
		}) {
			this.yaml = fields.yaml;
			this.title = fields.title;
			this.date = fields.date;
			this.status = fields.status;
			this.deciders = fields.deciders ?? "";
			this.consulted = fields.consulted ?? "";
			this.informed = fields.informed ?? "";
			this.technicalStory = fields.technicalStory ?? "";
			this.contextAndProblemStatement = fields.contextAndProblemStatement;
			this.decisionDrivers = fields.decisionDrivers;
			this.consideredOptions = (fields.consideredOptions ?? []).map((o) => ({
				...o,
				neutral: o.neutral ?? [],
			}));
			this.decisionOutcome = {
				...fields.decisionOutcome,
				confirmation: fields.decisionOutcome.confirmation ?? "",
			};
			this.links = fields.links;
			this.knownTechDebt = fields.knownTechDebt ?? [];
			this.tc = fields.tc ?? this.tc;
			this.fullPath = fields.fullPath;
			this.consideredOptionsText = fields.consideredOptionsText ?? "";
			this.optionsFreeform = fields.optionsFreeform ?? false;
			this.outcomeFreeform = fields.outcomeFreeform ?? false;
			this.chosenIndex = fields.chosenIndex ?? -1;
			this.required = { ...ALL_REQUIRED, ...(fields.required ?? {}) };
			this.frontmatterProblems = fields.frontmatterProblems ?? [];
		},
		/**
		 * Sets the validated flag to true if the template has been filled out properly, thus enabling the
		 * "Create/Save ADR" button.
		 */
		enableButton() {
			this.validated = true;
		},
		/**
		 * Sets the validated flag to false if the template has not been filled out properly, thus disabling the
		 * "Create/Save ADR" button.
		 */
		disableButton() {
			this.validated = false;
		},
		/**
		 * Sends a message to the extension to create and save the ADR as a Markdown file
		 * in the ADR directory.
		 */
		createAdr(type: string) {
			if (type === "createBasicAdr") {
				this.sendMessage(
					type,
					JSON.stringify({
						yaml: this.yaml,
						title: this.title,
						contextAndProblemStatement: this.contextAndProblemStatement,
						// Ensure neutral is present for MADR 4.0 data model
						consideredOptions: this.consideredOptions.map((o: any) => ({
							...o,
							neutral: o.neutral ?? [],
						})),
						chosenOption: this.decisionOutcome.chosenOption,
						explanation: this.decisionOutcome.explanation,
						tc: this.tcForSaving,
					})
				);
			} else {
				// Map webview legacy fields to MADR 4.0 data model for the extension
				this.sendMessage(
					type,
					JSON.stringify({
						yaml: this.yaml,
						title: this.title,
						date: this.date,
						status: this.status,
						decisionMakers: this.deciders ? this.deciders.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
						consulted: this.consulted ? this.consulted.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
						informed: this.informed ? this.informed.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
						contextAndProblemStatement: this.contextAndProblemStatement,
						decisionDrivers: this.decisionDrivers,
						consideredOptions: this.consideredOptions.map((o: any) => ({
							...o,
							neutral: o.neutral ?? [],
						})),
						decisionOutcome: {
							chosenOption: this.decisionOutcome.chosenOption,
							explanation: this.decisionOutcome.explanation,
							consequences: {
								good: this.decisionOutcome.positiveConsequences ?? [],
								neutral: this.decisionOutcome.neutralConsequences ?? [],
								bad: this.decisionOutcome.negativeConsequences ?? [],
							},
							confirmation: this.decisionOutcome.confirmation ?? "",
						},
						moreInformation: this.technicalStory ?? "",
						knownTechDebt: this.knownTechDebt.filter((item: string) => item),
						links: this.links.filter((link: string) => link),
						tc: this.tcForSaving,
					})
				);
			}
		},
		/** Sends the editor's values to the extension to be saved into the ADR's file. */
		saveAdr() {
			this.sendMessage("saveAdr", JSON.stringify({ adr: this.savePayload() }));
		},
		/** The editor's values as the extension saves them (see WebviewSave in src/adr/webview.ts). */
		savePayload() {
			return {
				yaml: this.yaml,
				title: this.title,
				oldTitle: this.oldTitle,
				date: this.date,
				status: this.status,
				// Map webview legacy fields back to MADR 4.0 data model
				decisionMakers: this.deciders ? this.deciders.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
				consulted: this.consulted ? this.consulted.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
				informed: this.informed ? this.informed.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
				contextAndProblemStatement: this.contextAndProblemStatement,
				decisionDrivers: this.decisionDrivers,
				consideredOptions: (this.consideredOptions ?? []).map((o: any) => ({
					...o,
					neutral: o.neutral ?? [],
				})),
				consideredOptionsText: this.consideredOptionsText,
				decisionOutcome: {
					chosenOption: this.decisionOutcome.chosenOption,
					explanation: this.decisionOutcome.explanation,
					consequences: {
						good: this.decisionOutcome.positiveConsequences ?? [],
						neutral: this.decisionOutcome.neutralConsequences ?? [],
						bad: this.decisionOutcome.negativeConsequences ?? [],
					},
					confirmation: this.decisionOutcome.confirmation ?? "",
				},
				// technicalStory has no MADR 4.0 equivalent — store in moreInformation for round-trip
				moreInformation: this.technicalStory ?? "",
				knownTechDebt: this.knownTechDebt.filter((item: string) => item),
				links: this.links,
				tc: this.tcForSaving,
				fullPath: this.fullPath,
			};
		},
		/**
		 * Sends a message to the extension to open the ADR in the text editor.
		 */
		openEditor() {
			this.sendMessage("requestEdit", { fullPath: this.fullPath });
		},
		/**
		 * Update the height of 'Context and Problem Statement' and 'Explanation' textareas when the input gets large.
		 */
		updateTextAreaHeight() {
			const cps = document.getElementById("auto-grow-context-problem-statement")!;
			cps.addEventListener("input", () => {
				cps.style.height = "auto";
				cps.style.height = `${cps.scrollHeight}px`;
			});
			const explanation = document.getElementById("auto-grow-explanation")!;
			explanation.addEventListener("input", () => {
				explanation.style.height = "auto";
				explanation.style.height = `${explanation.scrollHeight}px`;
			});
		},
	},
	mounted() {
		// add listeners to receive data from extension
		window.addEventListener("message", (event) => {
			const message = event.data;
			switch (message.command) {
				case "fetchAdrValues": {
					this.getInput(JSON.parse(message.adr));
					break;
				}
				case "saveSuccessful": {
					this.fullPath = message.newPath;
					break;
				}
				// The ADR's file changed outside the editor: the extension asks for the editor's
				// values, to reload silently if there are no unsaved edits.
				case "fileChanged": {
					this.sendMessage("currentEdits", JSON.stringify({ adr: this.savePayload() }));
					break;
				}
				case "fileStatus": {
					this.fileState = message.state;
					this.changedFields = message.fields;
					break;
				}
			}
		});
	},
};
