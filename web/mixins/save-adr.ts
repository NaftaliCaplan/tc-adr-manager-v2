// Vue mixin which holds the ADR values a view saves (see src/adr/editor-fields.ts)
import { defineComponent } from "vue";
import { EditorFields, editorFields, savePayload, WebviewAdr } from "../../src/adr/editor-fields";
import vscode from "./vscode-api-mixin";

export default defineComponent({
	mixins: [vscode],
	data() {
		return {
			...editorFields({}),
			validated: false,
			// Whether the ADR's file is as the editor was given it ("ok"), changed outside the
			// editor while it has unsaved edits ("changed", naming `changedFields`), or gone ("missing").
			fileState: "ok" as "ok" | "changed" | "missing",
			changedFields: "",
		};
	},
	computed: {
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
				["Decision-makers", this.decisionMakers],
				["Consulted", this.consulted],
				["Informed", this.informed],
				["Decision Drivers", any(this.decisionDrivers)],
				["Option descriptions", this.consideredOptions.some((o) => o.description)],
				["Pros and Cons", this.consideredOptions.some((o) => any(o.pros) || any(o.neutral) || any(o.cons))],
				[
					"Consequences",
					any(outcome.consequences.good) ||
						any(outcome.consequences.neutral) ||
						any(outcome.consequences.bad) ||
						outcome.consequencesText.trim() !== "",
				],
				["Confirmation", outcome.confirmation],
				["More Information", this.moreInformation],
				["Known Tech Debt", any(this.knownTechDebt)],
				["Links", any(this.links)],
				["TC status", this.tc?.status],
				["TC related decisions", any(this.tc?.related)],
				["TC signals note", this.tc?.signals?.note],
			];
			return hidden.filter(([, value]) => Boolean(value)).map(([name]) => name);
		},
		/** Nygard ADRs are shown, not edited: no inputs, no saving, no mode switch (ADR-0009). */
		readOnly(): boolean {
			return this.format === "nygard";
		},
		/**
		 * Everything the view components send to the extension when switching editor mode, so the
		 * other mode opens with the same values.
		 */
		modeSwitchPayload(): EditorFields {
			return editorFields(this);
		},
	},
	methods: {
		/**
		 * Saves the values of the MADR template in the view component's data variables.
		 * @param fields The values of the ADR fields
		 */
		getInput(fields: Partial<WebviewAdr>) {
			Object.assign(this, editorFields(fields));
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
		 * Sends a message to the extension to create the ADR as a new Markdown file in the ADR
		 * directory. Both editors send every field: values the basic editor doesn't show (kept
		 * from the professional one) are part of the new ADR.
		 * @param type "createBasicAdr" or "createProfessionalAdr"
		 */
		createAdr(type: string) {
			this.sendMessage(type, JSON.stringify(this.savePayload()));
		},
		/** Sends the editor's values to the extension to be saved into the ADR's file. */
		saveAdr() {
			this.sendMessage("saveAdr", JSON.stringify({ adr: this.savePayload() }));
		},
		/** The editor's values as the extension saves them. */
		savePayload() {
			return savePayload(editorFields(this));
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
				// Same fields, file format as it is now (after an upgrade, say).
				case "fileInfo": {
					this.format = message.format;
					this.frontmatterProblems = message.frontmatterProblems;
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
});
