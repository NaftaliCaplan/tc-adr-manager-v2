/**
 * Corpus checks that fail with the current (v0.2.4) parser, recorded on 2026-12-12.
 * Each entry runs as `test.failing`: it stays green while the check fails and goes red
 * once it passes. When that happens, delete the entry; this list should only ever shrink.
 * Phase 2 (the edit-in-place parser) is done when this list is empty, apart from
 * ADRs that are genuinely malformed (marked below).
 */
import type { Check } from "./corpus";

const NOOP_ALL: Check[] = ["noop-save-lf", "noop-save-crlf", "noop-save-bom"];
const NOOP_EOL: Check[] = ["noop-save-crlf", "noop-save-bom"];

const KNOWN_FAILURES = new Map<string, Check[]>([
	["repo/0001-tc-annotations-stored-in-yaml-frontmatter.md", [...NOOP_ALL]],
	["repo/0001-use-repository-pattern.md", [...NOOP_ALL]],
	["repo/0002-event-bus-architecture.md", [...NOOP_ALL]],
	["repo/0003-feature-flag-system.md", [...NOOP_ALL]],
	["repo/0004-postgres-as-primary-store.md", [...NOOP_ALL]],
	["repo/0005-demo.md", [...NOOP_EOL]],
	["repo/0006-use-vue3-for-webview-ui.md", [...NOOP_ALL]],
	["repo/0007-use-regex-post-processing-to-extract-consequences,-confirmation,-and-more-information.md", [...NOOP_EOL]],
	["study-IT/0000-use-markdown-any-decision-records.md", [...NOOP_ALL]],
	["study-IT/0001-use-tiktok-api-to-assess-advertisement-performance.md", [...NOOP_EOL]],
	["study-Marketing/0000-use-markdown-any-decision-records.md", [...NOOP_ALL]],
	["study-Marketing/0001-use-tiktok-for-advertisement.md", ["has-title", "accepted", ...NOOP_ALL]], // malformed on purpose (study task): no "# Title" line
	["study-Procurement/0000-use-markdown-any-decision-records.md", [...NOOP_ALL]],
	["study-Procurement/0001-only-work-with-suppliers-with-fair-trade-label.md", ["accepted", ...NOOP_ALL]],
	["study-R&D/0000-use-markdown-any-decision-records.md", [...NOOP_ALL]],
	["study-R&D/0001-use-olive-oil-for-deep-frying-snackato-inc.-products.md", [...NOOP_EOL]],
	["patterns/bold-lead-in-outcome.md", [...NOOP_ALL]],
	["patterns/code-fence-and-comments.md", ["accepted", ...NOOP_ALL]],
	["patterns/consequence-mix.md", [...NOOP_ALL]],
	["patterns/grouped-options.md", ["accepted", ...NOOP_ALL]],
	["patterns/hard-wrapped-bullets.md", ["accepted", ...NOOP_ALL]],
	["patterns/known-tech-debt.md", ["accepted", ...NOOP_ALL]],
	["patterns/madr2-metadata-bullets.md", ["accepted", ...NOOP_ALL]],
	["patterns/nygard.md", [...NOOP_ALL]],
	["patterns/yaml-styles.md", [...NOOP_ALL]],
	// Written by v0.2.4 itself, so it re-creates them exactly, but only with LF line endings.
	["extension/0001-use-postgres-for-notes.md", [...NOOP_EOL]],
	["extension/0002-cache-search-results.md", [...NOOP_EOL]],
	["extension/0003-sync-over-websockets.md", [...NOOP_EOL]],
	["extension/0004-store-attachments-in-object-storage.md", [...NOOP_EOL]],
]);

export function isKnownFailure(id: string, check: Check): boolean {
	return KNOWN_FAILURES.get(id)?.includes(check) ?? false;
}
