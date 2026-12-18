<template>
	<div class="input-group">
		<TemplateHeader
			:infoText="'Shortcuts this decision knowingly takes, and open items to come back to. Each is one bullet under ## Known Tech Debt.'"
		>
			<h2>Known Tech Debt</h2>
		</TemplateHeader>
		<EditableList
			:modelValue="knownTechDebt"
			placeholder="A shortcut taken, and what paying it back would involve"
			@update:modelValue="$emit('update:knownTechDebt', $event)"
		></EditableList>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import TemplateHeader from "./TemplateHeader.vue";
	import EditableList from "./EditableList.vue";

	export default defineComponent({
		name: "TemplateKnownTechDebtSection",
		components: { TemplateHeader, EditableList },
		props: {
			knownTechDebt: { type: Array as PropType<string[]>, default: () => [] },
		},
		emits: ["update:knownTechDebt"],
	});
</script>

<style lang="scss" scoped>
	.input-group {
		margin-bottom: 1.5rem;
	}
</style>
