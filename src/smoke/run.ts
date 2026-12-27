/**
 * Smoke test: launches real VS Code with the built extension on a throwaway copy of the
 * public ADR corpus, lets `suite.ts` open every ADR, then checks that no file on disk was
 * changed, created or deleted. Opening an ADR must never write to it. The save checks
 * (`save.ts`) write only into their own folder, `SAVE_DIR`, which is left out of that check.
 *
 * Usage (after `npm run package`): npm run test:smoke [-- <vscode version>...]
 * Defaults to the oldest supported version (package.json `engines`) and current stable.
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { downloadAndUnzipVSCode, runTests } from "@vscode/test-electron";
import { SAVE_DIR } from "./paths";

const ROOT = path.resolve(__dirname, "..");
const DEFAULT_VERSIONS = ["1.67.0", "stable"];
const DOWNLOAD_ATTEMPTS = 3;

/** Public ADRs copied into the workspace; study ADRs share numbers, so they get a department prefix. */
function corpusSources(): { from: string; name: string }[] {
	const mdIn = (dir: string, prefix = "") =>
		fs
			.readdirSync(dir)
			.filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
			.map((f) => ({ from: path.join(dir, f), name: prefix + f }));
	const study = path.join(ROOT, "docs", "evaluation", "material-during-study", "tasks", "Snackato Inc");
	return [
		...mdIn(path.join(ROOT, "docs", "decisions")),
		...["IT", "Marketing", "Procurement", "R&D"].flatMap((dept) =>
			mdIn(path.join(study, dept, "docs", "decisions"), `study-${dept.replace("&", "and")}-`)
		),
		...mdIn(path.join(ROOT, "src", "test", "fixtures", "patterns")),
		...mdIn(path.join(ROOT, "src", "test", "fixtures", "extension-generated"), "extension-"),
		...mdIn(path.join(ROOT, "src", "test", "fixtures", "samples")),
		...mdIn(path.join(ROOT, "src", "test", "fixtures", "legacy-tests")),
	];
}

/** Maps every file under `dir` (relative path) to its SHA-256. */
function fingerprint(dir: string, rel = ""): Map<string, string> {
	const result = new Map<string, string>();
	for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
		const child = path.join(rel, entry.name);
		if (entry.isDirectory()) {
			fingerprint(dir, child).forEach((hash, file) => result.set(file, hash));
		} else {
			result.set(child, crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, child))).digest("hex"));
		}
	}
	return result;
}

function compare(before: Map<string, string>, after: Map<string, string>): string[] {
	const problems: string[] = [];
	before.forEach((hash, file) => {
		if (!after.has(file)) {
			problems.push(`deleted: ${file}`);
		} else if (after.get(file) !== hash) {
			problems.push(`changed: ${file}`);
		}
	});
	after.forEach((_, file) => {
		if (!before.has(file)) {
			problems.push(`created: ${file}`);
		}
	});
	return problems;
}

/**
 * Downloads VS Code (or finds it in `.vscode-test`), retrying a failed download: CI runners
 * occasionally can't reach the update server. Only the download is retried; a failing test
 * run is never retried, so it can't hide a real failure.
 */
async function downloadVsCode(version: string): Promise<string> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await downloadAndUnzipVSCode(version);
		} catch (err) {
			if (attempt >= DOWNLOAD_ATTEMPTS) {
				throw err;
			}
			console.warn(`[smoke] downloading VS Code ${version} failed (attempt ${attempt}), retrying:\n${describe(err)}`);
			await new Promise((resolve) => setTimeout(resolve, 5000 * attempt));
		}
	}
}

/**
 * Everything an error says: its stack, the errors inside an AggregateError (Node reports a
 * failed connection to a host with several addresses that way, with an empty message), and
 * its `cause` chain.
 */
function describe(err: unknown, indent = ""): string {
	if (!(err instanceof Error)) {
		return indent + String(err);
	}
	const own = indent + (err.stack ?? `${err.name}: ${err.message}`).split("\n").join("\n" + indent);
	const details = [own];
	const code = (err as NodeJS.ErrnoException).code;
	if (code) {
		details.push(`${indent}  code: ${code}`);
	}
	const inner = (err as { errors?: unknown }).errors; // AggregateError
	if (Array.isArray(inner)) {
		inner.forEach((e, i) => details.push(`${indent}  [${i + 1}/${inner.length}]`, describe(e, indent + "    ")));
	}
	const cause = (err as Error & { cause?: unknown }).cause;
	if (cause !== undefined) {
		details.push(`${indent}  caused by:`, describe(cause, indent + "    "));
	}
	return details.join("\n");
}

async function smoke(version: string): Promise<void> {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "adr-smoke-"));
	const workspace = path.join(tmp, "workspace");
	const decisions = path.join(workspace, "docs", "decisions");
	fs.mkdirSync(decisions, { recursive: true });
	for (const { from, name } of corpusSources()) {
		fs.copyFileSync(from, path.join(decisions, name));
	}
	const before = fingerprint(workspace);
	console.log(`\n[smoke] VS Code ${version}: ${before.size} ADRs in ${workspace}`);

	try {
		await runTests({
			vscodeExecutablePath: await downloadVsCode(version),
			extensionDevelopmentPath: ROOT,
			extensionTestsPath: path.join(__dirname, "suite"),
			launchArgs: [
				workspace,
				"--disable-extensions",
				"--disable-workspace-trust",
				`--user-data-dir=${path.join(tmp, "user-data")}`,
			],
		});
		const after = fingerprint(workspace);
		[...after.keys()].filter((file) => file.split(path.sep)[0] === SAVE_DIR).forEach((file) => after.delete(file));
		const problems = compare(before, after);
		if (problems.length > 0) {
			throw new Error(`VS Code ${version}: opening ADRs modified the workspace:\n  ${problems.join("\n  ")}`);
		}
		console.log(`[smoke] VS Code ${version}: passed, all ${before.size} files unchanged`);
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
}

async function main(): Promise<void> {
	if (!fs.existsSync(path.join(ROOT, "dist", "extension.js"))) {
		throw new Error("dist/extension.js not found: run `npm run package` first");
	}
	const versions = process.argv.slice(2);
	for (const version of versions.length > 0 ? versions : DEFAULT_VERSIONS) {
		await smoke(version);
	}
}

main().catch((err) => {
	console.error(`[smoke] FAILED:\n${describe(err)}`);
	process.exit(1);
});
