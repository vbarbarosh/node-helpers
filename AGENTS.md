# Project Agent Instructions

## Commit Messages

- Prefer commit subjects in the form `<component>: <description>`.
- Use the concrete component name directly, for example:
  `urlmod: cover path preservation and query normalization`.
- Do not add Conventional Commit type prefixes such as `test(urlmod):`,
  `fix(urlmod):`, or `ci:` unless the user explicitly requests that style.

## JavaScript Requires

- Keep each contiguous top-level block of CommonJS `require` declarations
  sorted by the complete declaration line, matching the bytewise order produced
  by `LC_ALL=C sort`.
- Do not separate built-in, third-party, and local imports into different
  groups.

## Progress Lines

- The form of a progress line is settled:
  `25.25% | 5.0MB of 15.0MB at 10.0MB/s ETA 00:00:05 duration=00:00:01`.
  `src/format_progress_bytes.md` has it part by part.
- Do not change the form, nor which form a download or a stream shows, unless
  the user asks for it.

## Old Code

- The rulebook below is for new code. Do not rewrite code that works only to
  follow a rule: its `forEach` stays, while a new loop is a `for...of`.

<!-- rules: begin https://github.com/vbarbarosh/rules fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b 2026-12-22 -->

## Rulebook

The code follows [vbarbarosh/rules](https://github.com/vbarbarosh/rules).
Read the rules that touch your change before you make it:
[the rule index](https://github.com/vbarbarosh/rules/blob/fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b/docs/rules.md).
Where a rule differs from a section above, the section above holds: in a
commit subject a component keeps its own spelling, though GIT-02 asks for
lower case.

How the work is done, read before the first edit:

- [Consequences first](https://github.com/vbarbarosh/rules/blob/fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b/agents/consequences_first.md):
  picture what the change leads to
- [One example, all cases](https://github.com/vbarbarosh/rules/blob/fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b/agents/one_example_all_cases.md):
  find every case like the one that was named
- [Every state before done](https://github.com/vbarbarosh/rules/blob/fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b/agents/every_state_before_done.md):
  try a screen long, empty and absurd
- [Every point of view](https://github.com/vbarbarosh/rules/blob/fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b/agents/every_point_of_view.md):
  tell the story of the user, the code and the attacker
- [Data as a picture](https://github.com/vbarbarosh/rules/blob/fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b/agents/data_as_a_picture.md):
  show the data of a reply as a picture
- [Fixing](https://github.com/vbarbarosh/rules/blob/fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b/agents/fixing.md):
  make a failure happen on demand before fixing its cause
- [Review before commit](https://github.com/vbarbarosh/rules/blob/fc5901b2bd8e6667fab04a8fa2e3b7fd7bd2ad6b/agents/review_before_commit.md):
  read the diff against the rules of its files

Rules that apply:

- the code: CORE, NAME, VAR, FN, FMT, FLOW, FILE, LINT-01 to LINT-09
- the project: GIT, REL, PROJ-01 to PROJ-03, PROJ-10, PROJ-12 to PROJ-15,
  PROJ-20 to PROJ-31, DOC-06 to DOC-10, DOC-15, DOC-16
- the docs page: CSS, UI, UIM-11, VUE-03 to VUE-06, VUE-15 to VUE-23, VUE-25

Rules that do not apply:

- FN-14, the rest of UIM and of VUE: the page has no modals, inputs, icons or
  Sass
- VAR-20, VAR-21, FILE-27, SQL: no PHP and no queries
- LOG: the package writes no log of its own
- PROJ-04: `dist/` is committed, and checked against `src/`
- PROJ-05 to PROJ-09, PROJ-11, PROJ-16 to PROJ-19: a library has no runtime
  state and no configuration, and the paths in `src/` are its public API
- DOC-01 to DOC-05, DOC-11 to DOC-14: they are about the rulebook's own
  documents

Run both linters over a change. The second takes the newest rulebook from
GitHub; a change adds nothing to what it reports.

```sh
npm run lint
npm run lint:rules
```

<!-- rules: end -->
