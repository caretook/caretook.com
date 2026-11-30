# Plan: Fixes (nit)

Small nits: small tidies that users won't notice. There is no PRD: this plan is the whole spec, and its orchestrator appends one slice per waiting item. Rules: [`plans/fixes-rules.md`](fixes-rules.md). Topic `fixes-nit`.

## Status

**History:** earlier hand-offs and landed waves' rows are in [`plans/fixes-nit-history.md`](fixes-nit-history.md) (`pnpm prd status-trim`).

**From the user:** 2026-11-21: "Run everything through", "Every ready slice", "run in auto mode".

Landing mode: **run everything through** (the user, 2026-11-21: "Run everything through", "Every ready slice", "run in auto mode"; the dispatcher's run-through start again 2026-11-26). Land each green wave, clean up, ask only real questions (through `pnpm prd ask`). B-379: **track only** (the user: file backlog items for each contract step, no migration now).

Wave 1 (slices 1–3) landed in dev (72298bc8). Wave 2 (slices 4–7) landed as a1d501f7 (PR #239). Wave 3 (slice 8, B-931) landed 2026-11-26 as 30315b3 through PR #240: CI `components` green on 87f36114 (run 45916082224), browser `--changed` 2/2, Codex out of credits (`--no-review`); report a292 filed; ui-kit _Tokens_ unchanged (the /80 → `text-muted`, /40 → `text-faint` picks live in the code). Slice worktree removed.

| Slice | Item   | State                                | Merge |
| ----- | ------ | ------------------------------------ | ----- |
| 20    | B-1158 | held on fixes-bug slice 147 (B-1227) |       |

**Wave 11 (2026-11-30):** slice 20 written, not started: fixes-bug's slice 147 is editing `routes/account/verify-email/`. Asked its orchestrator to message when B-1227 lands; background wait on `pnpm log dev` runs. Then: `risa sync --force`, recheck its hot row, set the hot files, claim B-1158, start (opus).

**2026-11-30 (fixes-nit, wave 10):** landed as 19e8fac57 through PR #499 (slices 18–19, B-1224, B-1226; merges e2a07cba0, 2b898a529). CI `components` green on aae0a3e7 (run 46360975698) and on the synced ee289dc5 (run 46361799186); one later dev commit unsynced (typecheck only). Codex out of credits (`--no-review`); browser `--changed` 5/5 before the last sync, not rerun after it. auth.md folded (it is near its 10240 B budget). to-test 2026-11-30-0055-fixes-nit.md; report a636 filed. Slice worktrees removed. **Open gap (told the user in the report and PR):** B-1224's test was never run with its guard removed: the permission classifier denied the agent's command, and it wasn't retried by another route; leave it to the user. Waiting: B-1158 (Share useSubmitOnce): its hold was fixes-bug's B-1222, which has landed (87d572d13), but fixes-bug's row still listed `routes/account/verify-email/` hot at this hand-over. Next: ingest, list, check that row, then write wave 11. Lessons: `risa serve --restart` needs the name here (`risa serve fixes-nit --restart`); `risa browser --changed` before a sync that brings a migration leaves the checks behind the tip, so sync first.

**2026-11-29 (fixes-nit, wave 9):** landed as aa5163ed0 through PR #454 (slices 16–17, B-1155, B-1163; merges 5a8df5186, a417a7920). CI `components` green on a3f67fba (run 46320078592); Codex out of credits (`--no-review`); browser `--changed`: none needed. Docs folded by slice 17 (components.md); connectors.md already says the rule. to-test 2026-11-29-1758-fixes-nit.md; report filed. Slice worktrees removed. Slice 17's agent wrote and deleted a stray `.git/null` in the main checkout (told the user in the report). Waiting: B-1158 (Share useSubmitOnce) until account-security-4 lands. Next: the next session checks that hold (ingest, list) and writes wave 10 if anything is free.

**2026-11-29 (fixes-nit, wave 8):** landed as 952a21b through PR #430 (slice 15, B-1096; merge 8ce49c7f6), after a forced sync (a stale B-1103 brake notice; dev brought only plans). CI `full` green on f2b8bffc (run 46286820348); Codex out of credits (`--no-review`); browser `--changed`: none needed. Docs folded by the slice (booklet.md, components.md `print/`). to-test 2026-11-29-1205-fixes-nit.md; report filed. Slice worktree removed. No triaged fixes-nit item waits. Next: the next session runs a boundary check (ingest, list) and writes wave 9 if anything is triaged. Lesson: a 3-sheet move ran to 33 files (hook warning); fine for renames.

**2026-11-29 (fixes-nit, boundary check 2):** ingest found nothing new; B-1096 still the only triaged fixes-nit item and still held: med-intervals is now `running` (hot `apps/web/app/routes/app/groups/medications/`). No wave 8 written; rotated idle. Next session: recheck that hold.

**2026-11-29 (fixes-nit, boundary check):** ingest found nothing new; the only triaged fixes-nit item is B-1096 (move the print sheets into a shared print folder), still held: med-intervals is `planned`, not landed, and its hot files cover `apps/web/app/routes/app/groups/medications/`. No wave 8 written; rotated idle. Next session: recheck that hold.

**2026-11-28 (fixes-nit, wave 7):** landed as 115a8b8e2 through PR #383 (slices 13–14, B-995, B-1098; merges b8fce03ff, 208f95311). CI `components` `file` on 12c20dd (run 46222009537): every failure dev's (project-data.test.mjs, B-1101) or flaky (groupMenuPeriod, filed B-1102); Codex clean; browser `--changed`: none needed (an import move and a read helper). to-test 2026-11-28-2256-fixes-nit.md; no doc fold (no doc names the moved paths). Slice worktrees removed. Waiting: B-1096 until med-intervals lands. Next: rotate; the next session checks that hold and writes wave 8.

**2026-11-28 (fixes-nit, wave 6):** landed as b97cc35 through PR #382 (slices 11–12, B-1001, B-1064; merges 4a8543d6b, 32a4961c4). CI `components` `file` on 8c04268 (run 46220241167), its one failure dev's (project-data.test.mjs, B-1101); Codex clean; browser `--changed`: none needed. B-1067 closed as already fixed (12652460e, B-1060). to-test 2026-11-28-2232-fixes-nit.md; notifications doc folded (`groupRoleInProse`). Slice worktrees removed. Waiting: B-995 and B-1098 on code-health-8 (hot `apps/web/app/lib/`); B-1096 until med-intervals lands. Next: rotate; the next session checks those holds and writes wave 7. Format the plan with Prettier before each CI run.

Earlier: wave 5 (slice 10, B-950) landed 2026-11-27 as b0025a31f through PR #300 (see history). Lessons: a sonnet docs trim drops rules as "wording"; diff it line by line. A move slice past 12 files trips the hook's warning: fine for import-only churn.

## Wave 1 (written 2026-11-21 by the orchestrator, from the triaged fixes-nit items)

## Slice 1: The docs say what the repo has (B-326)

Stack: no · Reads: plans/fixes-rules.md, docs/layout.md · Tests: none (Markdown and comments)

**Problem.** A code review (2026-11-21, not re-verified) found docs drift: `docs/layout.md` omits folders (`scripts/build`, `scripts/deploy`, `ops/`, `routes/connectors`, `packages/api/src/connectors`, `lib/calendars`, `lib/connectors`, and the planner, medication, profile and search route folders) and calls the Playwright specs "headless Chrome checks"; five area docs in `docs/domain/` name old `*.mjs` check files; AGENTS.md marks Playwright and print CSS as 🟡 proposed; `sync-config.yaml` cites a `pnpm powersync:restart` that doesn't exist; `.env.example` lacks `BETTER_AUTH_SECRETS`; AGENTS.md's _Data_ line omits the `/series` client-safe export.

**Build.** This slice is the exception to "loops never edit AGENTS.md or `docs/`": the fix is the docs.

- Verify each claim against the repo first; fix only what is really wrong, and say in the hand-off which claims were stale.
- `docs/layout.md`: add the missing folders where they belong (one short line each), and name the Playwright specs for what they are. Stay inside the 10 KB budget (`pnpm docs:budget`): trim wording if needed.
- The area docs: replace the old check file names with the current ones (find what each check is now; don't guess).
- AGENTS.md: correct the ✅/🟡 marks for Playwright and print CSS only if they are built, and add `/series` to the client-safe exports if it is one. AGENTS.md must not grow past its 8 KB budget: trim at least what you add.
- `sync-config.yaml`: point the comment at the real command (or drop the reference). `.env.example`: add `BETTER_AUTH_SECRETS` with a placeholder and a one-line comment matching how the code reads it.

**Acceptance criteria.**

- [ ] Each claim in B-326 is fixed or noted as stale in the hand-off.
- [ ] `pnpm docs:budget` shows no doc over budget that grew; `pnpm exec prettier --check` on the changed files passes.
- [ ] `pnpm prd check --quick "slice hand-off"` passes (`sync-config.yaml` makes it full: let it).

**Blocks:** none. **Blocked by:** none.

## Slice 2: Track the later contract migrations (B-379)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/data-layer.md, docs/agents/backlog.md · Tests: none (backlog only)

**Problem.** Migrations stay additive (expand, then contract later), but nobody tracks the contract steps: the old columns the simple-mode and planner-2 PRDs leave behind, and medications-2's default-passes backfill.

**Build.** **Track only; no migration** (the user's choice).

- Find each contract step: read those PRDs' plans and migrations (`plans/`, `packages/data/src/db/migrations/`, `pnpm log --grep`) for the columns still in the schema but no longer read or written, and for the backfill. List them with evidence (file and line, or the migration).
- File one backlog item per contract step with `pnpm backlog add chore "<plain title>" --prd <topic> --status triaged --note "<the columns, where they're still referenced, what must ship first>"`. Pick the topic the backlog doc gives for later migrations (ask the orchestrator if none fits); never a `fixes-*` topic for a migration.
- Add a `note` on B-379 listing the new ids. Change no code.

**Acceptance criteria.**

- [ ] One triaged item per contract step, each naming its columns or backfill and its precondition.
- [ ] B-379 notes the new ids; the slice branch has no code changes.

**Blocks:** none. **Blocked by:** none.

## Slice 3: Backlog hygiene (B-380)

Stack: no · Reads: plans/fixes-rules.md, docs/agents/backlog.md · Tests: none (backlog only)

**Problem.** A code review found: B-205 and B-206 are the same test failure; B-208 is tagged simple-mode but landed as a hotfix; B-88 is landed with no commit; B-222's title and inbox line disagree; about 150 items read "live" from one release merge though production hasn't started; B-247 (Planner Upcoming | Past toggle) is triaged and unowned yet gates list-filters slice 4 and planner-2 slice 3 (both PRDs are done now).

**Build.** Only through `pnpm backlog` commands (they commit to `dev` themselves); never edit the backlog files by hand.

- Verify each claim first (`pnpm backlog show`, `pnpm log --grep`).
- Merge or close the duplicate (B-205/B-206) the way the backlog doc says; fix B-208's topic; give B-88 its commit if one can be found (else a note); make B-222's title match what was built.
- The "live" statuses: find how the tool sets `live` and what the right status is while production hasn't launched (likely `staging`). If the tool has a bulk command, use it; if fixing needs a tool change, don't make one: file a `fixes-tooling` item and say so in the hand-off.
- B-247: note its real state now that list-filters and planner-2 are done.

**Acceptance criteria.**

- [ ] Each claim is fixed, or noted as stale or out of reach in the hand-off.
- [ ] No hand edits to backlog files; `pnpm backlog doctor` reports nothing new.

**Blocks:** none. **Blocked by:** none.

## Wave 2 (written 2026-11-26 by the orchestrator, from the triaged fixes-nit items)

## Slice 4: The vitest worker-database comment names today's names (B-544)

Stack: no · Reads: plans/fixes-rules.md · Tests: none (a comment)

**Problem.** `vitest.config.ts` (about line 346) says each worker's database is `<name>_w<VITEST_POOL_ID>`; since B-405 they're `caretook_tw_<stem>_<hash>_w<n>`.

**Build.** Find where the name is really built (search for `caretook_tw_`) and make the comment say what it builds, in one line, naming that file. Change nothing else in `vitest.config.ts`.

**Acceptance criteria.**

- [ ] The comment matches the code that names the databases; no other line changes.
- [ ] `pnpm prd check --quick "slice hand-off"` passes (`vitest.config.ts` may make it full: let it).

**Blocks:** none. **Blocked by:** none.

## Slice 5: One helper builds the legal page links (B-630)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/layout.md · Tests: unit

**Problem.** `apps/web/app/lib/auth/legalLinks.ts` (`legalHref`, used by `routes/account/LegalAgreement.tsx`) and `apps/web/app/routes/app/settings/account/legalLinks.ts` (`legalLinks`, used by the account settings route and `settings.browser.test.tsx`) both build links to the legal pages, each handling `VITE_API_ORIGIN` on native.

**Build.** Fold them into one module in `lib/auth/legalLinks.ts`: keep the list of pages and the href rule in one place, and have both callers use it. Delete the settings copy and move its test cases into `lib/auth/legalLinks.test.ts` (no case lost). Behaviour doesn't change: same labels, same hrefs on web and native.

**Acceptance criteria.**

- [ ] One legal-links module; `settings/account/legalLinks.ts` and its test are gone; both callers and the settings browser test import from `~/lib/auth/legalLinks`.
- [ ] Unit test: `lib/auth/legalLinks.test.ts` covers both the web (relative) and native (`VITE_API_ORIGIN`) hrefs and the page list.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** slice 7. **Blocked by:** none.

## Slice 6: Settings calendar, assistants, details and providers use the UI kit's text tones (B-637)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md · Tests: component (existing)

**Problem.** These files still use `text-base-content/<n>` for secondary text instead of the UI kit's tokens: `routes/app/groups/settings/calendar/{FeedCard,RemindersCard,DetailsCard,GoogleCard}.tsx`, `settings/assistants/route.tsx`, `settings/details/{DetailsOutsideCard,EasyTilesCard}.tsx`, `routes/app/groups/providers/providerWorld.tsx`.

**Build.** In those eight files only: `text-base-content/70` becomes `text-muted`; `/60` and `/50` become `text-faint` (ui-kit, _Tokens_). Keep any variant prefix (`hover:`, `group-hover:` …). Don't touch other classes or files. If a component test asserts the old class, update it.

**Acceptance criteria.**

- [ ] No `text-base-content/` left in the eight files; nothing else changed.
- [ ] The existing component tests for those screens pass; `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Slice 7: Members settings and account settings use the UI kit's text tones (B-930)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md · Tests: component (existing)

**Problem.** As slice 6, in `routes/app/groups/settings/members/{MemberItem,InviteLinks,YourSharing,SharingForm,PendingInvites,JoinRequests,InviteSheet}.tsx` and `routes/app/settings/{account,contact,units,devices,timeline}/route.tsx`.

**Build.** The same mapping as slice 6 in those twelve files only.

**Acceptance criteria.**

- [ ] No `text-base-content/` left in the twelve files; nothing else changed.
- [ ] The existing component tests for those screens pass; `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** slice 5.

## Wave 3 (written 2026-11-26 by the orchestrator, from the triaged fixes-nit items)

## Slice 8: The UI kit's own primitives use its text tones (B-931)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/ui-kit.md · Tests: component (existing)

**Problem.** Three `ui/` primitives still use `text-base-content/<n>` for secondary text instead of the UI kit's tokens: `components/ui/ChipList.tsx` (`/50`, muted chips), `components/ui/tabLook.tsx` (`/80`, a tab that isn't current), and `components/ui/date/DateTimeField.tsx` (`/60`, the weekday header cells; `/40`, days outside the month).

**Build.** In those three files only, per ui-kit _Tokens_ (`text-muted` 70%, `text-faint` 62%): `/50` and `/60` become `text-faint`; `/80` becomes `text-muted` (the orchestrator's pick: the nearest token; a tab that isn't current is secondary); `/40` becomes `text-faint` (the orchestrator's pick: outside-month days lift to 4.5:1 and stay quieter than the month's days). Keep any variant prefix. Don't touch other classes or files. If a component test asserts the old class, update it.

**Acceptance criteria.**

- [ ] No `text-base-content/` left in the three files; nothing else changed.
- [ ] The existing component tests for `ChipList`, `TabNav`/`FormTabs` and `DateTimeField` pass; `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 4 (written 2026-11-27 by the orchestrator, from the triaged fixes-nit items)

B-950 (move TimelineEntryRow out of the timeline route) waits for a later wave: it touches `routes/app/groups/timeline/`, a hot path of the running todo-subtasks-3.

## Slice 9: The components doc fits its budget again (B-973)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: none (Markdown)

**Problem.** `docs/domain/components.md` is 10513 B on `dev`, over its 10240 B budget (`pnpm docs:budget`); it made fixes-ui's land need `risa sync --force`.

**Build.** This slice is the exception to "loops never edit `docs/`": the fix is the doc.

- Trim `docs/domain/components.md` to at most about 10 000 B (some room for the next fold-in) by tightening wording: drop repetition, stale lines (check a claim against the code before dropping it as stale) and examples the rule already makes plain. Keep every rule and every link; move nothing to other docs.
- Change no other file.

**Acceptance criteria.**

- [ ] `pnpm docs:budget` shows `docs/domain/components.md` under budget; no rule or link lost (say in the hand-off what was cut).
- [ ] `pnpm exec prettier --check docs/domain/components.md` and `pnpm test:tooling` pass.

**Blocks:** none. **Blocked by:** none.

## Wave 5 (written 2026-11-27 by the orchestrator, from the triaged fixes-nit items)

## Slice 10: The timeline entry row lives in components/entry (B-950)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/layout.md · Tests: component (existing)

**Problem.** `routes/app/groups/provider/LinkedEntries.tsx` (and its browser test) import `../timeline/TimelineEntryRow` and `../timeline/useOpenTodoCounts`, against components.md's rule that a route never imports another route's folder.

**Build.** A move, no behaviour change.

- Move `TimelineEntryRow.tsx`, `useOpenTodoCounts.ts` and `OpenTodosMark.tsx` from `routes/app/groups/timeline/` into `components/entry/`, and export them from `components/entry/index.ts`.
- `components/entry/` must not import from `routes/`. `TimelineEntryRow` uses timeline-local helpers (`CopyLinkButton`'s `useCopyLink`, `entryLabels`, `EntryOpenTarget`, `LiveDot`, `layout`'s `ASIDE_CLASS`, `timelineLinks`' `entryLinkPath`): move each one it needs into `components/entry/` (or `lib/timeline/` for a pure helper) and point the timeline route's other files at the new place. Move a helper's own test with it. Don't re-export from the old paths; no shims.
- Rewire every importer (timeline's list and card, the provider page and its test, anything else a repo-wide search finds) to `~/components/entry`.
- Keep `git mv` so history follows; change no logic or markup.

**Acceptance criteria.**

- [ ] No file outside `routes/app/groups/timeline/` imports from it; `components/entry/` imports nothing from `routes/`.
- [ ] The existing timeline, provider and entry component tests pass; `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 6 (written 2026-11-28 by the orchestrator, from the triaged fixes-nit items)

B-995 and B-1098 wait: both touch `apps/web/app/lib/`, a hot path of the running code-health-8. B-1096 waits for med-intervals to land (its note). B-1067 was already fixed on dev by 12652460e (B-1060); closed against it.

## Slice 11: The todo page's header comment names today's todoDisplay (B-1001)

Stack: no · Reads: plans/fixes-rules.md · Tests: none (a comment)

**Problem.** `apps/web/app/routes/app/groups/todo/todoPage.ts` (about line 6) points at `lib/todos/todoDisplay.ts`, which is gone; it is now `domain/todos/todoDisplay.ts` in `@caretook/data/domain`.

**Build.** Confirm where `todoDisplay.ts` lives now, and make the comment name it (`@caretook/data`'s `domain/todos/todoDisplay.ts`). Change nothing else.

**Acceptance criteria.**

- [ ] The comment names a file that exists; no other line changes.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Slice 12: The emails take their role words from the role module (B-1064)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/care-groups.md, docs/domain/notifications.md · Tests: unit · Check: packages/data/src/constants/roles.test.ts

**Problem.** `packages/notifications/src/templates/{groupInvite,joinRequests,staffGroupChange}.tsx` each keep their own `ROLE_LABELS` map of prose role words ("an owner", "a caretaker", "an Easy helper"…), beside the role module's labels in `packages/data/src/constants/roles.ts`.

**Build.**

- In `roles.ts`, give each role its prose form once (on `GROUP_ROLES` or a helper next to `groupRoleLabel`, say `groupRoleInProse(role)`), exported where `groupRoleLabel` is (`@caretook/data/permissions`). The words stay exactly today's: "an owner", "an admin", "a caretaker", "a viewer", "an Easy helper", "an Easy viewer".
- The three templates use it and drop their maps (`joinRequests`' `LinkRole` is a subset of the group roles). Email text doesn't change.
- Leave other prose (such as "an owner or admin approves") alone.

**Acceptance criteria.**

- [ ] No `ROLE_LABELS` map left in the three templates; each role's prose form lives once in `roles.ts`.
- [ ] Unit test in `roles.test.ts`: every role has its prose form, with the exact words above. The notification template tests pass unchanged.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 7 (written 2026-11-28 by the orchestrator, from the triaged fixes-nit items)

B-1096 still waits for med-intervals to land (its note; med-intervals is planned, not landed).

## Slice 13: The reminder choices live in lib/calendars (B-995)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/calendars.md · Tests: unit (moved)

**Problem.** `components/entry/RemindMeSheet.tsx` imports `~/routes/app/groups/settings/calendar/reminderChoices`, against components.md's rule that shared components never import `routes/`. `scripts/project/browser-run.test.mjs` also names the old `TimelineEntryRow` path (moved to `components/entry/` by slice 10) as a sample.

**Build.** A move, no behaviour change.

- `git mv` `routes/app/groups/settings/calendar/reminderChoices.ts` and its test into `apps/web/app/lib/calendars/`; point `RemindMeSheet.tsx`, `RemindersCard.tsx` and anything else a repo-wide search finds at `~/lib/calendars/reminderChoices`. No shim at the old path.
- In `scripts/project/browser-run.test.mjs`, make the sample path name a file that exists (`components/entry/TimelineEntryRow.tsx`) only if the test is about a sample path, not the real file; keep its assertions otherwise the same.

**Acceptance criteria.**

- [ ] No file under `components/` imports from `routes/` for reminder choices; the old file and test are gone, the test passes at its new place.
- [ ] `pnpm test:tooling` passes; `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Slice 14: The care period page opens its live note through readNoteStart (B-1098)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/live-notes.md, docs/domain/care-periods.md · Tests: component (existing)

**Problem.** `readCarePeriodPage` (`apps/web/app/lib/care-periods/carePeriods.sync.ts`, about line 121) reads `note_document` and `note_update` inline, the same two reads `readNoteStart` (`lib/live-notes/notes.sync.ts`) does for the entry, provider and todo loaders.

**Build.** Have `readCarePeriodPage` call `readNoteStart(db, periodId, groupId)` (still in the `Promise.all` with the track and place reads) and return its `hasDocument` and `initial` unchanged in shape. Drop the inline SQL and any imports it leaves unused. Same rows, no behaviour change.

**Acceptance criteria.**

- [ ] No `note_document` or `note_update` SQL left in `carePeriods.sync.ts`; the return shape is unchanged.
- [ ] The existing care period tests pass; `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 8 (written 2026-11-29 by the orchestrator, from the triaged fixes-nit items)

B-1096 was held for med-intervals; its last wave landed in dev as c63aefac9 (PR #398).

## Slice 15: The print sheets live in a shared print feature folder (B-1096)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/booklet.md, docs/domain/medications.md, docs/layout.md · Tests: component (existing), unit (moved)

**Problem.** The care booklet's pages (`routes/app/groups/booklet/pages/{medications,weekly,emergency}.tsx`) and `booklet/medicationPages.browser.test.tsx` import the medication list, weekly and emergency sheets from other routes' folders (`medications/print/`, `medications/print/week/`, `profile/print/`), an exception to components.md's "a route never imports another route's folder" that booklet.md records. Two routes now use each sheet, so by components.md it belongs in a feature folder.

**Build.** A move, no behaviour change.

- Make a feature folder `apps/web/app/components/print/` with one subfolder per sheet, each with its own `index.ts` (so the booklet's light pages don't pull in the other sheets): `medications/` (the medication list), `weekly/` and `emergency/`. `git mv` into them each sheet's parts that the booklet or the sheet's own route uses: the sheet component, its live hook, its loader, its pure helper and their unit tests (`printSheet`, `weeklySheet`, `emergencyPrintSheet`, `MedicationSheet`, `WeeklyChart`, `EmergencySheet`, `usePrintSheet`, `useWeeklySheet`, `useEmergencySheet`, `loadPrintData`, `loadWeeklyData`). `WeekPicker` stays beside the week route if that route is its only user. Each index exports what today's route `index.ts` exports (plus `DOSE_MARKS` for the booklet test).
- The three print routes keep only `route.tsx`, their browser tests and anything only they use; they import the sheet from `~/components/print/<sheet>`. Delete the three route `index.ts` files; no shims at the old paths.
- Point the booklet pages and `medicationPages.browser.test.tsx` at `~/components/print/<sheet>`; rewire anything else a repo-wide search finds (comments naming the old file paths too, such as `app.css`'s print block if it names files).
- `components/print/` imports nothing from `routes/`. Change no logic or markup; keep `git mv` so history follows.
- Docs: in `docs/domain/booklet.md`, replace the "an exception to … `med-intervals` owns those folders" sentence with where the sheets live now; in `docs/domain/components.md`, add `print/` to the feature folders list (trim to stay within its budget, `pnpm docs:budget`).

**Acceptance criteria.**

- [ ] No file under `routes/app/groups/booklet/` imports from `medications/` or `profile/`; `components/print/` imports nothing from `routes/`; the three route `index.ts` files are gone.
- [ ] The moved unit tests pass at their new place; the existing print, emergency and booklet browser tests pass; `pnpm docs:budget` shows no grown doc over budget.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 9 (written 2026-11-29 by the orchestrator, from the triaged fixes-nit items)

B-1158 (share `useSubmitOnce`) waits: `useTwoFactor.ts` isn't in dev yet, and account-security-4 is running with `routes/app/settings/account/` and `routes/sign-in.tsx` hot.

## Slice 16: The consent form names a scope per group only (B-1155)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/connectors.md · Tests: integration · Check: packages/api/src/connectors/oauth.int.test.ts

**Problem.** `tickedGroups` in `packages/api/src/connectors/connect.ts` still takes a plain `scope` field for a lone group. The consent page (`ConnectConsent.tsx`) posts `scope:<groupId>`, so only test code sends the plain field.

**Build.**

- Drop the fallback: a group's scope is its `scope:<groupId>` field only. Update the doc comment.
- In `oauth.int.test.ts`, every form that sends plain `scope` sends `scope:<groupId>` instead (`groupFields` in `testing.ts` builds it). `connectAssistant`'s `{ groupId, scope }` option already goes through `groupFields` and stays.
- Search the repo (the Playwright specs too) for anything else posting the plain field to the consent action, and change it. The OAuth `scope` parameter (`group:read …`) is a different thing: leave it.

**Acceptance criteria.**

- [ ] No plain `scope` form field is read or sent on the consent form.
- [ ] Integration test: a lone ticked group with only a plain `scope` is refused ("Choose what the assistant may do."); a test that covers refusal messages is the place. The other cases keep their assertions.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Slice 17: The leftovers of code-health-9 (B-1163)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md · Tests: none (a comment and Markdown)

**Problem.** `apps/web/app/libLayout.test.ts` (about line 87) says "The files below still hold some and are listed with a reason", but `SQL_EXCEPTIONS` is empty. The docs fold 388cf50ff shortened `docs/domain/components.md` and lost meaning in three places.

**Build.** This slice is an exception to "loops never edit `docs/`": the fix is the doc.

- `libLayout.test.ts`: make the comment true for an empty list (an exception would be listed with a reason; the list only shrinks). Change no code.
- `components.md`: look at `git show 388cf50ff -- docs/domain/components.md` and restore, where the text still stands so: **Size** names regions again ("split out a loader, hook, regions"); the **Lint** gotcha names `*.browser.test.tsx`, `test/` and `*World.tsx`; the wait-on-an-element gotcha says why (settle covers the database only) and "before acting".
- The doc is at exactly its 10240 B budget: trim at least what you add from wording elsewhere in the same doc. Drop no rule, link or named helper; diff it line by line and list each trim in the hand-off.

**Acceptance criteria.**

- [ ] The comment matches the code; the three wordings carry their old meaning.
- [ ] `pnpm docs:budget` shows `components.md` at or under 10240 B; no rule or link lost.
- [ ] `risa check --quick "slice hand-off"` passes (a comment in a test file changed).

**Blocks:** none. **Blocked by:** none.

## Wave 10 (written 2026-11-30 by the orchestrator, from the triaged fixes-nit items)

B-1158 (share `useSubmitOnce`) still waits: every user of the hook changes its import, and `routes/account/verify-email/` is hot for the running fixes-bug (B-1222).

## Slice 18: An unverified account's email change sends nothing to the new address (B-1224)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md · Tests: integration · Check: packages/auth/src/changeEmail.int.test.ts

**Problem.** Better Auth's `changeEmail` skips the old inbox's approval when the account's `emailVerified` is false, and sends the new address its confirmation link at once. No ordinary session is unverified; this is a guard against the theoretical one.

**Build.** In `sendVerificationEmail` (`packages/auth/src/emails.ts`), send nothing for a `CHANGE_CONFIRMATION` token when the account isn't verified.

- Read Better Auth's `changeEmail` and `/verify-email` in `node_modules` first: say in the hand-off which path sends the unverified account's link, which `requestType` it carries, and which `user` (and `emailVerified`) the callback gets on each path. If that differs from the item's claim, stop and say so before building.
- The answer stays the one every request gets: the check runs in the background, as the others there do. The verified account's two-step flow is unchanged. Don't guess from the token: decide on the account's own `emailVerified`.
- Change no other email, and no Better Auth config.

**Acceptance criteria.**

- [ ] Integration test in `changeEmail.int.test.ts`: an unverified account's change queues no email to the new address, and answers as a verified one's does. It fails without the guard.
- [ ] The existing change-email tests (`changeEmail.int.test.ts`, `emailChangeVerify.int.test.ts`) pass unchanged.
- [ ] `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Slice 19: Deleting an entry from its own page never focuses the deleted notice (B-1226)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/components.md, docs/domain/timeline.md · Tests: component

**Problem.** `useLostFocus` (`components/ui/Notice.tsx`) waits 3 quiet frames, and only a started navigation or fetcher holds it. On the entry page, Delete is a plain local write (`useEntryRemoval`, called in `EntryPageHeader.tsx`), and the page leaves only after it answers. If the live row drops about 3 frames earlier, focus lands briefly on the deleted notice. Found by reading, not tested.

**Build.** First reproduce it in a component test (a removal held open past a few frames after the row drops); if it can't happen, say so in the hand-off and stop.

- The page's own delete in progress keeps `useLostFocus` from moving focus, until it ends: both the plain delete and, if it has the same gap, the series delete (`useSeriesScope`'s "This and later visits"). Prefer the smallest change in `EntryPageHeader.tsx`, `route.tsx` and, if needed, `useLiveEntry.ts` or `components/entry/useSeriesScope`.
- Don't change `useLostFocus`'s frames or its other callers (provider, period, todo, medication).
- A refused delete, then someone else's delete, still moves focus to the notice.

**Acceptance criteria.**

- [ ] Component test beside the entry page: while its own delete runs past the row's drop, focus doesn't move to the notice. It fails without the change.
- [ ] Component test: after a refused delete, someone else's delete moves focus to the notice.
- [ ] The existing entry focus tests (B-1223) pass unchanged; `risa check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** none.

## Wave 11 (written 2026-11-30 by the orchestrator, from the triaged fixes-nit items)

## Slice 20: The two-factor card and the account forms share one double-tap guard (B-1158)

Stack: no · Reads: plans/fixes-rules.md, docs/domain/auth.md, docs/domain/components.md · Tests: component · Model: opus

**Problem.** `useSubmitOnce` (`routes/account/AuthCard.tsx`) and `useTwoFactor.ts`'s `once` each hold their own "one request at a time" ref: the same job written twice. `useSubmitOnce` can't simply be reused: it submits a form to a route action, and the two-factor card calls the auth client directly.

**Build.**

- One hook, `useOnce` in `apps/web/app/lib/auth/useOnce.ts`, owns the pending ref: it takes an async request, ignores a call while one is out, and frees itself when that one finishes or throws. Move `useSubmitOnce` beside it (`lib/auth/useSubmitOnce.ts`), built on `useOnce`; keep its doc comment's reason (B-1).
- `useTwoFactor` uses `useOnce` and keeps its own `busy` and `error` state (the card shows them). Its behaviour doesn't change.
- Every import of `useSubmitOnce` moves to the new module (`sign-in.tsx`, `account/{verify-email,join,reset-password,invite}/route.tsx`); `AuthCard.tsx` stops exporting it, with no re-export.
- Check that this keeps the guard working when a request throws, and that a second press in the same tick is still dropped (the ref, not state, decides).
- `docs/domain/auth.md` line 17 names the old file: this slice is the exception to "loops never edit `docs/`" for that one path. The doc is at 10236 of 10240 B, so the edit must not grow it.

**Acceptance criteria.**

- [ ] One pending ref for both; `grep -rn "useSubmitOnce" apps/web/app` shows no import from `AuthCard`.
- [ ] Component test (`useOnce.browser.test.tsx`): two presses in one tick send one request; after it finishes, or throws, the next press goes out.
- [ ] Existing account, sign-in and two-factor component tests pass unchanged.
- [ ] `docs/domain/auth.md` is no bigger than before.
- [ ] `pnpm prd check --quick "slice hand-off"` passes.

**Blocks:** none. **Blocked by:** fixes-bug slice 147 (B-1227) in dev.
