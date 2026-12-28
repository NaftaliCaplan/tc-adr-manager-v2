<template>
	<div class="banner" v-if="format === 'nygard'">
		<i class="codicon codicon-lock"></i>
		<span>
			This ADR is written in Michael Nygard's format, which is read-only here. Edit it in the text editor.
		</span>
	</div>
	<div class="banner" v-else-if="label">
		<i class="codicon codicon-info"></i>
		<span>This ADR is written in {{ label }} format. Changes are saved in that format; nothing is converted.</span>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import type { AdrFormat } from "../../src/adr/model";

	/** Older formats that are edited and saved as they are; Nygard has its own read-only banner. */
	const LABELS: Partial<Record<AdrFormat, string>> = { madr2: "MADR 2", madr3: "MADR 3" };

	/** Says which older format the open ADR is in (nothing for MADR 4.0); see ADR-0009. */
	export default defineComponent({
		props: {
			format: { type: String as PropType<AdrFormat>, required: true },
		},
		computed: {
			label(): string {
				return LABELS[this.format] ?? "";
			},
		},
	});
</script>

<style lang="scss" scoped>
	.banner {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		margin: 0 2rem 0.5rem;
		padding: 0.5rem 0.75rem;
		border-left: 3px solid var(--vscode-textLink-foreground);
		background: var(--vscode-textBlockQuote-background);
		flex-shrink: 0;

		& .codicon {
			margin-top: 0.15rem;
		}
	}
</style>
