/**
 * @jest-environment node
 */
import { deleteOption, moveOption, pickOption, renameOption, Selection } from "../../adr/selection";

const titles = ["YAML frontmatter (`tc-*` keys)", "Separate file", "Inline comments"];
// An ADR whose `Chosen option:` line names the first option in short.
const short: Selection = { index: 0, chosen: "YAML frontmatter" };

describe("pickOption", () => {
	test("clicking the chosen option (or anywhere in its card) keeps the text as written", () => {
		expect(pickOption(short, titles, 0)).toBe(short);
	});

	test("picking another option chooses it by its title", () => {
		expect(pickOption(short, titles, 2)).toEqual({ index: 2, chosen: "Inline comments" });
	});

	test("picking an option when none is chosen", () => {
		expect(pickOption({ index: -1, chosen: "" }, titles, 1)).toEqual({ index: 1, chosen: "Separate file" });
	});

	test("an unmatched chosen name stays until another option is picked", () => {
		const unmatched = { index: -1, chosen: "Something else" };
		expect(pickOption(unmatched, titles, -1)).toBe(unmatched);
		expect(pickOption(unmatched, titles, 0)).toEqual({ index: 0, chosen: titles[0] });
	});
});

describe("renameOption", () => {
	test("the chosen text follows its option when it was the option's title", () => {
		expect(renameOption({ index: 1, chosen: "Separate file" }, 1, "Separate file", "Sidecar file")).toEqual({
			index: 1,
			chosen: "Sidecar file",
		});
	});

	test("a short chosen name is left for the writer to keep in step", () => {
		expect(renameOption(short, 0, titles[0], "YAML frontmatter (tc keys)")).toBe(short);
	});

	test("renaming another option changes nothing", () => {
		expect(renameOption(short, 2, titles[2], "Comments")).toBe(short);
	});
});

describe("deleteOption", () => {
	test("deleting the chosen option leaves nothing chosen", () => {
		expect(deleteOption(short, 0)).toEqual({ index: -1, chosen: "" });
	});

	test("deleting an option above the chosen one shifts the index, not the text", () => {
		expect(deleteOption({ index: 2, chosen: "Inline" }, 0)).toEqual({ index: 1, chosen: "Inline" });
	});

	test("deleting an option below the chosen one changes nothing", () => {
		expect(deleteOption(short, 2)).toBe(short);
	});
});

describe("moveOption", () => {
	// Every drag of a 4-item list: the chosen option must still be the same item afterwards.
	const items = ["a", "b", "c", "d"];
	for (let chosen = 0; chosen < items.length; chosen++) {
		for (let from = 0; from < items.length; from++) {
			for (let to = 0; to < items.length; to++) {
				test(`chosen ${items[chosen]}, drag ${from} -> ${to}`, () => {
					const after = [...items];
					after.splice(to, 0, after.splice(from, 1)[0]);
					const sel = moveOption({ index: chosen, chosen: "short name" }, from, to);
					expect(after[sel.index]).toBe(items[chosen]);
					expect(sel.chosen).toBe("short name");
				});
			}
		}
	}

	test("nothing chosen stays nothing chosen", () => {
		expect(moveOption({ index: -1, chosen: "" }, 0, 2)).toEqual({ index: -1, chosen: "" });
	});
});
