<template>
	<div id="view">
		<div id="basic-view-header">
			<div id="header-buttons">
				<button id="back-button" class="secondary" @click="sendMessage('main')">
					<div id="back-button-content">
						<i class="codicon codicon-chevron-left"></i> Back to ADR overview
					</div>
				</button>
				<button id="text-editor-button" class="secondary" @click="openEditor">Open Text Editor</button>
			</div>
			<div id="toggle-container" v-if="!readOnly">
				<h4><strong>Editor Mode: </strong></h4>
				<h4>Basic</h4>
				<Toggle v-model="toggle" @change="switchToProfessionalTemplate"></Toggle>
				<h4>Professional</h4>
			</div>
		</div>
		<FileStatusBanner
			:state="fileState"
			:fields="changedFields"
			@reload="sendMessage('reloadAdr')"
			@dismiss="fileState = 'ok'"
		/>
		<FormatBanner :format="format" @upgrade="sendMessage('upgradeAdr')" />
		<div class="banner warning" v-if="frontmatterProblems.length">
			<i class="codicon codicon-warning"></i>
			<span>
				The frontmatter has YAML errors, so its fields (status, date, people, Technical Credit) can't be
				edited here: <em>{{ frontmatterProblems[0] }}</em>. Fix it in the text editor; everything else can
				still be edited and saved.
			</span>
		</div>
		<div class="banner" v-if="hiddenInBasic.length && !readOnly">
			<i class="codicon codicon-info"></i>
			<span>
				Not shown in basic mode, and kept as they are when you save: {{ hiddenInBasic.join(", ") }}. Switch
				to Professional to edit them.
			</span>
		</div>
		<div id="madr">
			<NygardReadOnly v-if="readOnly" :adr="modeSwitchPayload" />
			<!-- Kept mounted (v-show), so it holds the ADR's values when an upgrade turns a Nygard ADR into MADR 4.0. -->
			<MadrTemplateBasic
				v-show="!readOnly"
				@sendInput="getInput"
				@validated="enableButton"
				@invalidated="disableButton"
			></MadrTemplateBasic>
		</div>
		<div class="button-group" v-if="!readOnly">
			<button id="save-button" :disabled="!validated || fileState === 'missing'" @click="saveAdr">Save ADR</button>
		</div>
	</div>
</template>

<script lang="ts">
	import { defineComponent } from "vue";
	import MadrTemplateBasic from "../components/MadrTemplateBasic.vue";
	import FileStatusBanner from "../components/FileStatusBanner.vue";
	import FormatBanner from "../components/FormatBanner.vue";
	import NygardReadOnly from "../components/NygardReadOnly.vue";
	import Toggle from "@vueform/toggle";
	import saveAdr from "../mixins/save-adr";

	export default defineComponent({
		components: {
			MadrTemplateBasic,
			FileStatusBanner,
			FormatBanner,
			NygardReadOnly,
			Toggle,
		},
		mixins: [saveAdr],
		data() {
			return {
				toggle: false,
			};
		},
		methods: {
			/**
			 * Switches to the professional MADR template, revealing more fields while keeping the current
			 * user inputs.
			 */
			switchToProfessionalTemplate() {
				this.sendMessage(
					"switchViewingViewBasicToProfessional",
					JSON.stringify(this.modeSwitchPayload)
				);
			},
		},
		mounted() {
			// Signal to the extension that the webview is ready to receive ADR data
			this.sendMessage("webviewReady");
		},
	});
</script>

<style src="@vueform/toggle/themes/default.css"></style>

<style lang="scss" scoped>
	@use "../static/reset";
	@use "../static/vscode";
	@use "../static/mixins" as *;

	#view {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		margin: 0;
	}



	#basic-view-header {
		display: flex;
		justify-content: space-between;
		flex-shrink: 0;
	}

	#header-buttons {
		display: flex;
		margin-left: 1rem;
	}

	#back-button {
		@include button-sizing;
		@include button-styling;
		margin: 1.5rem 1rem;
		padding: 0.5rem 1rem;
		background: var(--vscode-button-secondaryBackground);
		flex-shrink: 0;
	}

	#back-button-content {
		@include centered-flex(row);
	}

	#text-editor-button {
		@include button-sizing;
		@include button-styling;
		width: 10%;
		margin: 1.5rem 1rem;
		padding: 0.5rem 1rem;
		background: var(--vscode-button-secondaryBackground);
		flex-shrink: 0;
	}


	#toggle-container {
		@include centered-flex(row);
		margin-right: 2rem;
		& h4 {
			margin: 0 0.5rem;
		}
	}

	.banner {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		margin: 0 2rem 0.5rem;
		padding: 0.5rem 0.75rem;
		border-left: 3px solid var(--vscode-textLink-foreground);
		background: var(--vscode-textBlockQuote-background);
		flex-shrink: 0;

		&.warning {
			border-left-color: var(--vscode-editorWarning-foreground);
		}

		& .codicon {
			margin-top: 0.15rem;
		}
	}

	#madr {
		width: 100%;
		overflow: auto;
		flex-grow: 1;
		height: auto;
	}


	.button-group {
		@include centered-flex(row);
		flex-shrink: 0;
		margin: 1rem;

		& #save-button {
			@include button-sizing;
			@include button-styling;
			background: var(--vscode-button-background);
			margin: 1rem;
			padding: 0.5rem 1rem;
			&:disabled {
				filter: brightness(50%);
				cursor: default;
			}
		}
	}
</style>
