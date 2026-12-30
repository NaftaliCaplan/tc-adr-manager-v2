/**
 * @jest-environment node
 *
 * Generated ADRs built from realistic fragments (audit 2026-12), with sentinel lines in places no field owns
 * (unknown sections, unknown frontmatter keys, comments, non-metadata bullets). Every successful
 * save or upgrade must keep every sentinel byte-for-byte; failures must be the designed refusal.
 */
import fc from "fast-check";
import { readAdr } from "../../adr/read";
import { upgradeToMadr4 } from "../../adr/upgrade";
import { IncomingFields, writeAdr, WriteVerificationError } from "../../adr/write";
import { MUTATIONS } from "./edit-cases";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const S = (n: number) => `SENTINEL-${n} keep me`;

const bullet = fc.constantFrom("*", "-", "+");
const heading = (level: number, t: string) => fc.constantFrom(`${"#".repeat(level)} ${t}`, `${"#".repeat(level)} ${t} ${"#".repeat(level)}`, `${"#".repeat(level)}  ${t}  `);

/** A body section: [heading, content lines]. */
const part = (h: fc.Arbitrary<string>, content: fc.Arbitrary<string[]>) => fc.tuple(h, content).map(([a, b]) => [a, "", ...b, ""]);

const listOf = (items: string[]) => bullet.map((m) => items.map((i) => `${m} ${i}`));

const frontmatter = (kind: "madr4" | "madr3" | "none" | "jekyll") =>
	kind === "none"
		? fc.constant<string[]>([])
		: kind === "jekyll"
		? fc.constant(["---", "layout: post", `x-sentinel: "${S(1)}"`, "---", ""])
		: fc
				.tuple(
					fc.constantFrom("status: accepted", "status: 'proposed'", 'status: "accepted" # c'),
					fc.constantFrom("date: 2024-01-02", "date: '2024-01-02'"),
					fc.constantFrom(
						[`${kind === "madr3" ? "deciders" : "decision-makers"}: [A, B]`],
						[`${kind === "madr3" ? "deciders" : "decision-makers"}:`, "  - A", "  - B"],
						[`${kind === "madr3" ? "deciders" : "decision-makers"}: Sam (lead)`]
					)
				)
				.map(([s, d, dm]) => ["---", s, d, ...dm, `x-sentinel: "${S(1)}"`, `# ${S(2)}`, "---", ""]);

const madrDoc = (fmKind: "madr4" | "madr3" | "none" | "jekyll", madr2: boolean) =>
	fc
		.tuple(
			frontmatter(fmKind),
			heading(1, "Use something good"),
			madr2 ? listOf(["Status: accepted", "Deciders: A, B", "Date: 2020-01-01", `Tags: ${S(3)}`]) : fc.constant<string[]>([]),
			fc.boolean(),
			part(heading(2, "Context and Problem Statement"), fc.constantFrom(["Some context here.", "", "More context.", "", `<!-- ${S(4)} -->`], ["Context with a fence:", "", "```", "## Not a heading", "```"])),
			fc.option(part(heading(2, "Decision Drivers"), listOf(["driver one", "driver two"]))),
			part(heading(2, "Considered Options"), listOf(["Option A", "Option B"])),
			part(
				heading(2, "Decision Outcome"),
				fc.constantFrom(['Chosen option: "Option A", because it is best.'], ["Chosen option: Option A, because it is best."], ["We went with A."])
			),
			madr2
				? fc.tuple(listOf(["Fast builds", "Happy devs"]), listOf(["Slow tests"])).map(([p, n]) => ["### Positive Consequences", "", ...p, "", "### Negative Consequences", "", ...n, ""])
				: fc.option(listOf(["Good, because fast", "Bad, because slow"]).map((l) => ["### Consequences", "", ...l, ""]), { nil: [] as string[] }),
			fc.option(part(heading(2, "Follow-up"), fc.constant([S(5), "", `* ${S(6)}`]))),
			fc.option(
				fc.constant([
					"## Pros and Cons of the Options",
					"",
					"### Option A",
					"",
					"* Good, because x",
					"",
					"### Option B",
					"",
					"* Bad, because y",
					"",
					"### Appendix",
					"",
					`${S(7)}`,
					"",
				])
			),
			fc.option(part(heading(2, "More Information"), fc.constant(["More info text."]))),
			fc.option(part(heading(2, "Links"), fc.constant(["* [x](https://example.com)"])))
		)
		.map(([fm, h1, meta, story, ...rest]) => {
			const body = [h1, "", ...(meta.length ? [...meta, ""] : []), ...(madr2 && story ? ["Technical Story: TS-1", ""] : [])];
			return [...fm, ...body, ...rest.flatMap((r) => (r ? r : []))].join("\n");
		});

const nygardDoc = fc
	.tuple(
		fc.constantFrom("# 3. Use something good", "# Use something good"),
		fc.constantFrom([] as string[], ["Date: 2020-01-01", ""]),
		fc.constantFrom(["Accepted"], ["Accepted", "", "Supersedes [1](0001.md)"], ["Superseded by [5](0005.md)"]),
		fc.constantFrom(["Context text."], ["Context text.", "", `<!-- ${S(4)} -->`, "", "More."]),
		fc.constantFrom(["We will do it."]),
		fc.constantFrom(["* it is fast", "* it is slow"], ["Things get better."]),
		fc.boolean()
	)
	.map(([h1, date, status, ctx, dec, cons, notes]) =>
		[h1, "", ...date, "## Status", "", ...status, "", "## Context", "", ...ctx, "", "## Decision", "", ...dec, "", "## Consequences", "", ...cons, "", ...(notes ? ["## Notes", "", S(5), ""] : [])].join("\n")
	);

const anyDoc = fc.oneof(
	fc.constantFrom("madr4", "madr3", "none", "jekyll").chain((k) => madrDoc(k as "madr4", false)),
	fc.constantFrom("none", "jekyll").chain((k) => madrDoc(k as "none", true)),
	nygardDoc
);

/** Line-ending / BOM / trailing-whitespace / final-newline variants. */
const shaped = fc
	.tuple(anyDoc, fc.constantFrom("lf", "crlf", "mixed"), fc.boolean(), fc.boolean(), fc.boolean())
	.map(([doc, eol, bom, noFinal, trailingWs]) => {
		let lines = doc.split("\n");
		if (trailingWs) {
			lines = lines.map((l) => (l.startsWith("---") || l === "" ? l : l + "  "));
		}
		let text = lines.map((l, i) => l + (eol === "crlf" || (eol === "mixed" && i % 3 === 0) ? "\r\n" : "\n")).join("");
		if (noFinal) {
			text = text.replace(/(\r\n|\n)+$/, "");
		}
		return (bom ? "\ufeff" : "") + text;
	});

const sentinels = (text: string) => text.split(/\r\n|\n|\r/).filter((l) => l.includes("SENTINEL"));

const TRICKY = [
	"a: b # c",
	"'quoted' \"double\"",
	"- looks like a bullet",
	"line one\nline two",
	"para one\n\npara two",
	"ünïcödé — ✓ 日本",
	"---",
	"1. numbered",
	"trailing #",
	"<b>html</b>",
	"* star",
	"Good, because tricky",
	"x, y, z",
	"`code` and **bold**",
	"[link](https://example.com)",
];
const TRICKY_MUTATIONS: [string, (f: IncomingFields, v: string) => void][] = [
	["title", (f, v) => (f.title = v)],
	["status", (f, v) => (f.status = v)],
	["date", (f, v) => (f.date = v)],
	["decisionMakers", (f, v) => (f.decisionMakers = [v, "Other"])],
	["context", (f, v) => (f.contextAndProblemStatement = v)],
	["driver", (f, v) => (f.decisionDrivers = [...f.decisionDrivers, v])],
	["option title", (f, v) => f.consideredOptions[0] && (f.consideredOptions[0].title = v)],
	["option added", (f, v) => f.consideredOptions.push({ title: v, description: v, args: [{ kind: "good", text: v }] })],
	["chosen", (f, v) => (f.decisionOutcome.chosenOption = v)],
	["explanation", (f, v) => (f.decisionOutcome.explanation = v)],
	["consequence", (f, v) => f.decisionOutcome.consequences.push({ kind: "bad", text: v })],
	["confirmation", (f, v) => (f.decisionOutcome.confirmation = v)],
	["moreInformation", (f, v) => (f.moreInformation = v)],
	["link", (f, v) => (f.links = [...f.links, v])],
];

describe("the writer keeps text it doesn't own", () => {
	test.each(TRICKY_MUTATIONS.map(([n, c]) => [n, c] as const))("tricky %s", (_name, change) => {
		fc.assert(
			fc.property(shaped, fc.constantFrom(...TRICKY), (text, value) => {
				const parsed = readAdr(text);
				const incoming = clone(parsed.fields) as IncomingFields;
				change(incoming, value);
				let result;
				try {
					result = writeAdr(text, parsed.fields, incoming);
				} catch (e) {
					if (e instanceof WriteVerificationError) {
						return;
					}
					throw e;
				}
				expect(sentinels(result.text)).toEqual(sentinels(text));
				const again = readAdr(result.text);
				expect(writeAdr(result.text, again.fields, clone(again.fields)).edits).toEqual([]);
			}),
			{ numRuns: 60 }
		);
	});

	test.each(MUTATIONS.map(([n, c]) => [n, c] as const))("%s", (_name, change) => {
		fc.assert(
			fc.property(shaped, (text) => {
				const parsed = readAdr(text);
				const incoming = clone(parsed.fields) as IncomingFields;
				change(incoming);
				let result;
				try {
					result = writeAdr(text, parsed.fields, incoming);
				} catch (e) {
					if (e instanceof WriteVerificationError) {
						return;
					}
					throw e;
				}
				expect(sentinels(result.text)).toEqual(sentinels(text));
				expect(result.text.startsWith("\ufeff")).toBe(text.startsWith("\ufeff"));
				if (!/\r\n/.test(text)) {
					expect(result.text).not.toMatch(/\r/);
				}
				if (!/\n/.test(text.replace(/\r\n/g, ""))) {
					expect(result.text.replace(/\r\n/g, "")).not.toMatch(/\n/);
				}
				// A second save of the same edit from the new state is a no-op.
				const again = readAdr(result.text);
				expect(writeAdr(result.text, again.fields, clone(again.fields)).edits).toEqual([]);
			}),
			{ numRuns: 50 }
		);
	});

	test("no-op save is zero edits", () => {
		fc.assert(
			fc.property(shaped, (text) => {
				const p = readAdr(text);
				expect(writeAdr(text, p.fields, clone(p.fields)).edits).toEqual([]);
			}),
			{ numRuns: 400 }
		);
	});
});

describe("the upgrade", () => {
	test("keeps sentinels, preserves BOM/EOL, idempotent, or refuses", () => {
		fc.assert(
			fc.property(shaped, (text) => {
				const r = upgradeToMadr4(text);
				if (r.kind !== "upgraded") {
					return;
				}
				expect(sentinels(r.text)).toEqual(sentinels(text));
				expect(r.text.startsWith("\ufeff")).toBe(text.startsWith("\ufeff"));
				if (!/\r/.test(text)) {
					expect(r.text).not.toMatch(/\r/);
				}
				if (!/\n/.test(text.replace(/\r\n/g, ""))) {
					expect(r.text.replace(/\r\n/g, "")).not.toMatch(/\n/);
				}
				expect(upgradeToMadr4(r.text)).toEqual({ kind: "already" });
				const p = readAdr(r.text);
				expect(writeAdr(r.text, p.fields, clone(p.fields)).edits).toEqual([]);
			}),
			{ numRuns: 500 }
		);
	});
});

describe("junk documents never crash", () => {
	const LINE = fc.constantFrom(
		"# Title", "# 3. Numbered", "## Status", "Accepted", "## Context", "## Context and Problem Statement", "## Decision", "## Decision Outcome",
		"## Consequences", "### Consequences", "### Positive Consequences", "### Negative Consequences", "### Neutral Consequences", "### Confirmation",
		"## Considered Options", "## Pros and Cons of the Options", "### A", "### B", "## More Information", "## Links", "## Known Tech Debt",
		"## Decision Drivers", "## Follow-up", "* Status: accepted", "* Deciders: A, B", "* Date: 2020", "*\tStatus: x", "  * nested", "- A", "+ B", "1. A", "2) B",
		"* Good, because x", "* Bad/deferred, because y", "* plain", "Chosen option: \"A\", because z", "Chosen option: A", "Chosen option: **A** — z",
		"Technical Story: T", "Date: 2020-01-01", "```", "~~~", "<!-- c -->", "<!--", "-->", "---", "...", "status: accepted", "deciders: [A]",
		"decision-makers:", "  - X", "tc-confidence: 3", "", "", "   ", "\t", "text", "#", "###### deep", "# T #", "Setext", "===", "  continued"
	);
	const DOC = fc
		.tuple(fc.array(fc.tuple(LINE, fc.constantFrom("\n", "\r\n", "\r")), { maxLength: 40 }), fc.boolean())
		.map(([ls, bom]) => (bom ? "\ufeff" : "") + ls.map(([t, e]) => t + e).join(""));

	test("read, upgrade, edit", () => {
		const failures = new Map<string, string>();
		const record = (where: string, e: unknown, text: string) => {
			const key = `${where}: ${String(e)}`;
			const prev = failures.get(key);
			if (prev === undefined || text.length < prev.length) {
				failures.set(key, text);
			}
		};
		fc.assert(
			fc.property(DOC, fc.nat(MUTATIONS.length - 1), (text, m) => {
				let p;
				try {
					p = readAdr(text);
				} catch (e) {
					record("read", e, text);
					return;
				}
				try {
					const noop = writeAdr(text, p.fields, clone(p.fields)).edits;
					if (noop.length) {
						record("noop", "edits", text);
					}
				} catch (e) {
					record("noop", e, text);
				}
				try {
					const r = upgradeToMadr4(text);
					if (r.kind === "upgraded" && readAdr(r.text).format !== "madr4") {
						record("upgrade", "not madr4", text);
					}
				} catch (e) {
					record("upgrade", e, text);
				}
				const incoming = clone(p.fields) as IncomingFields;
				MUTATIONS[m][1](incoming);
				try {
					writeAdr(text, p.fields, incoming);
				} catch (e) {
					if (!(e instanceof WriteVerificationError)) {
						record(`write ${MUTATIONS[m][0]}`, e, text);
					}
				}
			}),
			{ numRuns: 3000, seed: 42 }
		);
		expect([...failures.keys()]).toEqual([]);
	});
});
