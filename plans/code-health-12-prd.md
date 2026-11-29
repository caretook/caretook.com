# PRD: Code health 12 (comments that say what the code does, in the packages)

Topic `code-health-12`. Backlog item B-1090 (cut from B-1080 by the `code-health-8` planner: `code-health-8` swept `apps/` and `scripts/`, this is the `packages/` half and that topic's left-over files). Plan: [`plans/code-health-12-plan.md`](code-health-12-plan.md). Follow-on item: B-1117 (comments naming a topic without the word "PRD"), filed at planning, not yet in a topic.

## Decisions

| Decision                                                                                                                                                                                                                                                                                                                                          | Why                                                                                                                                                                                | Source                                                | Cost to change later              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------- |
| Comments that name a topic without the word "PRD" (`(appointments-2)`, `(tags-2)`: about 455 lines in 307 files, most in `apps/`) are not swept here; a new item, B-1117, asks to widen the guard's matcher to them and sweep them later                                                                                                          | the counted work (about 371 lines) already fills six slices; B-1090's note flagged them                                                                                            | decided by skeptic s128 (ask a497, "decided for you") | low: a backlog item               |
| This topic sweeps what the guard matches today: `packages/` (331 lines in 268 files on 2026-11-29, the item's count) and the 36 files `code-health-8` left in `LEFT` (40 lines)                                                                                                                                                                   | the item's own words and count                                                                                                                                                     | assumed                                               | low                               |
| A file hot for a topic that is **running** when a slice starts (`risa backlog prd list`) is skipped and added to `LEFT` with that topic's name; the last slice retries every `LEFT` entry whose topic has stopped running; what is still left is noted on B-1117 at landing                                                                       | a comment-only edit in a running topic's hot file is a merge conflict for it (the rules across PRDs); B-1117 sweeps the same kind of line later, so the leftovers need no new item | assumed (as `code-health-8`)                          | low: a list in one test           |
| The guard's existing `SWEPT` and `LEFT` lists are extended; no new guard logic, except the last slice collapses the prefixes to `apps/`, `packages/` and `scripts/` where nothing under one is left over                                                                                                                                          | `code-health-8` built the lists; a whole-tree prefix keeps a new folder clean too                                                                                                  | assumed                                               | low: one test                     |
| The slices run one per wave, in order                                                                                                                                                                                                                                                                                                             | each edits the guard file, which is every slice's narrow check, and no two slices in a wave share a check file                                                                     | assumed                                               | low: wave order                   |
| The topic's hot files are the guard plus the running slice's folders, set per wave by the orchestrator, never all of `packages/`                                                                                                                                                                                                                  | a topic starting mid-sweep sees what this wave edits, without holding back every package topic for the whole chore                                                                 | assumed (as `code-health-8`, skeptic s119)            | low: a row edit                   |
| Slices change about 30 to 70 files each (comment lines only, about 35 to 85 lines), past the ~4-file guideline                                                                                                                                                                                                                                    | context grows with lines rewritten, not files; `code-health-8` ran the same size (up to 75 lines in 54 files) green                                                                | assumed                                               | low: a re-cut                     |
| How a comment is rewritten: a parenthetical that only names a plan (`(connectors PRD)`, `(admin slice 3)`) is dropped; a sentence whose subject is a plan is reworded to say what the code does; a test or seed section header names the feature, not who added it; nothing else in a comment changes; backlog and spec ids (`B-104`, `S-2`) stay | the item asks for comments that say what the code does; the smallest change that removes the reference; the same rule `code-health-8` used                                         | assumed                                               | low                               |
| No behaviour change: only comment lines in TypeScript and JavaScript sources change; SQL migrations (`-- … PRD`) are not touched                                                                                                                                                                                                                  | a chore; a shipped migration's text is history, and the guard doesn't read SQL                                                                                                     | assumed                                               | high if broken: it would be a bug |

Skeptic: s129 went go. Taken: the slice-size row's range (30 to 70 files), and slice 4's manual `pnpm generate` step dropped (comments can't reach a generated migration). Declined: re-cutting slices 4 and 5 (83 and 86 lines, a little over `code-health-8`'s largest), since only comments change; the 36 `LEFT` entries still name `fixes-ui`, which slice 6's retry renames to whichever topic now holds them (at planning `fixes-tooling`).

One question came up (the bare topic names); its skeptic decided it, so nothing was asked.

## Problem

From the side of whoever reads Caretook's server code: about 331 comment lines in 268 files under `packages/` say where they came from ("slice 3", "(connectors PRD)", "Added by admin slice 2") instead of what the code does, and 36 web-app files were skipped by `code-health-8` because another topic held them. Once a plan is archived the reference means nothing, and a reader has to dig through `plans/` to learn whether it still matters. The guard (`planRefs.test.mjs`) stops new ones and keeps `code-health-8`'s swept folders clean; the old ones in `packages/` remain.

## Solution

Rewrite the old comments in the packages, one folder group per slice, so each says what the code does or loses the reference. Each slice adds its folders to the guard's swept list, which then fails on any plan-naming comment left in them. The last slice retries the skipped files and, where nothing is left over, sweeps whole trees, so `apps/`, `packages/` and `scripts/` each stay clean. Files another running topic has hot are skipped and listed, not edited.

## User stories

1. As a developer reading a service, a model, a schema file or an API procedure, I want its comments to say what the code does, not which slice or PRD added it, so that I understand it without opening an archived plan (B-1090).
2. As a developer, I want a swept package to stay free of plan references, so that the sweep isn't undone by an old comment copied or moved back in (B-1090).
3. As a developer reading the web-app files `code-health-8` skipped, I want them swept too once their topic has stopped, so that the web app is clean throughout (B-1090).
4. As an agent running another topic, I want this sweep to stay out of my hot files while I run, so that a comment-only change never becomes my merge conflict (B-1090).
5. As the user, I want to see how many plan references remain and where, so that I know what the follow-on item still owes (B-1090).

## Implementation decisions

- **The guard** keeps its matcher, date rule, `SWEPT`/`LEFT` lists, `sweptFailures`, `staleLeft` and count line unchanged. Each slice appends its path prefixes to `SWEPT` and its skipped files to `LEFT` (`{ topic }`, or `{ why: "code" }` for a line that can't change without a code change).
- **What counts as a plan-naming comment** stays the guard's matcher (a comment line, starting `//`, `/*` or `*`, with `slice <n>` or a topic name before `PRD`). A rewrite the matcher still matches fails; a comment that legitimately needs the word is rephrased.
- **The sweep order** (one slice each): the API package; the auth and notifications packages with the data package's scripts; the data package's smaller folders (constants, domain, errors, Google, models, permissions, utils); the data package's database folder (schema, seeds, roles); the data package's services; the left-over retry and the whole-tree prefixes.
- **The whole-tree collapse:** in the last slice, a top-level tree (`apps/`, `packages/`, `scripts/`) whose files have no `LEFT` entry has its prefixes in `SWEPT` replaced by the tree's own prefix; a tree with `LEFT` entries keeps its finer prefixes.
- **No code changes:** only the comment lines the matcher sees change.

## Testing decisions

- One unit test file, the existing guard, whose repository case ("has no comment naming a slice or a PRD in a swept folder") runs in every slice with the new prefixes. Its fixture cases already cover `sweptFailures` and `staleLeft`; no new cases. Prior art: `code-health-8`'s six slices.
- No component, integration or browser tests: nothing a test can observe changes. `risa check` proves that (types, lint, every existing test).

## Out of scope

- Comments naming a topic without the word "PRD" (B-1117), and "the PRD's …" phrases the matcher skips on purpose (e.g. `localCopyRules.ts`).
- SQL migrations, Markdown, YAML and `plans/`.
- Backlog and spec ids in comments; any comment that doesn't name a plan, even if stale.
- Comments the matcher doesn't see (after code on a line, or JSX `{/* … */}`).

## Notes

- The counts are from 2026-11-29 on `dev` (the guard's matcher over the tracked sources); they drift as topics land.
- Running at planning: `fixes-tooling` (web-app routes and components: most of `LEFT`), `med-intervals` (`packages/data/src/db/schema/medications/`, `medicationService.ts`, `assistantActionService.ts`, `packages/api/src/connectors/tools/`, `apps/web/app/lib/medications/`), `free-limits-2` (`packages/auth/src/tickets.ts`, `limits.ts`, `packages/data/src/db/schema/auth/`, `packages/api/src/callLimits.ts`, `care-groups/groups.ts`). Each slice checks again when it starts.
- `i18n` (planned, `alone`) has `packages/data/` and `packages/notifications/` hot; while it runs nothing runs beside it, so it never meets this topic.
