<template>
	<div id="template">
		<TemplateTitleSection
			:titleProp="title"
			ref="title"
			@update:title="title = $event"
			@validate="validate('title')"
			:key="dataFetched"
		></TemplateTitleSection>
		<fieldset class="frontmatter-fields" :disabled="frontmatterProblems.length > 0">
			<TemplateDateStatusDecisionMakersSection
				v-model:date="date"
				v-model:status="status"
				v-model:decisionMakers="decisionMakers"
				v-model:consulted="consulted"
				v-model:informed="informed"
				@validate="validateAll"
				:key="dataFetched"
			></TemplateDateStatusDecisionMakersSection>
		</fieldset>
		<hr />
		<TemplateContextAndProblemStatementSection
			:contextAndProblemStatementProp="contextAndProblemStatement"
			ref="contextAndProblemStatement"
			@update:contextAndProblemStatement="contextAndProblemStatement = $event"
			@validate="validate('contextAndProblemStatement')"
			:key="dataFetched"
		></TemplateContextAndProblemStatementSection>
		<hr />
		<TemplateDecisionDriversSection
			:decisionDriversProp="decisionDrivers"
			@update:decisionDrivers="
				decisionDrivers = $event;
				validateAll();
			"
			:key="dataFetched"
		></TemplateDecisionDriversSection>
		<hr />
		<TemplateConsideredOptionsProfessionalSection
			v-if="!optionsFreeform"
			:consideredOptionsProp="consideredOptions"
			ref="consideredOptions"
			:chosenOption="decisionOutcome.chosenOption"
			:selectedIndex="selectedIndex"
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
		<TemplateFreeformTextSection
			v-else
			heading="Considered Options"
			:infoText="'List the options you considered. Markdown, as it appears in the file.'"
			note="Considered Options isn't one plain list in this ADR (for example, options grouped under bold labels), so it is edited as text. Saving replaces only this section's text; Pros and Cons are kept as written."
			v-model="consideredOptionsText"
			:key="`freeform-${dataFetched}`"
		></TemplateFreeformTextSection>
		<hr />
		<TemplateDecisionOutcomeProfessionalSection
			:decisionOutcomeProp="decisionOutcome"
			:required="required"
			:freeform="outcomeFreeform"
			:canPick="!optionsFreeform"
			ref="decisionOutcome"
			@update:explanation="decisionOutcome.explanation = $event"
			@update:confirmation="decisionOutcome.confirmation = $event"
			@validate="validate('explanation')"
			@updateArray="validateAll"
			:key="dataFetched"
		></TemplateDecisionOutcomeProfessionalSection>
		<hr />
		<!-- In file order: More Information comes after the Decision Outcome (and Pros and Cons). -->
		<TemplateMoreInformationSection
			v-model:moreInformation="moreInformation"
			@validate="validateAll"
			:key="dataFetched"
		></TemplateMoreInformationSection>
		<hr />
		<TemplateKnownTechDebtSection
			v-model:knownTechDebt="knownTechDebt"
			@update:knownTechDebt="sendInput"
			:key="`debt-${dataFetched}`"
		></TemplateKnownTechDebtSection>
		<hr />
		<TemplateLinksSection
			:linksProp="links"
			@update:links="
				links = $event;
				validateAll();
			"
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
	import TemplateFreeformTextSection from "./TemplateFreeformTextSection.vue";

	import { defineComponent } from "vue";
	import TemplateDateStatusDecisionMakersSection from "./TemplateDateStatusDecisionMakersSection.vue";
	import TemplateTitleSection from "./TemplateTitleSection.vue";
	import TemplateMoreInformationSection from "./TemplateMoreInformationSection.vue";
	import TemplateContextAndProblemStatementSection from "./TemplateContextAndProblemStatementSection.vue";
	import TemplateDecisionDriversSection from "./TemplateDecisionDriversSection.vue";
	import TemplateConsideredOptionsProfessionalSection from "./TemplateConsideredOptionsProfessionalSection.vue";
	import TemplateDecisionOutcomeProfessionalSection from "./TemplateDecisionOutcomeProfessionalSection.vue";
	import TemplateLinksSection from "./TemplateLinksSection.vue";
	import TemplateKnownTechDebtSection from "./TemplateKnownTechDebtSection.vue";
	import TemplateTCAnnotationProfessionalSection from "./TemplateTCAnnotationProfessionalSection.vue";

	export default defineComponent({
		name: "MadrTemplateProfessional",
		components: {
			TemplateFreeformTextSection,
			TemplateDateStatusDecisionMakersSection,
			TemplateTitleSection,
			TemplateMoreInformationSection,
			TemplateContextAndProblemStatementSection,
			TemplateDecisionDriversSection,
			TemplateConsideredOptionsProfessionalSection,
			TemplateDecisionOutcomeProfessionalSection,
			TemplateLinksSection,
			TemplateKnownTechDebtSection,
			TemplateTCAnnotationProfessionalSection,
		},
		mixins: [adrData],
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