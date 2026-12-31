<template>
	<div id="date-status-decision-makers-container">
		<div class="input">
			<p>Last Updated:</p>
			<!-- A date written another way than YYYY-MM-DD is shown as text: the date picker would show it blank. -->
			<input
				:type="dateAsText ? 'text' : 'date'"
				id="date"
				spellcheck="false"
				:placeholder="dateAsText ? 'YYYY-MM-DD' : undefined"
				:value="date"
				@input="emitDate(inputValue($event))"
			/>
			<div id="icon" class="tooltip">
				<div class="bottom">
					<p>The date where this ADR has been updated the last time.</p>
					<i></i>
				</div>
				<i class="codicon codicon-info"></i>
			</div>
		</div>
		<div class="input">
			<p>ADR Status:</p>
			<!-- Free text with suggestions: any status is shown and kept as written ("superseded by ADR-0008"). -->
			<input
				type="text"
				id="status"
				list="status-suggestions"
				spellcheck="false"
				placeholder="proposed, accepted, …"
				:value="status"
				@input="
					$emit('update:status', inputValue($event));
					$emit('validate');
				"
			/>
			<datalist id="status-suggestions">
				<option value="proposed"></option>
				<option value="accepted"></option>
				<option value="rejected"></option>
				<option value="deprecated"></option>
				<option value="superseded by ADR-"></option>
			</datalist>
			<div id="icon" class="tooltip">
				<div class="bottom">
					<p>The current status of this ADR: proposed, accepted, rejected, deprecated, or superseded by ADR-NNNN.</p>
					<i></i>
				</div>
				<i class="codicon codicon-info"></i>
			</div>
		</div>
		<div class="input">
			<p>Decision-makers:</p>
			<input
				type="text"
				id="decision-makers"
				spellcheck="true"
				:value="decisionMakers"
				@input="
					$emit('update:decisionMakers', inputValue($event));
					$emit('validate');
				"
			/>
			<div id="icon" class="tooltip">
				<div class="bottom">
					<p>Everyone involved in the decision, separated by commas.</p>
					<i></i>
				</div>
				<i class="codicon codicon-info"></i>
			</div>
		</div>
		<div class="input">
			<p>Consulted:</p>
			<input
				type="text"
				id="consulted"
				spellcheck="true"
				:value="consulted"
				@input="
					$emit('update:consulted', inputValue($event));
					$emit('validate');
				"
			/>
			<div id="icon" class="tooltip">
				<div class="bottom">
					<p>Everyone whose opinions are sought (SMEs); two-way communication. Separated by commas.</p>
					<i></i>
				</div>
				<i class="codicon codicon-info"></i>
			</div>
		</div>
		<div class="input">
			<p>Informed:</p>
			<input
				type="text"
				id="informed"
				spellcheck="true"
				:value="informed"
				@input="
					$emit('update:informed', inputValue($event));
					$emit('validate');
				"
			/>
			<div id="icon" class="tooltip">
				<div class="bottom">
					<p>Everyone kept up-to-date on progress; one-way communication. Separated by commas.</p>
					<i></i>
				</div>
				<i class="codicon codicon-info"></i>
			</div>
		</div>
	</div>
</template>

<script lang="ts">
	import { defineComponent } from "vue";
	import inputValue from "../mixins/input-value";

	const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

	export default defineComponent({
		mixins: [inputValue],
		name: "TemplateDateStatusDecisionMakersSection",
		props: {
			date: String,
			status: { type: String, default: "" },
			decisionMakers: String,
			consulted: String,
			informed: String,
		},
		data() {
			return {
				// Text field instead of the date picker, for a date the picker can't show. Decided when
				// a date arrives from the ADR, not while typing, so the field doesn't change under the cursor.
				dateAsText: false,
				typedDate: undefined as string | undefined,
			};
		},
		watch: {
			date: {
				immediate: true,
				handler(date: string | undefined) {
					if (date !== this.typedDate) {
						this.dateAsText = Boolean(date) && !ISO_DATE.test(date ?? "");
					}
				},
			},
		},
		methods: {
			emitDate(date: string) {
				this.typedDate = date;
				this.$emit("update:date", date);
				this.$emit("validate");
			},
		},
	});
</script>

<style lang="scss" scoped>
	@use "../static/mixins.scss" as *;

	body.vscode-dark #date {
		color-scheme: dark;
	}

	#date-status-decision-makers-container {
		@include centered-flex(row);
		width: 100%;
		margin-bottom: 2rem;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
	}

	.input {
		@include centered-flex(row);
		& p {
			margin-right: 0.5rem;
		}
		margin-right: 2.5rem;
	}

	#date {
		flex: 1;
		border: 1px solid var(--vscode-input-foreground);
		border-radius: 5px;
		margin: 0.25rem;
	}

	#status {
		background: var(--vscode-input-background);
		color: var(--vscode-input-foreground);
		border: 1px solid var(--vscode-input-foreground);
		border-radius: 5px;
		flex: 1;
		padding: 0.5rem;
		margin: 0.25rem;
	}

	#decision-makers {
		flex: 1;
		border: 1px solid var(--vscode-input-foreground);
		margin: 0.25rem;
		border-radius: 5px;
	}

	.tooltip .bottom {
		min-width: 25rem;
		max-width: 50rem;
		top: 40px;
		left: 50%;
		margin-left: 20px;
		transform: translate(-50%, 0);
		padding: 10px 20px;
		background: var(--vscode-input-background);
		color: var(--vscode-descriptionForeground);
		border-radius: 5px;
		position: absolute;
		z-index: 99;
		box-sizing: border-box;
		display: none;
	}

	.tooltip .bottom p {
		white-space: pre-line;
	}

	.tooltip:hover {
		z-index: 2;
	}

	.tooltip:hover .bottom {
		display: block;
	}

	.tooltip .bottom i {
		position: absolute;
		bottom: 100%;
		left: 45%;
		margin-left: -15px;
		width: 24px;
		height: 12px;
		overflow: hidden;
	}

	.tooltip .bottom i::after {
		content: "";
		position: absolute;
		width: 12px;
		height: 12px;
		left: 45%;
		transform: translate(-45%, 50%) rotate(45deg);
		background: var(--vscode-input-background);
	}
</style>
