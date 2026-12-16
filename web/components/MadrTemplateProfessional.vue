<template>
	<div id="template">
		<TemplateTitleSection
			:titleProp="title"
			ref="title"
			v-model:title="title"
			@validate="validate('title')"
			:key="dataFetched"
		></TemplateTitleSection>
		<fieldset class="frontmatter-fields" :disabled="frontmatterProblems.length > 0">
			<TemplateDateStatusDecidersSection
				v-model:date="date"
				v-model:status="status"
				v-model:deciders="deciders"
				v-model:consulted="consulted"
				v-model:informed="informed"
				@validate="validateAll"
				:key="dataFetched"
			></TemplateDateStatusDecidersSection>
		</fieldset>
		<TemplateTechnicalStorySection
			v-model:technicalStory="technicalStory"
			@validate="validateAll"
			:key="dataFetched"
		></TemplateTechnicalStorySection>
		<hr />
		<TemplateContextAndProblemStatementSection
			:contextAndProblemStatementProp="contextAndProblemStatement"
			ref="contextAndProblemStatement"
			v-model:contextAndProblemStatement="contextAndProblemStatement"
			@validate="validate('contextAndProblemStatement')"
			:key="dataFetched"
		></TemplateContextAndProblemStatementSection>
		<hr />
		<TemplateDecisionDriversSection
			:decisionDriversProp="decisionDrivers"
			v-model:decisionDrivers="decisionDrivers"
			@update:decisionDrivers="validateAll"
			:key="dataFetched"
		></TemplateDecisionDriversSection>
		<hr />
		<TemplateConsideredOptionsProfessionalSection
			:consideredOptionsProp="consideredOptions"
			ref="consideredOptions"
			v-model:consideredOptions="consideredOptions"
			v-model:chosenOption="decisionOutcome.chosenOption"
			v-model:selectedIndex="selectedIndex"
			@addOption="addOption"
			@selectOption="selectOption"
			@deleteOption="deleteOption"
			@checkSelection="checkSelection"
			@optionTitleEdited="optionTitleEdited"
			@validate="
				validate('consideredOptions');
				validate('chosenOption');
			"
			:key="dataFetched"
		></TemplateConsideredOptionsProfessionalSection>
		<hr />
		<TemplateDecisionOutcomeProfessionalSection
			:decisionOutcomeProp="decisionOutcome"
			:required="required"
			ref="decisionOutcome"
			v-model:explanation="decisionOutcome.explanation"
			v-model:positiveConsequences="decisionOutcome.positiveConsequences"
			v-model:negativeConsequences="decisionOutcome.negativeConsequences"
			v-model:confirmation="decisionOutcome.confirmation"
			@validate="validate('explanation')"
			@updateArray="validateAll"
			:key="dataFetched"
		></TemplateDecisionOutcomeProfessionalSection>
		<hr />
		<TemplateLinksSection
			:linksProp="links"
			v-model:links="links"
			@update:links="validateAll"
			:key="dataFetched"
		></TemplateLinksSection>
		<hr />
		<fieldset class="frontmatter-fields" :disabled="frontmatterProblems.length > 0">
			<TemplateTCAnnotationProfessionalSection :tc="tc" :key="dataFetched" />
		</fieldset>
	</div>
</template>

<script lang="ts">
	import adrData from "../mixins/adr-data";

	import { defineComponent } from "vue";
	import vscode from "../mixins/vscode-api-mixin";
	import TemplateDateStatusDecidersSection from "./TemplateDateStatusDecidersSection.vue";
	import TemplateTitleSection from "./TemplateTitleSection.vue";
	import TemplateTechnicalStorySection from "./TemplateTechnicalStorySection.vue";
	import TemplateContextAndProblemStatementSection from "./TemplateContextAndProblemStatementSection.vue";
	import TemplateDecisionDriversSection from "./TemplateDecisionDriversSection.vue";
	import TemplateConsideredOptionsProfessionalSection from "./TemplateConsideredOptionsProfessionalSection.vue";
	import TemplateDecisionOutcomeProfessionalSection from "./TemplateDecisionOutcomeProfessionalSection.vue";
	import TemplateLinksSection from "./TemplateLinksSection.vue";
	import TemplateTCAnnotationProfessionalSection from "./TemplateTCAnnotationProfessionalSection.vue";

	export default defineComponent({
		name: "MadrTemplateProfessional",
		components: {
			TemplateDateStatusDecidersSection,
			TemplateTitleSection,
			TemplateTechnicalStorySection,
			TemplateContextAndProblemStatementSection,
			TemplateDecisionDriversSection,
			TemplateConsideredOptionsProfessionalSection,
			TemplateDecisionOutcomeProfessionalSection,
			TemplateLinksSection,
			TemplateTCAnnotationProfessionalSection,
		},
		mixins: [vscode, adrData],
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
		margin: 1.5rem auto;
		padding: 1.5rem;
	}

	hr {
		margin-top: 2rem;
		margin-bottom: 2rem;
		border: 0.5px solid var(--vscode-input-foreground);
	}
</style>