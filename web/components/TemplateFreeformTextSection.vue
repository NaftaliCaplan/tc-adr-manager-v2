<template>
	<div class="input-group">
		<TemplateHeader :infoText="infoText">
			<h2>{{ heading }}</h2>
		</TemplateHeader>
		<p class="freeform-note">{{ note }}</p>
		<textarea
			class="freeform-text"
			spellcheck="true"
			:value="modelValue"
			@input="
				resize();
				$emit('update:modelValue', inputValue($event));
			"
			ref="text"
		/>
	</div>
</template>

<script lang="ts">
	import { defineComponent } from "vue";
	import inputValue from "../mixins/input-value";
	import TemplateHeader from "./TemplateHeader.vue";

	/**
	 * A section the editor can't break into fields (grouped options, an outcome written as
	 * prose), edited as its Markdown text. Saving replaces only that section's text.
	 */
	export default defineComponent({
		mixins: [inputValue],
		name: "TemplateFreeformTextSection",
		components: {
			TemplateHeader,
		},
		props: {
			heading: { type: String, required: true },
			infoText: { type: String, default: "" },
			note: { type: String, default: "" },
			modelValue: { type: String, default: "" },
		},
		emits: ["update:modelValue"],
		methods: {
			/** Grows the textarea to fit its text. */
			resize() {
				this.$nextTick(() => {
					const text = this.$refs.text as HTMLTextAreaElement;
					text.style.height = "auto";
					text.style.height = `${text.scrollHeight}px`;
				});
			},
		},
		mounted() {
			this.resize();
		},
	});
</script>

<style lang="scss" scoped>
	.input-group {
		margin-bottom: 1.5rem;
	}

	.freeform-note {
		color: var(--vscode-descriptionForeground);
		margin: 0 0 0.5rem;
	}

	.freeform-text {
		width: 100%;
		min-height: 8rem;
		resize: none;
		overflow-y: hidden;
		font-family: var(--vscode-editor-font-family);
		font-size: var(--vscode-editor-font-size);
	}
</style>
