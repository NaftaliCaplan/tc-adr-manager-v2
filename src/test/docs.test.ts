/**
 * @jest-environment node
 *
 * The docs name things in the code: files, scripts, settings, commands. These tests fail when one
 * of those names no longer exists, so the docs can't quietly drift from the code (audit 2026-12
 * found renamed files, removed commands and wrong menu names in them).
 *
 * Checked: the README, CONTRIBUTING, the authoring guide, the test READMEs and every ADR that is
 * still in force (a superseded ADR describes the past on purpose). Not checked: CHANGELOG (a
 * history) and the research documents in docs/.
 */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

const decisions = fs
	.readdirSync(path.join(ROOT, "docs/decisions"))
	.filter((f) => f.endsWith(".md"))
	.map((f) => `docs/decisions/${f}`)
	.filter((f) => !/^status:\s*(superseded|deprecated|rejected)/m.test(read(f)));
const DOCS = [
	"README.md",
	"CONTRIBUTING.md",
	"templates/adr-authoring-guide.md",
	"src/test/corpus/README.md",
	"src/test/fixtures/patterns/README.md",
	...decisions,
].filter((f) => fs.existsSync(path.join(ROOT, f)));

function read(file: string): string {
	return fs.readFileSync(path.join(ROOT, file), "utf8");
}
/** Each `match` of `pattern` in each doc (as `prepare` leaves it), with the doc it was found in. */
function mentions(pattern: RegExp, prepare = (text: string) => text): { doc: string; match: RegExpMatchArray }[] {
	return DOCS.flatMap((doc) => [...prepare(read(doc)).matchAll(pattern)].map((match) => ({ doc, match })));
}

test("the docs checked include every ADR in force", () => {
	expect(decisions.length).toBeGreaterThanOrEqual(6);
});

test("files and folders named in the docs exist", () => {
	// A path in backticks starting at a top-level folder, e.g. `src/adr/write.ts` or `web/components/`.
	const missing = mentions(/`((?:src|web|templates|docs|assets|snippets|\.github)\/[^`\s*]*)`/g)
		.filter(({ match }) => !fs.existsSync(path.join(ROOT, match[1])))
		.map(({ doc, match }) => `${doc}: ${match[1]}`);
	expect(missing).toEqual([]);
});

test("relative links in the docs lead to files that exist", () => {
	// Links in code (`[ADR-0003](0003-some-decision.md)` in the guide) are examples, not links.
	const missing = mentions(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g, (text) => text.replace(/```[\s\S]*?```|`[^`\n]*`/g, ""))
		.filter(({ match }) => !/^[a-z]+:/i.test(match[1]))
		.filter(({ doc, match }) => !fs.existsSync(path.join(ROOT, path.dirname(doc), decodeURIComponent(match[1]))))
		.map(({ doc, match }) => `${doc}: ${match[1]}`);
	expect(missing).toEqual([]);
});

test("npm scripts named in the docs exist", () => {
	const missing = mentions(/npm run ([\w:-]+)/g)
		.filter(({ match }) => !(match[1] in pkg.scripts))
		.map(({ doc, match }) => `${doc}: npm run ${match[1]}`);
	expect(missing).toEqual([]);
});

test("settings named in the docs exist", () => {
	const settings = new Set(
		[pkg.contributes.configuration].flat().flatMap((c: { properties: Record<string, unknown> }) => Object.keys(c.properties))
	);
	const missing = mentions(/`(adrManager\.[\w.]+)`/g)
		.filter(({ match }) => !settings.has(match[1]))
		.map(({ doc, match }) => `${doc}: ${match[1]}`);
	expect(missing).toEqual([]);
});

test("the README's commands and menu items are named as VS Code shows them", () => {
	const titles = new Set(pkg.contributes.commands.map((c: { title: string }) => c.title));
	const readme = read("README.md");
	const section = (heading: string) => readme.split(`### ${heading}`)[1].split(/\n### /)[0];
	// "- `Open ADR Manager`: …" in Commands, and "the option `…`" in Menus.
	const named = [
		...[...section("Commands").matchAll(/^- `([^`]+)`:/gm)].map((m) => m[1]),
		...[...section("Menus").matchAll(/option `([^`]+)`/g)].map((m) => m[1]),
	];
	expect(named.length).toBeGreaterThan(5);
	expect(named.filter((name) => !titles.has(name))).toEqual([]);
});
