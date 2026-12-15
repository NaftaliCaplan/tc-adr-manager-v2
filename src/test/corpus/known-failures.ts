/**
 * Corpus checks that are expected to fail. Each entry runs as `test.failing`: it stays green
 * while the check fails and goes red once it passes. When that happens, delete the entry;
 * this list should only ever shrink.
 *
 * With the edit-in-place reader and writer (Phase 2), only ADRs that are malformed on
 * purpose are left.
 */
import type { Check } from "./corpus";

const KNOWN_FAILURES = new Map<string, Check[]>([
	["Marketing/0001-use-tiktok-for-advertisement.md", ["has-title"]], // malformed on purpose (study task): no "# Title" line
]);

export function isKnownFailure(id: string, check: Check): boolean {
	return KNOWN_FAILURES.get(id)?.includes(check) ?? false;
}
