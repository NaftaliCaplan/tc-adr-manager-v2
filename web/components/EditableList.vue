<template>
	<div class="editable-list">
		<draggable class="drag-area" :list="rows" v-bind="sortableOptions" @end="commit">
			<div v-for="(row, index) in rows" :key="row.key" class="list-row">
				<i class="codicon codicon-grabber list-grabber"></i>
				<textarea
					class="list-text"
					spellcheck="true"
					rows="1"
					:value="row.text"
					:placeholder="placeholder"
					:data-key="row.key"
					@input="edit(row, inputValue($event))"
					@blur="dropIfEmpty(row)"
				/>
				<i class="codicon codicon-close list-delete" title="Remove" @click="remove(index)"></i>
			</div>
		</draggable>
		<div class="list-row new-row">
			<i class="codicon codicon-add"></i>
			<textarea class="list-text" spellcheck="true" rows="1" :placeholder="placeholder" @input="add($event)" />
		</div>
	</div>
</template>

<script lang="ts">
	import { defineComponent, PropType } from "vue";
	import inputValue from "../mixins/input-value";
	import { VueDraggableNext } from "vue-draggable-next";

	interface Row {
		/** Stable identity, so Vue keeps each textarea (and its cursor) while rows move. */
		key: number;
		text: string;
	}

	/**
	 * An editable, reorderable list of texts (a bullet list in the ADR).
	 * `v-model` gets the list without blank entries; the row for a new item is only shown,
	 * never part of the list, and dragging only reorders existing items.
	 */
	export default defineComponent({
		mixins: [inputValue],
		name: "EditableList",
		components: { draggable: VueDraggableNext },
		props: {
			modelValue: { type: Array as PropType<string[]>, default: () => [] },
			placeholder: { type: String, default: "" },
		},
		emits: ["update:modelValue"],
		data() {
			return {
				rows: this.modelValue.map((text, key) => ({ key, text })) as Row[],
				nextKey: this.modelValue.length,
				// Options for SortableJS, which the draggable list takes as attributes, not as declared props.
				sortableOptions: { handle: ".list-grabber" } as Record<string, unknown>,
			};
		},
		watch: {
			modelValue(value: string[]) {
				// Replaced from outside (e.g. data loaded): start over. Our own updates come back
				// equal to our rows minus blank ones still being edited, and are left alone.
				const mine = this.filled();
				if (value.length !== mine.length || value.some((v, i) => v !== mine[i])) {
					this.rows = value.map((text) => ({ key: this.nextKey++, text }));
					this.resizeAll();
				}
			},
		},
		methods: {
			filled(): string[] {
				return this.rows.map((row) => row.text).filter((text) => text.trim() !== "");
			},
			/** Sends the list (blank items left out) to the parent. */
			commit() {
				this.$emit("update:modelValue", this.filled());
			},
			edit(row: Row, text: string) {
				row.text = text;
				this.commit();
				this.resizeAll();
			},
			/** A row emptied by editing goes away once you leave it. */
			dropIfEmpty(row: Row) {
				const index = this.rows.indexOf(row);
				if (index !== -1 && row.text.trim() === "") {
					this.remove(index);
				}
			},
			remove(index: number) {
				this.rows.splice(index, 1);
				this.commit();
			},
			/** Typing in the blank row starts a new item and moves the cursor into it. */
			add(event: Event) {
				const field = event.target as HTMLTextAreaElement;
				const text = field.value;
				field.value = "";
				if (text.trim() === "") {
					return;
				}
				const key = this.nextKey++;
				this.rows.push({ key, text });
				this.commit();
				this.$nextTick(() => {
					const row = (this.$el as HTMLElement).querySelector<HTMLTextAreaElement>(`[data-key="${key}"]`);
					row?.focus();
					row?.setSelectionRange(text.length, text.length);
					this.resizeAll();
				});
			},
			/** Grows every textarea in this list to fit its text. */
			resizeAll() {
				this.$nextTick(() => {
					(this.$el as HTMLElement).querySelectorAll<HTMLTextAreaElement>(".list-text").forEach((field) => {
						field.style.height = "auto";
						field.style.height = `${field.scrollHeight}px`;
					});
				});
			},
		},
		mounted() {
			this.resizeAll();
		},
	});
</script>

<style lang="scss" scoped>
	.editable-list {
		width: 100%;
	}

	.drag-area {
		display: flex;
		flex-direction: column;
		width: 100%;
	}

	.list-row {
		display: flex;
		align-items: center;
		margin: 0.5rem 0;

		& .codicon {
			flex-shrink: 0;
			transform: scale(1.2);
		}
	}

	.list-text {
		flex-grow: 1;
		min-height: 39px;
		margin: 0 0.5rem;
		resize: none;
		overflow-y: hidden;
	}

	.list-grabber {
		&:hover {
			cursor: grab;
		}
		&:active {
			cursor: grabbing;
		}
	}

	.list-delete:hover {
		cursor: pointer;
	}

	.new-row .codicon {
		opacity: 0.6;
	}
</style>
