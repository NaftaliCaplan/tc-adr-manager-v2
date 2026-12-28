<template>
	<div id="template">
		<h1>{{ adr.title }}</h1>
		<dl id="metadata">
			<template v-if="adr.status">
				<dt>Status</dt>
				<dd>{{ adr.status }}</dd>
			</template>
			<template v-if="adr.date">
				<dt>Date</dt>
				<dd>{{ adr.date }}</dd>
			</template>
		</dl>
		<section v-for="part in parts" :key="part.heading">
			<h2>{{ part.heading }}</h2>
			<ul v-if="Array.isArray(part.body)">
				<li v-for="(item, i) in part.body" :key="i">{{ item }}</li>
			</ul>
			<p v-else class="text">{{ part.body }}</p>
		</section>
		<p class="note">Other text in the file (for example a <em>Supersedes</em> line) is shown in the text editor.</p>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import type { EditorFields } from "../../src/adr/editor-fields";

	/**
	 * A Nygard ADR (Status / Context / Decision / Consequences), shown as written: these ADRs are
	 * read-only in the extension (ADR-0009), so there are no inputs and nothing to save.
	 */
	export default defineComponent({
		name: "NygardReadOnly",
		props: {
			adr: { type: Object as PropType<EditorFields>, required: true },
		},
		computed: {
			/** The sections that have text, as a paragraph or (consequence bullets) a list. */
			parts(): { heading: string; body: string | string[] }[] {
				const outcome = this.adr.decisionOutcome;
				const bullets = [
					...outcome.positiveConsequences,
					...outcome.neutralConsequences,
					...outcome.negativeConsequences,
					...outcome.unlabelledConsequences,
				];
				const parts: { heading: string; body: string | string[] }[] = [
					{ heading: "Context", body: this.adr.contextAndProblemStatement },
					{ heading: "Decision", body: outcome.explanation },
					{ heading: "Consequences", body: outcome.consequencesText || bullets },
				];
				return parts.filter((p) => p.body.length > 0);
			},
		},
	});
</script>

<style lang="scss" scoped>
	#template {
		width: 95%;
		background: var(--vscode-textBlockQuote-background);
		border: 1.5px solid var(--vscode-input-foreground);
		margin: 1.5rem auto;
		padding: 1.5rem;
	}

	#metadata {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.25rem 1rem;
		margin: 1rem 0;

		& dt {
			font-weight: bold;
		}
	}

	section {
		margin-top: 1.5rem;
	}

	.text {
		white-space: pre-wrap;
	}

	.note {
		margin-top: 2rem;
		color: var(--vscode-descriptionForeground);
	}
</style>
