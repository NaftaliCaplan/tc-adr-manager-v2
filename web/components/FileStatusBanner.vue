<template>
	<div class="banner warning" v-if="state === 'changed'">
		<i class="codicon codicon-warning"></i>
		<span>
			This ADR's file was changed outside the editor ({{ fields }}), and you have unsaved edits here.
			<strong>Reload</strong> shows the file's version and discards your edits.
			<strong>Keep editing</strong>: saving keeps the file's changes, and a field changed in both places isn't
			saved.
		</span>
		<div class="banner-actions">
			<button @click="$emit('reload')">Reload</button>
			<button class="secondary" @click="$emit('dismiss')">Keep editing</button>
		</div>
	</div>
	<div class="banner warning" v-else-if="state === 'missing'">
		<i class="codicon codicon-warning"></i>
		<span>
			This ADR's file no longer exists (deleted, or renamed outside the editor), so it can't be saved. Your
			edits stay here until you leave; if the file comes back, saving works again.
		</span>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";

	/** Tells the user that the open ADR's file changed or disappeared while it was being edited. */
	export default defineComponent({
		props: {
			state: { type: String as PropType<"ok" | "changed" | "missing">, required: true },
			// Labels of the fields the file changed, comma-separated
			fields: { type: String, default: "" },
		},
		emits: ["reload", "dismiss"],
	});
</script>

<style lang="scss" scoped>
	@use "../static/mixins" as *;

	.banner {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		margin: 0 2rem 0.5rem;
		padding: 0.5rem 0.75rem;
		border-left: 3px solid var(--vscode-editorWarning-foreground);
		background: var(--vscode-textBlockQuote-background);
		flex-shrink: 0;

		& .codicon {
			margin-top: 0.15rem;
		}
	}

	.banner-actions {
		display: flex;
		gap: 0.5rem;
		flex-shrink: 0;

		& button {
			@include button-styling;
			white-space: nowrap;
			padding: 0.25rem 0.75rem;
			background: var(--vscode-button-background);

			&.secondary {
				background: var(--vscode-button-secondaryBackground);
			}
		}
	}
</style>
