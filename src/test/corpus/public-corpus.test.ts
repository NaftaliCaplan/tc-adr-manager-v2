/**
 * Public ADR corpus: runs in CI on every push.
 * Covers this repo's own ADRs, the user-study ADRs and the made-up pattern fixtures,
 * which reproduce the shapes of private ADRs that are only tested locally (see README.md).
 */
import * as path from "path";
import { loadDir, registerChecks } from "./corpus";
import { isKnownFailure } from "./known-failures";

const ROOT = path.join(__dirname, "..", "..", "..");
const STUDY = path.join(ROOT, "docs", "evaluation", "material-during-study", "tasks", "Snackato Inc");

const files = [
	...loadDir(path.join(ROOT, "docs", "decisions"), "repo"),
	...["IT", "Marketing", "Procurement", "R&D"].flatMap((dept) =>
		loadDir(path.join(STUDY, dept, "docs", "decisions"), `study-${dept}`)
	),
	...loadDir(path.join(__dirname, "..", "fixtures", "patterns"), "patterns"),
	...loadDir(path.join(__dirname, "..", "fixtures", "extension-generated"), "extension"),
];

test("public corpus is not empty", () => {
	expect(files.length).toBeGreaterThanOrEqual(25);
});

for (const file of files) {
	registerChecks(file, isKnownFailure);
}
