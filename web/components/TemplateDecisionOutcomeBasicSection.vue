<template>
	<div id="decision-outcome-container">
		<TemplateHeader
			:infoText="'Add an explanation for the chosen option.\nYou can add consequences when using the Professional MADR template.'"
		>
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
				This ADR has no <code>Chosen option:</code> line. Click an option to add one.
			</h4>
		</div>
		<div id="explanation">
			<h3>because</h3>
			<div id="explanation-input-container">
				<textarea
					id="auto-grow-explanation"
					spellcheck="true"
					:class="required.explanation && v$.decisionOutcome.explanation.$error ? 'invalid-input' : ''"
					v-model="v$.decisionOutcome.explanation.$model"
					@click.once="updateHeight"
					@input="
						updateHeight();
						$emit('update:explanation', $event.target.value);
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
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import useValidate from "@vuelidate/core";
	import { helpers, required as notEmpty } from "@vuelidate/validators";
	import TemplateHeader from "./TemplateHeader.vue";
	import { ALL_REQUIRED, RequiredFields } from "../../src/adr/selection";
	import { createShortTitle } from "../../src/plugins/utils";

	export default defineComponent({
		name: "TemplateDecisionOutcomeBasicSection",
		components: {
			TemplateHeader,
		},
		setup() {
			return {
				v$: useValidate(),
			};
		},
		props: {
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
					negativeConsequences: string[];
				}>,
				default: {
					chosenOption: "",
					explanation: "",
					positiveConsequences: [] as string[],
					negativeConsequences: [] as string[],
				},
			},
		},
		data() {
			return {
				decisionOutcome: this.decisionOutcomeProp,
			};
		},
		computed: {
			chosenOptionText() {
				return this.decisionOutcome.chosenOption !== ""
					? createShortTitle(this.decisionOutcome.chosenOption!)
					: "none";
			},
		},
		methods: {
			/**
			 * Updated the height of the textarea based on the input.
			 */
			updateHeight() {
				this.$nextTick(() => {
					const explanation = document.getElementById("auto-grow-explanation")!;
					explanation.style.height = "auto";
					explanation.style.height = `${explanation.scrollHeight}px`;
				});
			},
		},
		/**
		 * Triggers the height update for textareas when first loading the webview (in case existing data is being loaded)
		 */
		mounted() {
			//@ts-ignore
			this.$refs.explanation.dispatchEvent(new Event("input"));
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
		align-items: top;
		margin-top: 1.5rem;
		& h3 {
			margin-right: 2rem;
			padding-top: 6px;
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

	.invalid-input,
	.invalid-input:focus {
		border: 1.5px solid var(--vscode-editorError-foreground) !important;
		outline-color: var(--vscode-editorError-foreground) !important;
	}

	.error-message {
		color: var(--vscode-editorError-foreground);
	}
</style>
