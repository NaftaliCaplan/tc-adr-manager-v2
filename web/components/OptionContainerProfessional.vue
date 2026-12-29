<template>
	<div
		id="professional-option-container"
		:class="isExpanded ? 'expanded' : 'collapsed'"
		@click.self="$emit('selectOption')"
		@mouseenter="isHovered = true"
		@mouseleave="isHovered = false"
	>
		<h4 @click="$emit('selectOption')"><strong>Title</strong></h4>
		<input
			spellcheck="true"
			v-model="v$.title.$model"
			:class="v$.title.$error ? 'invalid-input' : ''"
			@input="$emit('update:title', inputValue($event))"
		/>
		<h4 class="error-message" v-for="error of v$.title.$errors" :key="error.$uid">{{ error.$message }}</h4>
		<div id="option-description-container" @click.self="$emit('selectOption')">
			<h4 @click="$emit('selectOption')"><strong>Description</strong></h4>
			<textarea
				class="auto-grow-description"
				spellcheck="true"
				:value="description"
				@input="
					updateHeight();
					$emit('update:description', inputValue($event));
				"
			/>
		</div>
		<div id="pros-and-cons" @click.self="$emit('selectOption')">
			<div id="pros-container" @click.self="$emit('selectOption')">
				<h4 @click="$emit('selectOption')"><strong>Good, because...</strong></h4>
				<EditableList
					:modelValue="prosProp"
					placeholder="Good, because …"
					@update:modelValue="$emit('update:pros', $event)"
				></EditableList>
			</div>
			<div id="neutral-container" @click.self="$emit('selectOption')">
				<h4 @click="$emit('selectOption')"><strong>Neutral, because...</strong></h4>
				<EditableList
					:modelValue="neutralProp"
					placeholder="Neutral, because …"
					@update:modelValue="$emit('update:neutral', $event)"
				></EditableList>
			</div>
			<div id="cons-container" @click.self="$emit('selectOption')">
				<h4 @click="$emit('selectOption')"><strong>Bad, because...</strong></h4>
				<EditableList
					:modelValue="consProp"
					placeholder="Bad, because …"
					@update:modelValue="$emit('update:cons', $event)"
				></EditableList>
			</div>
		</div>
		<i
			class="codicon expand-arrow"
			:class="isExpanded ? 'codicon-chevron-down' : 'codicon-chevron-up'"
			@click="
				isExpanded = !isExpanded;
				updateHeight();
			"
		></i>
		<i class="codicon codicon-grabber option-grabber"></i>
		<i class="codicon codicon-trash delete-option-icon" @click="$emit('deleteOption')"></i>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import inputValue from "../mixins/input-value";
	import type { ValidationRuleCollection } from "@vuelidate/core";
	import { useValidationOf } from "../mixins/validation";
	import { helpers, required } from "@vuelidate/validators";
	import EditableList from "./EditableList.vue";
	import { createShortTitle } from "../../src/plugins/utils";

	export default defineComponent({
		mixins: [inputValue],
		name: "OptionContainerProfessional",
		components: { EditableList },
		setup() {
			return {
				v$: useValidationOf<{ title: ValidationRuleCollection }, { title: string }>(),
			};
		},
		props: {
			titleProp: String,
			description: String,
			prosProp: {
				type: Array as PropType<string[]>,
				default: () => [],
			},
			neutralProp: {
				type: Array as PropType<string[]>,
				default: () => [],
			},
			consProp: {
				type: Array as PropType<string[]>,
				default: () => [],
			},
		},
		data() {
			return {
				title: this.titleProp,
				isExpanded: false,
				isHovered: false,
			};
		},
		computed: {
			shortString(s: string) {
				return createShortTitle(s);
			},
		},
		methods: {
			/**
			 * Grows the description box to fit its text.
			 */
			updateHeight() {
				this.$nextTick(() => {
					document.querySelectorAll<HTMLElement>(".auto-grow-description").forEach((description) => {
						description.style.height = "auto";
						description.style.height = `${description.scrollHeight}px`;
					});
				});
			},
		},
		mounted() {
			this.v$.$touch();
		},
		validations() {
			return {
				title: {
					required: helpers.withMessage("Option Title is required", required),
					$lazy: true,
				},
			};
		},
	});
</script>

<style lang="scss" scoped>
	@use "../static/mixins.scss" as *;

	body.vscode-high-contrast #professional-option-container {
		border: 1px solid var(--vscode-contrastBorder);
	}

	body.vscode-high-contrast .selected-option .codicon,
	body.vscode-high-contrast .selected-option h4 {
		color: var(--vscode-editor-background);
	}

	#professional-option-container {
		position: relative;
		margin: 1rem;
		padding: 1rem;
		max-width: 100%;
		width: 100%;
		border: 1px solid var(--vscode-input-foreground);

		& h4 {
			margin: 1.2rem 0 0.5rem 0;
		}

		&:hover {
			cursor: pointer;
			filter: brightness(110%);
			transform: scale(1.01);
		}
	}

	#professional-option-container.collapsed {
		height: 6.9rem;
		flex-wrap: nowrap;
		overflow: hidden;
	}

	#professional-option-container.expanded {
		height: auto;
	}

	#option-description-container {
		& .auto-grow-description {
			height: 39px;
			resize: none;
			overflow-y: hidden;
		}
	}

	#pros-and-cons {
		display: flex;
		margin: 1rem 0;
		width: 100%;
	}

	#pros-container,
	#cons-container {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		flex: 1;
		align-items: stretch;

		& h4 {
			margin-left: 1rem;
		}

		& input {
			padding: auto 0.5rem;
			width: 100%;
		}
	}

	.expand-arrow {
		position: absolute;
		top: 0.8rem;
		right: 0.8rem;
		transform: scale(1.2);

		&:hover {
			cursor: pointer;
		}
	}

	.option-grabber {
		position: absolute;
		top: 0.8rem;
		right: 50%;
		transform: scale(1.2);

		&:hover {
			cursor: grab;
		}

		&:active {
			cursor: grabbing;
		}
	}

	.delete-option-icon {
		position: absolute;
		top: 0.8rem;
		right: 5rem;
		transform: scale(1.2);
		&:hover {
			cursor: pointer;
		}
	}

	.visible {
		display: unset;
	}

	.invisible {
		display: none !important;
	}

	.invalid-input,
	.invalid-input:focus {
		border: 1.5px solid var(--vscode-editorError-foreground) !important;
		outline-color: var(--vscode-editorError-foreground) !important;
	}

	.error-message {
		margin-top: 0.5rem !important;
		color: var(--vscode-editorError-foreground);
	}
</style>
