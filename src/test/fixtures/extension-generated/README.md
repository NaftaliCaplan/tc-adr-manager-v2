# Extension-generated fixtures

ADRs exactly as the v0.2.4 extension's Add ADR editor writes them. Most Marketplace users
created their ADRs this way, so the new reader and writer must handle every file here.

| File | Editor | What it covers |
|---|---|---|
| `0001-use-postgres-for-notes.md` | basic | the minimum: title, context, options, chosen option |
| `0002-cache-search-results.md` | basic | plus a TC annotation (frontmatter with only `tc-*` keys) |
| `0003-sync-over-websockets.md` | professional | only a status in the frontmatter |
| `0004-store-attachments-in-object-storage.md` | professional | every field: drivers, described options with Good/Neutral/Bad, an explanation written as a list, consequences, confirmation, more information, links, full TC block |

Quirks of the v0.2.4 writer that these files record:
- Titles are re-cased (`Cache search results` became `# Cache Search Results`).
- Links get no `## Links` heading; they are appended as bullets after More Information.
- Lists in the frontmatter are flow style (`[a, b]`).
- An explanation written as a list goes after `Chosen option: "X", because` on its own lines.

They were generated with the old parser's `adr2md` by `generate.fixtures.ts`, which was removed
together with that parser; it is in the history at commit `d7503a4` if they ever need regenerating.
