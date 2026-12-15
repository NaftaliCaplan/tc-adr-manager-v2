/**
 * @jest-environment node
 */
/**
 * Private ADR corpus: runs only on a machine that has `local-corpus.json` (gitignored),
 * via `npm run test:local`. Nothing from these folders is committed or sent anywhere.
 * There is no known-failures list here: every private ADR must pass every check.
 */
import * as fs from "fs";
import * as path from "path";
import { loadDir, registerChecks } from "./corpus";

const CONFIG = path.join(__dirname, "local-corpus.json");

if (!fs.existsSync(CONFIG)) {
	test.skip("local corpus: copy local-corpus.example.json to local-corpus.json to enable", () => undefined);
} else {
	const { dirs } = JSON.parse(fs.readFileSync(CONFIG, "utf8")) as { dirs: Record<string, string> };
	for (const [label, dir] of Object.entries(dirs)) {
		for (const file of loadDir(dir, label)) {
			registerChecks(file, () => false);
		}
	}
}
