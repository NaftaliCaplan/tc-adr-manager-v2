# Fixtures from the old parser tests

These ADRs were the inputs of the tests written for the old ANTLR parser
(`parser.test.ts`, `real-repo.test.ts` and `src/test/constants.ts`, removed when the
parser was replaced). They are kept as corpus fixtures, so every suite still runs on them.

- `madr-*`: decision records from the [MADR project](https://github.com/adr/madr)'s own
  `docs/decisions`, as the original adr-manager tests used them.
- `jabref-*`: decision records from [JabRef](https://github.com/JabRef/jabref)'s
  `docs/decisions`, some with YAML frontmatter.

The text is unchanged apart from line endings and a final newline; exact duplicates were dropped.
