import useVuelidate, { Validation, ValidationArgs } from "@vuelidate/core";
import type { Ref } from "vue";

/**
 * `useVuelidate()` for a component whose rules are in its `validations()` option. Vuelidate's types can't
 * see rules declared there, so the component names their shape and the state they check, e.g.
 * `useValidationOf<{ title: ValidationRuleCollection }, { title: string }>()`, and its template can then
 * read `v$.title` (with `v$.title.$model` typed as a string).
 */
export function useValidationOf<Rules extends ValidationArgs, State>(): Ref<Validation<Rules, State>> {
	return useVuelidate() as unknown as Ref<Validation<Rules, State>>;
}
