<template>
	<div id="decision-outcome-container">
		<TemplateHeader :infoText="'Add an explanation for the chosen option.'">
			<h2>Decision Outcome</h2>
		</TemplateHeader>
		<div id="chosen-option-container">
			<h3 id="chosen-option-text">
				Chosen Option: <b>{{ chosenOptionText }}</b>
			</h3>
			<h3 id="chosen-option-error" v-if="required.chosenOption && !decisionOutcome.chosenOption">
				There must be one chosen option
			</h3>
			<h4 id="chosen-option-note" v-else-if="!decisionOutcome.chosenOption">
				This ADR has no <code>Chosen option:</code> line; its outcome is the text below.
				<template v-if="canPick">Click an option above to add one.</template>
			</h4>
			<h4 id="chosen-option-note" v-else-if="freeform">Saving adds a <code>Chosen option:</code> line above this text.</h4>
		</div>
		<div id="explanation" :class="{ freeform }">
			<h3 v-if="!freeform">because</h3>
			<div id="explanation-input-container">
				<textarea
					id="auto-grow-explanation"
					spellcheck="true"
					:class="required.explanation && v$.decisionOutcome.explanation.$error ? 'invalid-input' : ''"
					v-model="v$.decisionOutcome.explanation.$model"
					@input="
						updateHeight();
						$emit('update:explanation', inputValue($event));
						$emit('validate');
					"
					ref="explanation"
				/>
				<h4
					class="error-message"
					v-for="error of required.explanation ? v$.decisionOutcome.explanation.$errors : []"
					:key="error.$uid"
				>
					{{ error.$message }}
				</h4>
			</div>
		</div>
		<div id="consequences-text" v-if="consequencesAsText">
			<TemplateHeader :infoText="'The consequences of this decision. Markdown, as it appears in the file.'">
				<h3>Consequences</h3>
			</TemplateHeader>
			<p class="note">
				This ADR's Consequences are written as text, not as Good / Neutral / Bad bullets, so they are edited as
				text.
			</p>
			<textarea
				id="consequences-text-input"
				spellcheck="true"
				v-model="decisionOutcome.consequencesText"
				@input="$emit('updateArray')"
			/>
		</div>
		<div id="consequences-container" v-else>
			<div class="consequences-column" v-for="column in consequenceColumns" :key="column.key">
				<TemplateHeader :infoText="column.info">
					<h3>{{ column.label }}</h3>
				</TemplateHeader>
				<EditableList
					v-model="decisionOutcome[column.key]"
					:placeholder="column.placeholder"
					@update:modelValue="$emit('updateArray')"
				></EditableList>
			</div>
		</div>
		<p id="unlabelled-note" class="note" v-if="unlabelled">
			{{ unlabelled }} consequence {{ unlabelled === 1 ? "bullet has" : "bullets have" }} no Good / Neutral / Bad
			label; {{ unlabelled === 1 ? "it is" : "they are" }} kept as written (edit
			{{ unlabelled === 1 ? "it" : "them" }} in the text editor).
		</p>
		<div id="confirmation-container">
			<TemplateHeader :infoText="'How will you confirm this decision was implemented correctly? E.g. a design review, an ArchUnit test, a fitness function.'">
				<h3>Confirmation</h3>
			</TemplateHeader>
			<textarea
				id="confirmation-input"
				spellcheck="true"
				v-model="decisionOutcome.confirmation"
				@input="$emit('update:confirmation', inputValue($event)); $emit('updateArray')"
			/>
		</div>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import inputValue from "../mixins/input-value";
	import type { ValidationRuleCollection } from "@vuelidate/core";
	import { useValidationOf } from "../mixins/validation";
	import { helpers, required as notEmpty } from "@vuelidate/validators";
	import TemplateHeader from "./TemplateHeader.vue";
	import EditableList from "./EditableList.vue";
	import { ALL_REQUIRED, RequiredFields } from "../../src/adr/selection";
	import { createShortTitle } from "../../src/plugins/utils";

	type ConsequenceKey = "positiveConsequences" | "neutralConsequences" | "negativeConsequences";

	export default defineComponent({
		mixins: [inputValue],
		name: "TemplateDecisionOutcomeProfessionalSection",
		components: {
			TemplateHeader,
			EditableList,
		},
		setup() {
			return {
				v$: useValidationOf<{ decisionOutcome: { explanation: ValidationRuleCollection } }, { decisionOutcome: { explanation: string } }>(),
			};
		},
		props: {
			/** The file has no `Chosen option:` line: the outcome is one block of text, shown as written. */
			freeform: { type: Boolean, default: false },
			/** Options can be clicked to choose one (not when Considered Options is edited as text). */
			canPick: { type: Boolean, default: true },
			/** Which fields must be filled (see RequiredFields in src/adr/selection.ts). */
			required: {
				type: Object as PropType<RequiredFields>,
				default: () => ALL_REQUIRED,
			},
			decisionOutcomeProp: {
				type: Object as PropType<{
					chosenOption: string;
					explanation: string;
					positiveConsequences: string[];
					neutralConsequences: string[];
					negativeConsequences: string[];
					unlabelledConsequences: string[];
					consequencesText: string;
					confirmation: string;
				}>,
				default: () => ({
					chosenOption: "",
					explanation: "",
					positiveConsequences: [] as string[],
					neutralConsequences: [] as string[],
					negativeConsequences: [] as string[],
					unlabelledConsequences: [] as string[],
					consequencesText: "",
					confirmation: "",
				}),
			},
		},
		data() {
			return {
				decisionOutcome: this.decisionOutcomeProp,
				// Fixed when the ADR loads (the section is re-created on reload): clearing the text keeps the box,
				// since the file's Consequences stay text until saved.
				consequencesAsText: this.decisionOutcomeProp.consequencesText !== "",
			};
		},
		computed: {
			/** How many consequence bullets have no Good / Neutral / Bad label. */
			unlabelled(): number {
				return this.decisionOutcome.unlabelledConsequences.length;
			},
			/**
			 * Computes the short title of the option that has been chosen by the user.
			 */
			chosenOptionText() {
				return this.decisionOutcome.chosenOption !== ""
					? createShortTitle(this.decisionOutcome.chosenOption)
					: "none";
			},
			/** The Good / Neutral / Bad lists, as `Good, because …` bullets in the ADR. */
			consequenceColumns(): { key: ConsequenceKey; label: string; placeholder: string; info: string }[] {
				return [
					{
						key: "positiveConsequences",
						label: "Good",
						placeholder: "Good, because …",
						info: "Positive consequences, e.g., improvement of a quality attribute, follow-up decisions required, ...",
					},
					{
						key: "neutralConsequences",
						label: "Neutral",
						placeholder: "Neutral, because …",
						info: "Consequences that are neither clearly good nor bad, e.g., a trade-off to keep in mind.",
					},
					{
						key: "negativeConsequences",
						label: "Bad",
						placeholder: "Bad, because …",
						info: "Negative consequences, e.g., afflicted quality attributes, follow-up decisions required, ...",
					},
				];
			},
		},
		methods: {
			/** Grows the explanation textarea to fit its text. */
			updateHeight() {
				this.$nextTick(() => {
					const explanation = this.$refs.explanation as HTMLTextAreaElement;
					explanation.style.height = "auto";
					explanation.style.height = `${explanation.scrollHeight}px`;
				});
			},
		},
		mounted() {
			this.updateHeight();
		},
		validations() {
			return {
				decisionOutcome: {
					explanation: {
						required: helpers.withMessage("Explanation is required", notEmpty),
						$lazy: true,
					},
				},
			};
		},
	});
</script>

<style lang="scss" scoped>
	@use "../static/mixins.scss" as *;

	#chosen-option-container {
		display: flex;
		align-items: baseline;
	}

	#chosen-option-text {
		margin-top: 2rem;
	}

	#chosen-option-note {
		color: var(--vscode-descriptionForeground);
		margin-left: 1.5rem;
		font-weight: normal;
	}

	#chosen-option-error {
		color: var(--vscode-editorError-foreground);
		margin-left: 1.5rem;
	}

	#explanation {
		display: flex;
		flex-direction: row;
		align-items: baseline;
		margin-top: 1.5rem;
		& h3 {
			margin-right: 2rem;
		}
	}

	#explanation.freeform {
		margin-top: 0.5rem;

		& #auto-grow-explanation {
			min-height: 8rem;
			font-family: var(--vscode-editor-font-family);
			font-size: var(--vscode-editor-font-size);
		}
	}

	#explanation-input-container {
		display: flex;
		flex-direction: column;
		width: 100%;
		& #auto-grow-explanation {
			height: 39px;
			resize: none;
			overflow-y: hidden;
		}
	}

	#consequences-container {
		display: flex;
		gap: 1.5rem;
		margin: 1rem 0;
	}

	.consequences-column {
		flex: 1;
		min-width: 0;
	}

	.note {
		color: var(--vscode-descriptionForeground);
		margin: 0 0 1rem;
	}

	#consequences-text {
		margin: 1rem 0;

		& .note {
			margin-top: 0.25rem;
		}

		& #consequences-text-input {
			width: 100%;
			min-height: 6rem;
			font-family: var(--vscode-editor-font-family);
			font-size: var(--vscode-editor-font-size);
		}
	}

	.invalid-input,
	.invalid-input:focus {
		border: 1.5px solid var(--vscode-editorError-foreground) !important;
		outline-color: var(--vscode-editorError-foreground) !important;
	}

	.error-message {
		color: var(--vscode-editorError-foreground);
	}
</style>
