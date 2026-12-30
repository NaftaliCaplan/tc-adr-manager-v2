// Vue mixin which holds the ADR values a MADR template component edits (see src/adr/editor-fields.ts)
import { defineComponent } from "vue";
import { deleteOption as dropOption, moveOption, pickOption, renameOption } from "../../src/adr/selection";
import { EditorFields, editorFields, WebviewAdr } from "../../src/adr/editor-fields";
import vscode from "./vscode-api-mixin";

export default defineComponent({
	mixins: [vscode],
	data() {
		// The chosen option's index is `selectedIndex` here (the option sections bind to it).
		const { chosenIndex: _, ...fields } = editorFields({});
		return {
			...fields,
			selectedIndex: -1,
			// Title of the chosen option when it was last selected, so an inline rename can tell
			// whether the chosen text was that title (see renameOption).
			selectedTitle: "",
			valid: {
				title: false,
				contextAndProblemStatement: false,
				consideredOptions: false,
				chosenOption: false,
				explanation: false,
			},
			// Key that re-renders the sections each time an ADR's values arrive (opening or reloading it)
			dataFetched: 0,
		};
	},
	computed: {
		/**
		 * The values the view saves. Built from every field, so any change (including ones a
		 * section makes in place, such as an option's pros) re-sends them (see the watcher).
		 */
		currentFields(): EditorFields {
			return { ...editorFields(this), chosenIndex: this.selectedIndex };
		},
	},
	methods: {
		/**
		 * Fills the fields with the values of an ADR (opening or reloading it, or switching editor mode).
		 */
		fillFields(adr: Partial<WebviewAdr>) {
			const { chosenIndex, ...fields } = editorFields(adr);
			Object.assign(this, fields);
			// Opening an ADR never changes what its `Chosen option:` line says (see editorFields).
			this.applySelection({ index: chosenIndex, chosen: this.decisionOutcome.chosenOption });
			this.dataFetched++;
			this.validateAll();
		},
		/**
		 * Handles the selection of options using clicks and validates that an option has been chosen.
		 * @param index The index of the clicked option
		 */
		selectOption(index: number) {
			this.applySelection(pickOption(this.selection(), this.consideredOptions.map((o) => o.title), index));
		},
		/** The current selection (see src/adr/selection.ts). */
		selection() {
			return { index: this.selectedIndex, chosen: this.decisionOutcome.chosenOption };
		},
		/** Makes `sel` the current selection and revalidates. */
		applySelection(sel: { index: number; chosen: string }) {
			this.selectedIndex = sel.index;
			this.decisionOutcome.chosenOption = sel.chosen;
			this.selectedTitle = sel.index !== -1 ? this.consideredOptions[sel.index]?.title ?? "" : "";
			this.validate("consideredOptions");
			this.validate("chosenOption");
		},
		/**
		 * Keeps the same option chosen after dragging.
		 * @param evt The drag event (old and new index of the dragged option)
		 */
		checkSelection(evt: { oldIndex: number; newIndex: number }) {
			this.applySelection(moveOption(this.selection(), evt.oldIndex, evt.newIndex));
		},
		/**
		 * The title of option `index` was edited in place; the chosen text follows it if it was that title.
		 * @param index The index of the edited option
		 */
		optionTitleEdited(index: number) {
			if (index === this.selectedIndex) {
				this.applySelection(
					renameOption(this.selection(), index, this.selectedTitle, this.consideredOptions[index].title)
				);
			}
			this.validate("consideredOptions");
		},
		/**
		 * Removes the considered option with the specified index from the list of considered options.
		 * @param index The index of the option to be deleted
		 */
		deleteOption(index: number) {
			this.consideredOptions.splice(index, 1);
			this.applySelection(dropOption(this.selection(), index));
		},
		/**
		 * Sends a message to the extension to ask the user for a title when adding a new option.
		 */
		addOption() {
			this.sendMessage("addOption");
		},
		/**
		 * Sends a message to the extension to prompt the user to enter a new name for the option.
		 * @param option The option to edit
		 */
		editOption(option: { title: string; index: number }) {
			this.sendMessage("requestBasicOptionEdit", { currentTitle: option.title, index: option.index });
		},
		/**
		 * Validates every required field of the ADR.
		 */
		validateAll() {
			this.validate("title");
			this.validate("contextAndProblemStatement");
			this.validate("consideredOptions");
			this.validate("chosenOption");
			this.validate("explanation");
		},
		/**
		 * Validates a specified field of the ADR and sets a flag for each field.
		 * The user can click on the "Create ADR" button iff all fields are valid,
		 * i.e. iff all properties of this.valid have the value true.
		 * @param field The ADR field to be validated
		 */
		validate(field: string) {
			// A field the file doesn't have isn't required (see RequiredFields in src/adr/selection.ts).
			const filled = (value: string) => value.trim() !== "";
			switch (field) {
				case "title":
					this.valid.title = !this.required.title || filled(this.title);
					break;
				case "contextAndProblemStatement":
					this.valid.contextAndProblemStatement =
						!this.required.contextAndProblemStatement || filled(this.contextAndProblemStatement);
					break;
				case "consideredOptions":
					// An option without a title can never be saved (the writer would refuse it), required or not.
					this.valid.consideredOptions =
						(!this.required.consideredOptions || this.consideredOptions.length > 0) &&
						this.consideredOptions.every((option) => filled(option.title));
					break;
				case "chosenOption":
					// The chosen text is either the file's own or the title of an option the user picked.
					this.valid.chosenOption = !this.required.chosenOption || filled(this.decisionOutcome.chosenOption);
					break;
				case "explanation":
					this.valid.explanation = !this.required.explanation || filled(this.decisionOutcome.explanation);
					break;
			}
			this.sendInput();
		},
		/**
		 * Sends the ADR data from the template component to the view component.
		 * If all required fields of the template have been filled out, the "Create/Edit ADR" button
		 * will be enabled.
		 */
		sendInput() {
			this.$emit("sendInput", this.currentFields);
			if (Object.values(this.valid).every((value) => value)) {
				this.$emit("validated");
			} else {
				this.$emit("invalidated");
			}
		},
	},
	watch: {
		// Validation sends the values too, but not every field is validated (TC, free-form text,
		// in-place list edits).
		currentFields() {
			this.sendInput();
		},
	},
	mounted() {
		// add listeners to receive data from extension
		window.addEventListener("message", (event) => {
			const message = event.data;
			switch (message.command) {
				case "addOption": {
					this.consideredOptions.push({ title: message.option, description: "", pros: [], neutral: [], cons: [] });
					// A new ADR's first option is chosen for you; an ADR whose file names no chosen
					// option doesn't get a `Chosen option:` line unless you click one.
					if (this.consideredOptions.length === 1 && this.required.chosenOption) {
						this.selectOption(0);
					}
					this.validate("consideredOptions");
					this.validate("chosenOption");
					break;
				}
				case "fetchAdrValues": {
					this.fillFields(JSON.parse(message.adr));
					break;
				}
				case "saveSuccessful": {
					this.fullPath = message.newPath;
					break;
				}
			}
		});
	},
});
