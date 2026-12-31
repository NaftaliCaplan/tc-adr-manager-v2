<template>
	<div id="more-information-container" class="input-group">
		<TemplateHeader
			:infoText="'Anything else worth knowing: evidence for the decision, how the team agreed on it, when to revisit it, and links to related decisions and resources.'"
		>
			<h2>More Information</h2>
		</TemplateHeader>
		<textarea
			id="auto-grow-more-information"
			spellcheck="true"
			:value="moreInformation"
			@input="
				updateHeight();
				$emit('update:moreInformation', inputValue($event));
				$emit('validate');
			"
			ref="moreInformation"
		/>
	</div>
</template>

<script lang="ts">
	import { defineComponent } from "vue";
	import inputValue from "../mixins/input-value";
	import TemplateHeader from "./TemplateHeader.vue";

	export default defineComponent({
		mixins: [inputValue],
		name: "TemplateMoreInformationSection",
		components: {
			TemplateHeader,
		},
		props: {
			moreInformation: String,
		},
		methods: {
			/**
			 * Updated the height of the textarea based on the input.
			 */
			updateHeight() {
				this.$nextTick(() => {
					const ts = document.getElementById("auto-grow-more-information")!;
					ts.style.height = "auto";
					ts.style.height = `${ts.scrollHeight}px`;
				});
			},
		},
		/**
		 * Triggers the height update for textareas when first loading the webview (in case existing data is being loaded)
		 */
		mounted() {
			//@ts-ignore
			this.$refs.moreInformation.dispatchEvent(new Event("input"));
		},
	});
</script>

<style lang="scss" scoped>
	@use "../static/mixins.scss" as *;

	.input-group {
		margin-bottom: 1.5rem;

		& input {
			height: 3rem;
		}

		& #auto-grow-more-information {
			min-height: 39px;
			resize: none;
			overflow-y: hidden;
		}
	}
</style>
