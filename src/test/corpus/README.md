# ADR corpus tests

These suites check the extension against real ADRs. The target: every ADR opens, and
opening + saving it without changes leaves every byte as it was (LF, CRLF and BOM variants),
both through the writer directly and through the webview editor's field mapping.

| Suite | Runs | ADRs |
|---|---|---|
| `public-corpus.test.ts` | `npm test`, and in CI on every push `publicCorpus()` in `corpus.ts`: `docs/decisions`, the user-study ADRs, and under `src/test/fixtures/`: `patterns`, `extension-generated`, `samples`, `legacy-tests` |
| `local-corpus.test.ts` | `npm run test:local`, on your machine only | the folders listed in `local-corpus.json` |

## Known failures

`known-failures.ts` lists public checks that are expected to fail. Only intentionally malformed
ADRs belong there (today, one study ADR with no title). They run as `test.failing`, so CI stays
green, and a check that starts passing turns red until its entry is removed.

## Private ADRs

ADRs from private projects are never committed. To test against them:

1. Copy `local-corpus.example.json` to `local-corpus.json` (gitignored) and list your
   `docs/decisions` folders.
2. Run `npm run test:local`.

The local suite has no known-failures list: every check must pass.
When a private ADR shows a new failure pattern, add a small made-up ADR with the same shape
to `src/test/fixtures/patterns/`, so CI covers that pattern too.
