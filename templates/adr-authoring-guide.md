# ADR authoring guide

Read this before writing or editing an ADR in this folder, whether you are a person or an
AI assistant. ADRs here use [MADR 4.0](https://adr.github.io/madr/) with Technical Credit
(`tc-*`) frontmatter, and are read and edited by the TC-ADR Manager VS Code extension.
Following these rules lets the extension show every field and edit it without touching
anything else. Breaking one never loses text, but that part of the ADR can then only be
edited by hand.

## File

- Name: `NNNN-title-in-lowercase-with-dashes.md`, numbered one after the highest existing ADR.
- Start with YAML frontmatter between `---` lines, then a single `# Title` line.

## Frontmatter

```yaml
---
status: proposed            # proposed | accepted | rejected | deprecated | superseded by ADR-NNNN
date: 2026-12-13            # YYYY-MM-DD, when the decision was last updated
decision-makers: [Name]     # people lists: one name, or a list
consulted: []
informed: []
tc-benefit: …               # one sentence: what this decision makes cheaper or safer later
tc-category: abstraction    # one category (see below)
tc-conditions: …            # when the benefit holds, and what would break it
tc-signals:                 # how you'd notice the benefit happening
  - reduced-change-scope
tc-signals-note: …          # optional: what to check, and when
tc-confidence: 3            # 1 (guess) to 5 (proven)
tc-status: anticipated      # anticipated | realised | partial | not-yet-assessable | failed
tc-related:                 # optional: other ADRs this credit depends on
  - ADR-0001
---
```

- Built-in categories: `abstraction`, `modularity`, `api-stability`, `automation`,
  `compliance-readiness`, `knowledge-preservation`, `configurability`, `observability`, `reusability`.
- Built-in signals: `reduced-change-scope`, `interface-stability`, `faster-feature-delivery`,
  `no-structural-refactor`, `defect-reduction`, `compliance-absorbed`, `onboarding-speed`, `reuse-observed`.
- Other values are allowed, and the editor marks them (as information), so prefer a built-in one when it fits.
- With Technical Credit, `tc-benefit`, `tc-category`, `tc-conditions` and `tc-confidence` are required; the editor
  marks one that is missing or empty. Leave out all `tc-*` keys for a decision without Technical Credit.
- Don't use YAML anchors (`&name`), aliases (`*name`) or tags (`!!str`): the extension then
  treats the frontmatter as read-only.

## Sections, in this order

Use these headings as written (case doesn't matter). Leave out optional sections you don't need.

```markdown
## Context and Problem Statement
## Decision Drivers              (optional)
## Considered Options
## Decision Outcome
### Consequences                 (optional)
### Confirmation                 (optional)
## Pros and Cons of the Options  (optional)
## More Information              (optional)
## Known Tech Debt               (optional; "Known tech debt / open items …" also works)
## Links                         (optional)
```

Other sections, such as `## Follow-up: … (date)` or `## Amendment …`, are fine. The extension
keeps them exactly as written and never edits them.

## Considered Options

- One bulleted list, one option per bullet.
- Each bullet starts with the option's **name**. A description may follow after ` — `:
  `* Silent tagging — the camera captures, AI tags, and the item is saved without review`.
- If the decision really has several parts, it's fine to group options under bold labels or
  write them as prose. The extension then edits this section as plain text.

**Why:** the name is how the option is referred to everywhere else.

## Decision Outcome

- Start with: `Chosen option: "<option name>", because <reason>.`
- `<option name>` must be the option's name exactly as it appears in Considered Options
  (the part before ` — `).
- `" — reason"` and `". Reason"` after the quote also work, and the line may wrap.
- If the name itself contains `"`, quote it with `“…”` instead.
- A decision made of several sub-decisions may instead use `**Part** — what was decided`
  paragraphs with no `Chosen option:` line. The extension then edits the outcome as text.

## Consequences and Pros and Cons

- One bullet per point, starting with `Good, because`, `Neutral, because` or `Bad, because`.
- A qualifier may follow a slash: `Bad/deferred, because …`, `Bad/unproven, because …`.
  It still counts as Bad, and the extension keeps the qualifier.
- Bullets without a prefix are kept, but they aren't counted as good or bad.

## Pros and Cons of the Options

- One `### <option name>` per option. **The heading must repeat the option's name exactly**:
  the same words as the Considered Options bullet, or the part before ` — ` / `:`.
  - `* Keep two accent colors but flatten/sharpen both independently` needs
    `### Keep two accent colors but flatten/sharpen both independently`. A shortened
    `### Keep two accent colors, sharpen both` is not matched.
  - `* A separate TC registry file per workspace` needs `### A separate TC registry file per workspace`,
    including the `A`.
- Under it: an optional description paragraph, then the Good / Neutral / Bad bullets.

**Why:** a heading that doesn't match isn't linked to its option, so its pros and cons
don't appear in the editor.

## Known Tech Debt

- One bullet per item: what's left undone, and why it matters.
- When an item is fixed, keep it and add `— resolved in ADR-NNNN` at the end (or just
  `— resolved`).

## Links

- Prefer a `## Links` section with one bullet per link, for example
  `* Refines [ADR-0003](0003-some-decision.md)`.

## Formatting

- Long bullets and paragraphs may be hard-wrapped. Indent a bullet's continuation lines by
  2 spaces.
- `##` lines inside code blocks or `<!-- comments -->` are fine; they aren't treated as headings.

## What the extension changes when it saves

- Only the fields you changed. Everything else keeps its exact text, wrapping and order.
- Renaming an option also renames its `###` heading and the `Chosen option:` line.
  Removing an option removes its `###` section too.
- A field you empty is removed with its heading, unless the section holds other text.
- A missing section is added in the order listed above.
- If the file changed since the editor opened it, the extension skips any field you both changed
  and reports it, instead of overwriting.
- An older-format ADR is saved in its own format: MADR 2 `* Status:` bullets and Positive/Negative
  Consequences sections stay as they are, and MADR 3's `deciders` key keeps its name. Nygard
  ADRs are read-only. "Upgrade to MADR 4.0" converts a file only when you run it.
