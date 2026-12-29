<template>
	<div id="links" class="input-group">
		<TemplateHeader :infoText="'Add references, e.g., to related ADRs.'">
			<h2>Links</h2>
		</TemplateHeader>
		<EditableList
			:modelValue="linksProp"
			placeholder="A reference, e.g. [ADR-0005](0005-example.md)"
			@update:modelValue="$emit('update:links', $event)"
		></EditableList>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import TemplateHeader from "./TemplateHeader.vue";
	import EditableList from "./EditableList.vue";

	export default defineComponent({
		name: "TemplateLinksSection",
		components: { TemplateHeader, EditableList },
		props: {
			linksProp: { type: Array as PropType<string[]>, default: () => [] },
		},
		emits: ["update:links"],
	});
</script>

<style lang="scss" scoped>
	.input-group {
		margin-bottom: 1.5rem;
	}
</style>
