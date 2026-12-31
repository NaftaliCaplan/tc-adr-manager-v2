// Templates can't hold TypeScript casts in this build (rollup-plugin-vue compiles template expressions
// as JavaScript), so components read an input's text through this typed helper instead of
// `$event.target.value`.
import { defineComponent } from "vue";

// defineComponent, not a plain object: see vscode-api-mixin.ts.
export default defineComponent({
	methods: {
		/**
		 * Returns the current text of the input, textarea or select an input event came from.
		 * @param event The DOM event fired by the element
		 */
		inputValue(event: Event): string {
			return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
		},
	},
});
