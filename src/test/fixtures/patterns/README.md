# Pattern fixtures

Small, made-up ADRs. Each one reproduces a pattern found in real-world ADRs that
the extension must open and save without changing a byte. Each one stands in for
private ADRs that are tested locally only (see `src/test/corpus/README.md`).

| File | Pattern |
|---|---|
| `hard-wrapped-bullets.md` | Bullets and the `Chosen option:` line wrapped onto 2-space-indented continuation lines |
| `bold-lead-in-outcome.md` | Decision Outcome as multi-paragraph `**Bold** —` prose, no `Chosen option:` line, compound options |
| `known-tech-debt.md` | `## Known tech debt / open items` section plus dated `## Follow-up:` sections |
| `consequence-mix.md` | Good / Neutral / Bad / unprefixed consequences, `Confirmation`, More Information before Pros and Cons |
| `yaml-styles.md` | Flow and block lists, apostrophes and quotes in values, unknown keys, scalar `tc-signals`, extra taxonomy values |
| `code-fence-and-comments.md` | `##` lines inside a code fence and an HTML comment, a `###` subsection under an unknown section |
| `madr2-metadata-bullets.md` | MADR 2.x `* Status:` metadata bullets, Positive/Negative consequences, `## Links` |
| `madr2-technical-story.md` | MADR 2.x `Technical Story:` line, a wrapped `* Deciders:` bullet, Negative Consequences before Positive |
| `madr3-deciders.md` | MADR 3.0 frontmatter with `deciders:` (MADR 4 renamed it `decision-makers:`) |
| `nygard.md` | Michael Nygard format (`## Status`, `## Context`, `## Decision`, `## Consequences`) |
| `nygard-superseded.md` | Nygard with a numbered title, no `Date:` line, a "Superseded by" status and bulleted consequences |
| `grouped-options.md` | Considered Options grouped under bold labels with nested bullets |
