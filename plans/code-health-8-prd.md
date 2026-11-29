# PRD: Code health 8 (comments that say what the code does, in the web app and scripts)

Topic `code-health-8`. Backlog item B-1080 (cut from B-368 by `code-health-3`, which landed the loop rule and the guard on new plan-reference comments). Plan: [`plans/code-health-8-plan.md`](code-health-8-plan.md). Follow-on: `code-health-12` (the `packages/` half, a new item cut from B-1080 at planning).

## Decisions

| Decision                                                                                                                                                                                                                                                                                                                                          | Why                                                                                                                                                 | Source                                                    | Cost to change later              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------- |
| This topic sweeps `apps/` and `scripts/` (about 334 lines in 234 files); the `packages/` half (about 331 lines in 268 files) moves to a new item in a new follow-on topic, `code-health-12`, after this one                                                                                                                                       | the guard counts 665 lines in 502 files today, not the item's 500 in 381; six slices of about 60 lines each hold half of them                       | preference (a PRD stays small: cut into follow-on topics) | low: a backlog move               |
| A file hot for a topic that is **running** when a slice starts (`risa backlog prd list`) is skipped and listed in the guard's left-over list with that topic's name; the last slice retries the ones whose topic has stopped running; what is still left goes to `code-health-12`                                                                 | a comment-only edit in another running topic's hot file is a merge conflict for it, and the rules across PRDs keep such edits out                   | assumed                                                   | low: a list in one test           |
| The guard gains a **swept list**: under a swept path prefix, any comment line naming a slice or a PRD fails, whatever its date, except the files on the left-over list                                                                                                                                                                            | it makes each slice's sweep checkable and keeps a swept area clean when an old comment is copied or moved; the date rule alone only stops new lines | assumed                                                   | low: one test                     |
| The slices run one per wave, in order                                                                                                                                                                                                                                                                                                             | each adds its prefix to the same guard file, which is also every slice's narrow check, and no two slices in a wave share a check file               | assumed                                                   | low: wave order                   |
| The topic's hot files are the guard plus the running slice's folders, set per wave by the orchestrator (as the fix topics do), never all of `apps/`                                                                                                                                                                                               | a topic that starts mid-sweep sees what this wave edits, without holding back every app topic for the whole chore                                   | assumed (skeptic s119)                                    | low: a row edit                   |
| Slices change 20 to 54 files each (comment lines only), past the ~4-file guideline                                                                                                                                                                                                                                                                | context grows with lines rewritten, not files; a 4-file cap would make about 60 slices                                                              | assumed (skeptic s119)                                    | low: a re-cut                     |
| How a comment is rewritten: a parenthetical that only names a plan (`(tags PRD)`, `(hosting slice 5)`) is dropped; a sentence whose subject is a plan (`slice 9 takes in …`) is reworded to say what the code does; a test fixture's section header names the feature (`--- Conditions ---`), not who added it; nothing else in a comment changes | the item asks for comments that say what the code does; the smallest change that removes the reference                                              | assumed                                                   | low                               |
| Backlog and spec ids in comments (`B-290`, `S-2`) stay                                                                                                                                                                                                                                                                                            | the item names slices and PRDs only, and the guard doesn't match ids                                                                                | assumed                                                   | low: a later item                 |
| No behaviour change: only comment lines change                                                                                                                                                                                                                                                                                                    | a chore; every existing test passes unchanged                                                                                                       | assumed                                                   | high if broken: it would be a bug |

Skeptic: s119 went go; taken: the slice-size exception written into the plan with its numbers, per-wave hot files so planned topics see the sweep, stale left-over entries printed instead of failing, `care-booklet`'s hot files named in slice 3. Nothing declined.

No question was asked: the cut follows the standing preference, and nothing else is on the planner's _What to ask_ list.

## Problem

From the side of whoever reads Caretook's code: about 665 comment lines in 502 source files say where they came from ("slice 3", "(tags PRD)", "Added by conditions slice 2") instead of what the code does. Once a plan is archived the reference means nothing, and a reader has to dig through `plans/` to learn whether it still matters. `code-health-3` stopped new ones: its guard (`planRefs.test.mjs`) fails on a plan-naming comment line changed after 2026-11-29 and prints the count of the old ones. The old ones remain.

## Solution

Rewrite the old comments in the web app and the scripts, one folder group per slice, so each says what the code does or loses the reference. Each slice adds its folders to a swept list in the guard, which then fails on any plan-naming comment left in them, so the guard's count falls slice by slice and a swept folder stays clean. Files another running topic has hot are skipped and listed, not edited.

## User stories

1. As a developer reading a web screen, a device module or a script, I want its comments to say what the code does, not which slice or PRD added it, so that I understand it without opening an archived plan (B-1080).
2. As a developer, I want a swept folder to stay free of plan references, so that the sweep isn't undone by an old comment copied or moved back in (B-1080).
3. As an agent running another topic, I want this sweep to stay out of my hot files while I run, so that a comment-only change never becomes my merge conflict (B-1080).
4. As the user, I want to see how many plan references remain and where, so that I know what the follow-on topic still owes (B-1080).

## Implementation decisions

- **The guard's swept list.** The plan-reference guard keeps its date rule and its count, and gains two lists beside its cutoff: the swept path prefixes, and the left-over files (each with the running topic it was skipped for). A new pure function takes the source files with their plan-naming line numbers, the swept prefixes and the left-over files, and returns a failure naming the file and line for each plan-naming line under a swept prefix in a file not left over; and a second function lists the left-over files that no longer have any, printed but never failing, so a running topic that rewrites its own left-over file is never made to edit this guard; the last slice removes them. A new case runs it on the repository. The count line also prints the swept count.
- **What counts as a plan-naming comment** stays the guard's existing matcher (a comment line with `slice <n>`, or a topic name before `PRD`). A rewrite that the matcher still matches fails; a comment that legitimately needs the word is rephrased.
- **The sweep order** (one slice each): the guard's lists with the scripts, the test helpers and the build config; the timeline-side group routes; the record-side group routes; the rest of the routes and the app's top-level files; the components; the device modules (`lib/`), with the left-over retry.
- **No code changes:** only the comment lines the matcher sees (a line starting `//`, `/*` or `*`) change; a slice that finds a line it can't fix without a code change leaves it and lists it.

## Testing decisions

- One unit test file, the existing guard: its new pure function tested on fixture input (a swept file with a reference fails, an unswept one passes, a left-over one passes, a left-over file with none left fails), and its repository case run in every slice. Prior art: the guard's own fixture cases and `libLayout.test.ts`'s exception lists.
- No component, integration or browser tests: nothing a test can observe changes. `risa check` proves that (types, lint, every existing test).

## Out of scope

- `packages/` (`code-health-12`).
- Backlog and spec ids in comments; comments in Markdown, YAML, SQL or `plans/`.
- Any comment that doesn't name a plan, even if stale.
- Comments the matcher doesn't see (after code on a line, or JSX `{/* … */}`).

## Notes

- The counts are from 2026-11-28 on `dev` (the guard's matcher, run over the tracked sources); they drift as topics land.
- `i18n` (planned, `alone`) has `apps/web/app/components/` hot; while it runs nothing runs beside it, so it never meets this topic.
