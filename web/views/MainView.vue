<template>
	<div id="main">
		<h1 class="logo"><span class="logo-tc">TC</span>-ADR Manager</h1>
		<div id="adr-list" ref="adrList" @scroll="saveScroll">
			<div class="adr-folder" v-for="(folder, index) in nonEmptySortedWorkspaceFolders" :key="index">
				<h2>
					<strong>{{ folder }}</strong>
				</h2>
				<div class="adr-folder-list" v-for="(adr, adrIndex) in adrsInFolder(folder)" :key="adrIndex">
					<ADRContainer
						:key="index"
						:adr="adr"
						@requestDelete="requestDelete(adr)"
						@requestEdit="requestEdit(adr)"
					></ADRContainer>
				</div>
			</div>
			<h1 v-if="!adrsAvailable">No ADRs detected in the workspace.</h1>
		</div>

		<button id="add-adr-button" @click="sendMessage('add')">Add ADR</button>
	</div>
</template>

<script lang="ts">
	import { defineComponent } from "vue";
	import ADRContainer from "../components/ADRContainer.vue";
	import vscode from "../mixins/vscode-api-mixin";
	import type { AdrSummary } from "../../src/adr/webview";
	import { cleanPathString } from "../../src/plugins/utils";

	export default defineComponent({
		components: {
			ADRContainer,
		},
		mixins: [vscode],
		data() {
			return {
				allAdrs: [] as {
					adr: AdrSummary;
					fullPath: string;
					relativePath: string;
					fileName: string;
				}[],
				workspaceFolders: [] as string[],
				adrDirectory: "",
				// Replies still awaited before the list is complete and the scroll position can be restored.
				awaiting: new Set(["fetchAdrs", "getWorkspaceFolders", "getAdrDirectory"]),
			};
		},
		computed: {
			/**
			 * Sorts the fetched ADRs by their filename such that the lowest-numbered ADR
			 * from all workspace folders is displayed at the top.
			 */
			sortedAdrs() {
				return [...this.allAdrs].sort((a, b) => {
					return (
						a.relativePath.localeCompare(b.relativePath) ||
						a.fileName.localeCompare(b.fileName, undefined, { numeric: true })
					);
				});
			},
			/**
			 * Returns an array of all workspace folders which contain at least one ADR.
			 */
			nonEmptySortedWorkspaceFolders() {
				return this.workspaceFolders
					.filter((folder) => {
						return this.adrsInFolder(folder).length > 0;
					})
					.sort((a, b) => {
						return a.localeCompare(b);
					});
			},
			/**
			 * Returns true iff the extension has detected at least one ADR.
			 */
			adrsAvailable() {
				return this.allAdrs.length > 0;
			},
		},
		methods: {
			/**
			 * Remembers how far the ADR list is scrolled, so coming back from an ADR returns to the same place.
			 */
			saveScroll() {
				this.saveState("adrListScrollTop", (this.$refs.adrList as HTMLElement).scrollTop);
			},
			/**
			 * Scrolls the ADR list back to where it was, once, when the last of the first three replies (ADRs,
			 * workspace folders, ADR directory) has arrived: the list is rendered only from all three.
			 */
			received(command: string) {
				if (!this.awaiting.delete(command) || this.awaiting.size > 0) {
					return;
				}
				const top = this.loadState("adrListScrollTop");
				if (typeof top === "number" && top > 0) {
					this.$nextTick(() => {
						(this.$refs.adrList as HTMLElement).scrollTop = top;
					});
				}
			},
			/**
			 * Returns an array of ADRs that are located inside of the specified folder.
			 * @param folder The folder the ADRs should be located in
			 */
			adrsInFolder(folder: string) {
				return this.sortedAdrs.filter((adr) => {
					return adr.relativePath.includes(cleanPathString(folder + "/" + this.adrDirectory));
				});
			},
			/**
			 * Sends a message to the extension to open the specified ADR in the ADR Manager editor.
			 * @param adr The ADR to open
			 */
			requestEdit(adr: {
				adr: AdrSummary;
				fullPath: string;
				relativePath: string;
				fileName: string;
			}) {
				this.sendMessage("view", { fullPath: adr.fullPath });
			},
			/**
			 * Sends a message to the extension to initialize the deletion of the specified ADR file.
			 * @param adr The ADR to be deleted
			 */
			requestDelete(adr: {
				adr: AdrSummary;
				fullPath: string;
				relativePath: string;
				fileName: string;
			}) {
				this.sendMessage("requestDelete", { title: adr.adr.title, fullPath: adr.fullPath });
			},
		},
		/**
		 * Sets up event listeners to receive messages and data from the extension, and fetch ADRs
		 * upon rendering the view.
		 */
		mounted() {
			window.addEventListener("message", (event) => {
				const message = event.data;
				switch (message.command) {
					case "fetchAdrs": {
						this.allAdrs = JSON.parse(message.adrs);
						break;
					}
					case "getWorkspaceFolders": {
						this.workspaceFolders = JSON.parse(message.workspaceFolders);
						break;
					}
					case "getAdrDirectory": {
						this.adrDirectory = message.adrDirectory;
						break;
					}
				}
				this.received(message.command);
			});
			this.sendMessage("fetchAdrs");
			this.sendMessage("getWorkspaceFolders");
			this.sendMessage("getAdrDirectory");
		},
	});
</script>

<style lang="scss" scoped>
	@use "../static/reset";
	@use "../static/vscode";
	@use "../static/mixins" as *;

	#main {
		width: 100%;
		height: 100%;
		@include centered-flex(column);
		padding: 0;
		margin-top: 2rem;
	}

	.logo {
		margin: 1rem 0;
		font-size: 2.5rem;
		font-weight: 600;
		letter-spacing: 0.02em;
		color: var(--vscode-foreground);
	}

	.logo-tc {
		color: var(--vscode-textLink-foreground);
	}

	#adr-list {
		width: 90%;
		min-height: 40%;
		max-height: 60%;
		overflow: scroll;
		margin: 1rem;

		& h1 {
			margin-top: 5rem;
			text-align: center;
		}
	}

	.adr-folder {
		margin-bottom: 2rem;
	}

	#add-adr-button {
		@include button-sizing;
		@include button-styling;
		background: green;
		border: 1px solid var(--vscode-contrastBorder);
		margin: 0.5rem 0 2rem 0;
	}
</style>
