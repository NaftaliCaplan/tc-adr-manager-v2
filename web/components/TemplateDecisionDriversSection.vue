<template>
	<div id="decision-drivers-container" class="input-group">
		<TemplateHeader
			:infoText="'Decision Drivers are competing forces or facing concerns that influence the decision.'"
		>
			<h2>Decision Drivers</h2>
		</TemplateHeader>
		<EditableList
			:modelValue="decisionDriversProp"
			placeholder="A force or concern that shapes the decision"
			@update:modelValue="$emit('update:decisionDrivers', $event)"
		></EditableList>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import TemplateHeader from "./TemplateHeader.vue";
	import EditableList from "./EditableList.vue";

	export default defineComponent({
		name: "TemplateDecisionDriversSection",
		components: { TemplateHeader, EditableList },
		props: {
			decisionDriversProp: { type: Array as PropType<string[]>, default: () => [] },
		},
		emits: ["update:decisionDrivers"],
	});
</script>

<style lang="scss" scoped>
	.input-group {
		margin-bottom: 1.5rem;
	}
</style>
