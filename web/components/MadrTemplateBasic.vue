<template>
	<div id="template">
		<TemplateTitleSection
			:titleProp="title"
			ref="title"
			v-model:title="title"
			@validate="validate('title')"
			:key="dataFetched"
		></TemplateTitleSection>
		<hr />
		<TemplateContextAndProblemStatementSection
			:contextAndProblemStatementProp="contextAndProblemStatement"
			ref="contextAndProblemStatement"
			v-model:contextAndProblemStatement="contextAndProblemStatement"
			@validate="validate('contextAndProblemStatement')"
			:key="dataFetched"
		></TemplateContextAndProblemStatementSection>
		<hr />
		<TemplateConsideredOptionsBasicSection
			v-if="!optionsFreeform"
			:consideredOptionsProp="consideredOptions"
			ref="consideredOptions"
			v-model:consideredOptions="consideredOptions"
			v-model:chosenOption="decisionOutcome.chosenOption"
			v-model:selectedIndex="selectedIndex"
			@addOption="addOption"
			@selectOption="selectOption"
			@editOption="editOption"
			@deleteOption="deleteOption"
			@checkSelection="checkSelection"
			:key="dataFetched"
		></TemplateConsideredOptionsBasicSection>
		<TemplateFreeformTextSection
			v-else
			heading="Considered Options"
			:infoText="'List the options you considered. Markdown, as it appears in the file.'"
			note="Considered Options isn't one plain list in this ADR (for example, options grouped under bold labels), so it is edited as text. Saving replaces only this section's text; Pros and Cons are kept as written."
			v-model="consideredOptionsText"
			:key="`freeform-${dataFetched}`"
		></TemplateFreeformTextSection>
		<hr />
		<TemplateDecisionOutcomeBasicSection
			:decisionOutcomeProp="decisionOutcome"
			:required="required"
			:freeform="outcomeFreeform"
			:canPick="!optionsFreeform"
			ref="decisionOutcome"
			v-model:explanation="decisionOutcome.explanation"
			@validate="validate('explanation')"
			:key="dataFetched"
		></TemplateDecisionOutcomeBasicSection>
		<hr />
		<fieldset class="frontmatter-fields" :disabled="frontmatterProblems.length > 0">
			<TemplateTCAnnotationSection :tc="tc" :key="dataFetched" />
		</fieldset>
	</div>
</template>

<script lang="ts">
	// Mixin defining all methods, variables etc. to hold the data of an ADR
	import adrData from "../mixins/adr-data";
	import TemplateFreeformTextSection from "./TemplateFreeformTextSection.vue";
	import { renameOption } from "../../src/adr/selection";

	import { defineComponent } from "vue";
	import TemplateTitleSection from "./TemplateTitleSection.vue";
	import TemplateContextAndProblemStatementSection from "./TemplateContextAndProblemStatementSection.vue";
	import TemplateConsideredOptionsBasicSection from "./TemplateConsideredOptionsBasicSection.vue";
	import TemplateDecisionOutcomeBasicSection from "./TemplateDecisionOutcomeBasicSection.vue";
	import TemplateTCAnnotationSection from "./TemplateTCAnnotationSection.vue";

	export default defineComponent({
		name: "MadrTemplateBasic",
		components: {
			TemplateFreeformTextSection,
			TemplateTitleSection,
			TemplateContextAndProblemStatementSection,
			TemplateConsideredOptionsBasicSection,
			TemplateDecisionOutcomeBasicSection,
			TemplateTCAnnotationSection,
		},
		mixins: [adrData],
		mounted() {
			// add listeners to receive data from extension
			window.addEventListener("message", (event) => {
				const message = event.data;
				switch (message.command) {
					case "requestBasicOptionEdit": {
						// Skipped if the option moved or went while the name was being typed.
						if (message.newTitle && this.consideredOptions[message.index]?.title === message.currentTitle) {
							const oldTitle = message.currentTitle;
							this.consideredOptions[message.index].title = message.newTitle;
							this.applySelection(renameOption(this.selection(), message.index, oldTitle, message.newTitle));
						}
						this.validate("consideredOptions");
						this.validate("chosenOption");
						break;
					}
				}
			});
		},
	});
</script>

<style lang="scss" scoped>
	@use "../static/mixins.scss" as *;

	/* Frontmatter-backed fields: read-only while the YAML has errors (the view shows why). */
	.frontmatter-fields {
		border: none;
		margin: 0;
		padding: 0;
		min-width: 0;

		&:disabled {
			opacity: 0.6;
			pointer-events: none;
		}
	}

	#template {
		width: 95%;
		height: auto;
		background: var(--vscode-textBlockQuote-background);
		border: 1.5px solid var(--vscode-input-foreground);
		margin: 1.5rem auto 0.5rem auto;
		padding: 1.5rem;
	}

	hr {
		margin-top: 2rem;
		margin-bottom: 2rem;
		border: 0.5px solid var(--vscode-input-foreground);
	}
</style>
