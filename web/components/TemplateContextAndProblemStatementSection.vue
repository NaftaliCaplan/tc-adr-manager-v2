<template>
	<div id="context-and-problem-statement-container" class="input-group">
		<TemplateHeader
			:infoText="'Describe the context and problem statement, e.g., in free form using two to three sentences or in the form of an illustrative story.\nYou may want to articulate the problem in form of a question.'"
		>
			<h2>Context and Problem Statement</h2>
		</TemplateHeader>
		<textarea
			id="auto-grow-context-problem-statement"
			spellcheck="true"
			:class="v$.contextAndProblemStatement.$error ? 'invalid-input' : ''"
			v-model="v$.contextAndProblemStatement.$model"
			@input="
				updateHeight();
				$emit('update:contextAndProblemStatement', inputValue($event));
				$emit('validate');
			"
			ref="contextAndProblemStatement"
		/>
		<h4 class="error-message" v-for="error of v$.contextAndProblemStatement.$errors" :key="error.$uid">
			{{ error.$message }}
		</h4>
	</div>
</template>

<script lang="ts">
	import { defineComponent } from "vue";
	import inputValue from "../mixins/input-value";
	import type { ValidationRuleCollection } from "@vuelidate/core";
	import { useValidationOf } from "../mixins/validation";
	import { helpers, required } from "@vuelidate/validators";
	import TemplateHeader from "./TemplateHeader.vue";

	export default defineComponent({
		mixins: [inputValue],
		name: "TemplateContextAndProblemStatementSection",
		components: {
			TemplateHeader,
		},
		setup() {
			return {
				v$: useValidationOf<{ contextAndProblemStatement: ValidationRuleCollection }, { contextAndProblemStatement: string }>(),
			};
		},
		props: {
			contextAndProblemStatementProp: String,
		},
		data() {
			return {
				contextAndProblemStatement: this.contextAndProblemStatementProp,
			};
		},
		methods: {
			/**
			 * Updated the height of the textarea based on the input.
			 */
			updateHeight() {
				this.$nextTick(() => {
					const cps = document.getElementById("auto-grow-context-problem-statement")!;
					cps.style.height = "auto";
					cps.style.height = `${cps.scrollHeight}px`;
				});
			},
		},
		/**
		 * Triggers the height update for textareas when first loading the webview (in case existing data is being loaded)
		 */
		mounted() {
			// Not a synthetic input event: writing the field's $model marks it as edited, and the
			// empty Add form would open with every required field in red.
			this.updateHeight();
			this.$emit("validate");
		},
		validations() {
			return {
				contextAndProblemStatement: {
					required: helpers.withMessage("Context and Problem Statement is required", required),
					$lazy: true,
				},
			};
		},
	});
</script>

<style lang="scss" scoped>
	@use "../static/mixins.scss" as *;

	.input-group {
		margin-bottom: 1.5rem;

		& input {
			height: 3rem;
		}

		& #auto-grow-context-problem-statement {
			min-height: 6rem;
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
