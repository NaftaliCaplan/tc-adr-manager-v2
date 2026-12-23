//@ts-nocheck
// Vue mixin which holds all the data used by a MADR template component
import { ALL_REQUIRED, deleteOption as dropOption, moveOption, pickOption, renameOption } from "../../src/adr/selection";
import { TcAnnotation } from "../../src/plugins/tc-types";

export default {
	data() {
		return {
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
			selectedIndex: -1,
			// Title of the chosen option when it was last selected, so an inline rename can tell
			// whether the chosen text was that title (see renameOption).
			selectedTitle: "",
			// Fields that must be filled before saving: all for a new ADR, the file's own for an existing one.
			required: { ...ALL_REQUIRED },
			// Why the frontmatter is read-only (YAML errors); empty when it can be edited.
			frontmatterProblems: [] as string[],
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
	methods: {
		/**
		 * Fills the fields with the existing values of the ADR.
		 */
		fillFields(adr: {
			yaml: string;
			title: string;
			date: string;
			status: string;
			deciders: string;
			technicalStory: string;
			contextAndProblemStatement: string;
			decisionDrivers: string[];
			consideredOptions: {
				title: string;
				description: string;
				pros: string[];
				cons: string[];
			}[];
			decisionOutcome: {
				chosenOption: string;
				explanation: string;
				positiveConsequences: string[];
				negativeConsequences: string[];
			};
			links: string[];
			tc?: Partial<TcAnnotation>;
			fullPath: string;
		}) {
			this.yaml = adr.yaml;
			this.title = adr.title;
			this.date = adr.date;
			this.status = adr.status;
			this.deciders = adr.deciders ?? "";
			this.consulted = adr.consulted ?? "";
			this.informed = adr.informed ?? "";
			this.technicalStory = adr.technicalStory ?? "";
			this.contextAndProblemStatement = adr.contextAndProblemStatement;
			this.decisionDrivers = (adr.decisionDrivers ?? []).filter((driver) => driver !== "");
			this.consideredOptions = (adr.consideredOptions ?? []).map((option) => {
				return {
					title: option.title,
					description: option.description,
					pros: (option.pros ?? []).filter((pro) => pro !== ""),
					neutral: (option.neutral ?? []).filter((n) => n !== ""),
					cons: (option.cons ?? []).filter((con) => con !== ""),
				};
			});
			this.decisionOutcome = {
				chosenOption: adr.decisionOutcome.chosenOption,
				explanation: adr.decisionOutcome.explanation,
				positiveConsequences: (adr.decisionOutcome.positiveConsequences ?? []).filter((positive) => positive !== ""),
				neutralConsequences: (adr.decisionOutcome.neutralConsequences ?? []).filter((neutral) => neutral !== ""),
				negativeConsequences: (adr.decisionOutcome.negativeConsequences ?? []).filter((negative) => negative !== ""),
				unlabelledConsequences: adr.decisionOutcome.unlabelledConsequences ?? 0,
				confirmation: adr.decisionOutcome.confirmation ?? "",
			};
			this.knownTechDebt = adr.knownTechDebt ?? [];
			this.links = (adr.links ?? []).filter((link) => link !== "");
			this.consideredOptionsText = adr.consideredOptionsText ?? "";
			this.optionsFreeform = adr.optionsFreeform ?? false;
			this.outcomeFreeform = adr.outcomeFreeform ?? false;
			if (adr.tc) {
				this.tc = {
					benefit: adr.tc.benefit ?? "",
					category: adr.tc.category ?? "",
					conditions: adr.tc.conditions ?? "",
					signals: {
						tags: adr.tc.signals?.tags ?? [],
						note: adr.tc.signals?.note ?? "",
					},
					confidence: adr.tc.confidence ?? 3,
					status: adr.tc.status ?? "",
					related: adr.tc.related ?? [],
				};
			}
			this.fullPath = adr.fullPath;
			this.required = { ...ALL_REQUIRED, ...(adr.required ?? {}) };
			this.frontmatterProblems = adr.frontmatterProblems ?? [];
			// Opening an ADR never changes what its `Chosen option:` line says: the extension tells us
			// which option it names (the reader's matching rule), and the text stays as written.
			// Switching between editor modes passes chosenIndex back; a new ADR's chosen text is a title.
			const index =
				adr.chosenIndex ?? this.consideredOptions.findIndex((o) => o.title === this.decisionOutcome.chosenOption);
			this.applySelection({ index, chosen: this.decisionOutcome.chosenOption });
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
		checkSelection(evt: any) {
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
					this.valid.consideredOptions = !this.required.consideredOptions || this.consideredOptions.length > 0;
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
			this.$emit("sendInput", {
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
				chosenIndex: this.selectedIndex,
				required: this.required,
				frontmatterProblems: this.frontmatterProblems,
			});
			if (Object.values(this.valid).every((value) => value)) {
				this.$emit("validated");
			} else {
				this.$emit("invalidated");
			}
		},
	},
	watch: {
		// TC annotation fields are optional and not part of validation, so changes to them
		// would not trigger sendInput() via validate(). Watch the object directly so edits
		// propagate to the view component (and ultimately to storage).
		tc: {
			handler() {
				this.sendInput();
			},
			deep: true,
		},
		// Free-form text isn't validated either.
		consideredOptionsText() {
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
};
