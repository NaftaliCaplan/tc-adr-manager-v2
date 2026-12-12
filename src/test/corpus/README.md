# ADR corpus tests

These suites check the extension against real ADRs. The target: every ADR opens, and
opening + saving it without changes leaves every byte as it was (LF, CRLF and BOM variants).

| Suite | Runs | ADRs |
|---|---|---|
| `public-corpus.test.ts` | `npm test`, and in CI on every push | `docs/decisions`, the user-study ADRs, `src/test/fixtures/patterns` |
| `local-corpus.test.ts` | `npm run test:local`, on your machine only | the folders listed in `local-corpus.json` |

## Known failures

`known-failures.ts` lists the public checks that fail with the current parser. They run as
`test.failing`, so CI stays green, and a check that starts passing turns red until its entry is
removed. The list should only ever shrink.

## Private ADRs

ADRs from private projects are never committed. To test against them:

1. Copy `local-corpus.example.json` to `local-corpus.json` (gitignored) and list your
   `docs/decisions` folders.
2. Run `npm run test:local`.

The local suite has no known-failures list: it stays red until the Phase 2 parser lands.
When a private ADR shows a new failure pattern, add a small made-up ADR with the same shape
to `src/test/fixtures/patterns/`, so CI covers that pattern too.
