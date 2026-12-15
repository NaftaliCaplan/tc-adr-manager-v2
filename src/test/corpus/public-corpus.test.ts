/**
 * @jest-environment node
 */
/**
 * Public ADR corpus: runs in CI on every push. `publicCorpus()` lists what it covers; the
 * pattern fixtures reproduce the shapes of private ADRs that are only tested locally (see README.md).
 */
import { publicCorpus, registerChecks } from "./corpus";
import { isKnownFailure } from "./known-failures";

const files = publicCorpus();

test("public corpus is not empty", () => {
	expect(files.length).toBeGreaterThanOrEqual(25);
});

for (const file of files) {
	registerChecks(file, isKnownFailure);
}
