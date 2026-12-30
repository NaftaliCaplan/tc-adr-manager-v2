<template>
	<div id="title-container" class="input-group">
		<TemplateHeader
			:infoText="'Describe the solved problem and the solution concisely.\n\nThe file name is made from the title: lowercased, with characters such as ? : / removed.'"
		>
			<h2>Title</h2>
		</TemplateHeader>
		<input
			type="text"
			spellcheck="true"
			:class="v$.title.$error ? 'invalid-input' : ''"
			v-model="v$.title.$model"
			@input="
				$emit('update:title', inputValue($event));
				$emit('validate');
			"
			ref="title"
		/>
		<h4 class="error-message" v-for="error of v$.title.$errors" :key="error.$uid">{{ error.$message }}</h4>
	</div>
</template>

<script lang="ts">
	import { defineComponent } from "vue";
	import inputValue from "../mixins/input-value";
	import type { ValidationRuleCollection } from "@vuelidate/core";
	import { useValidationOf } from "../mixins/validation";
	import { required, helpers } from "@vuelidate/validators";
	import TemplateHeader from "./TemplateHeader.vue";

	export default defineComponent({
		mixins: [inputValue],
		name: "TemplateTitleSection",
		components: {
			TemplateHeader,
		},
		setup() {
			return {
				v$: useValidationOf<{ title: ValidationRuleCollection }, { title: string }>(),
			};
		},
		props: {
			titleProp: String,
		},
		data() {
			return {
				title: this.titleProp,
			};
		},
		mounted() {
			// Not a synthetic input event: writing the field's $model marks it as edited, and the
			// empty Add form would open with every required field in red.
			this.$emit("validate");
		},
		validations() {
			return {
				title: {
					required: helpers.withMessage("Title is required", required),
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
