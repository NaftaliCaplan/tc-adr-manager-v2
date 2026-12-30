/**
 * @jest-environment node
 *
 * The upgrade keeps every line it has no reason to change (audit 2026-12). Lines it may rewrite:
 * the frontmatter, headings, metadata (MADR 2 bullets, Nygard's Date line and first Status
 * paragraph), and the first line of each MADR 2 Positive/Negative bullet (which gains
 * `Good, because`). Every other non-blank line must still be in the result, as a multiset:
 * Nygard Consequences and moved comments may change place.
 */
import fc from "fast-check";
import { readAdr } from "../../adr/read";
import { upgradeToMadr4 } from "../../adr/upgrade";

/** Non-blank lines of `source` the upgrade may not rewrite that are missing from `result`. */
function lostLines(source: string, result: string): string[] {
	const parsed = readAdr(source);
	const rewritable = new Set<number>();
	const range = (start: number, end: number) => {
		for (let l = start; l < end; l++) {
			rewritable.add(l);
		}
	};
	if (parsed.doc.frontmatter) {
		range(parsed.doc.frontmatter.start, parsed.doc.frontmatter.end);
	}
	// Every heading the reader noted, and the title's.
	parsed.sections.forEach((s) => rewritable.add(s.heading));
	const h1 = parsed.doc.sections.find((s) => s.level === 1);
	if (h1) {
		rewritable.add(h1.heading);
	}
	for (const [name, slot] of Object.entries(parsed.slots)) {
		if (slot.kind === "span" && name.startsWith("meta.")) {
			range(slot.start.line, slot.end.line + 1);
		}
		if (slot.kind === "list" && /^outcome\.consequences\.(good|neutral|bad)$/.test(name)) {
			slot.items.forEach((item) => rewritable.add(item.start));
		}
	}
	const left = new Map<string, number>();
	for (const line of result.split(/\r\n|\n|\r/)) {
		left.set(line.trimEnd(), (left.get(line.trimEnd()) ?? 0) + 1);
	}
	const lost: string[] = [];
	parsed.doc.lines.forEach(({ text }, i) => {
		const key = text.trimEnd();
		if (rewritable.has(i) || key.trim() === "") {
			return;
		}
		const n = left.get(key) ?? 0;
		if (n === 0) {
			lost.push(text);
		} else {
			left.set(key, n - 1);
		}
	});
	return lost;
}

describe("lines the upgrade has no reason to change are kept", () => {
	test.each([
		["Nygard Status written as a bullet", "# T\n\n## Status\n\n* Accepted\n\n## Context\n\nC\n\n## Decision\n\nD\n"],
		["Nygard Status with a comment", "# T\n\n## Status\n\n<!-- voted 2020-01-01 -->\nAccepted\n\n## Context\n\nC\n\n## Decision\n\nD\n"],
		["MADR 2 Positive Consequences with a comment", "# T\n\n* Status: accepted\n\n## Decision Outcome\n\n### Positive Consequences\n\n<!-- measured in CI -->\n* Fast\n"],
	])("%s", (_name, text) => {
		const result = upgradeToMadr4(text);
		expect(result.kind).toBe("upgraded");
		expect(lostLines(text, (result as { text: string }).text)).toEqual([]);
	});
});

describe("generated ADRs: every line is kept, or the upgrade refuses", () => {
	const paragraph = fc.constantFrom("Plain text.", "Text with `code`.", "<!-- a comment -->", "> quote", "| a | b |", "Text\nwrapped");
	const list = fc.constantFrom(["* a", "* b"], ["- a", "  continued", "- b"], ["1. one", "2. two"], ["* a", "  * nested"]);
	const block = fc.oneof(paragraph.map((p) => [p]), list, fc.constant(["```", "# not heading", "```"]));
	const content = fc.array(block, { maxLength: 3 }).map((blocks) => blocks.flatMap((b) => [...b, ""]));

	const nygard = fc
		.tuple(
			fc.constantFrom("# 1. T", "# T"),
			fc.constantFrom([] as string[], ["Date: 2020-01-01", ""]),
			fc.oneof(fc.constant(["Accepted", ""]), fc.constant(["Proposed", "", "Supersedes [1](1.md)", ""]), content),
			content,
			content,
			content,
			fc.boolean(),
			fc.option(fc.tuple(fc.constantFrom("## Notes", "## Links", "## More Information"), content))
		)
		.map(([h1, date, status, context, decision, consequences, decisionFirst, extra]) => {
			const d = ["## Decision", "", ...decision];
			const c = ["## Consequences", "", ...consequences];
			return [
				h1,
				"",
				...date,
				"## Status",
				"",
				...status,
				"## Context",
				"",
				...context,
				...(decisionFirst ? [...d, ...c] : [...c, ...d]),
				...(extra ? [extra[0], "", "SENTINEL-1", "", ...extra[1]] : []),
			].join("\n");
		});

	const madr2 = fc
		.tuple(
			fc.constantFrom(["* Status: accepted", "* Deciders: A, B", "* Tags: t"], ["- Status: proposed"], ["* Status: accepted", "", "* Date: 2020"]),
			fc.boolean(),
			content,
			fc.constantFrom('Chosen option: "Option A", because x.', ""),
			content,
			fc.option(fc.constantFrom(["* fast", "  wrapped", "* nice"], ["- one"], ["<!-- measured -->", "* fast"], ["*\tfast"], [] as string[])),
			fc.option(fc.constantFrom(["* slow"], ["- two", "- three"], ["<!-- c -->", "", "* slow"])),
			fc.option(content),
			fc.constantFrom("\n", "")
		)
		.map(
			([meta, story, context, chosen, decision, good, bad, more, end]) =>
				[
					"# T",
					"",
					...meta,
					"",
					...(story ? ["Technical Story: TS-1", ""] : []),
					"## Context and Problem Statement",
					"",
					...context,
					"## Considered Options",
					"",
					"* Option A",
					"* Option B",
					"",
					"## Decision Outcome",
					"",
					chosen,
					"",
					...decision,
					...(good ? ["### Positive Consequences", "", ...good, ""] : []),
					...(bad ? ["### Negative Consequences", "", ...bad, ""] : []),
					...(more ? ["## More Information", "", ...more] : []),
				]
					.join("\n")
					.replace(/\n+$/, "") + end
		);

	test("every line the upgrade has no reason to change is kept, or it refuses", () => {
		fc.assert(
			fc.property(fc.oneof(nygard, madr2), (text) => {
				const result = upgradeToMadr4(text);
				if (result.kind === "upgraded") {
					expect(lostLines(text, result.text)).toEqual([]);
				}
			}),
			{ numRuns: 1000, seed: 7 }
		);
	});
});
