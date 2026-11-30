# History: fixes-ui

Finished-wave history moved out of [the plan](fixes-ui-plan.md)'s _Status_ by `pnpm prd status-trim fixes-ui`, the newest trim first.

## Trimmed 2026-11-30

**Hand-over (2026-11-29, tenth session):** none in flight (slice table below). **Wave 33 landed 2026-11-29** as dev 1c5435eb2 through PR #472 (`--no-review`: Codex out of credits), CI components green (run 46336024291, bd22f76a; docs only after), on an unsynced tip (dev's 2 commits shared no file). Slices 141 (B-1157: nothing visible, Viewers never saw the button; guard and test; 8b21621a7), 142 (B-1179 `ProviderCard` condensed second row, 44px areas; not seen by eye; 0319de381), 143 (B-1182 plain count badge white in dark, 4.66:1; f99440eb0), all opus. Browser: ui, roundtrip pass (no `--suite`: the user wants it asked first). Docs folded into providers. Slice worktrees removed; stack not reset (the sync brought no migrations or seeds). to-test/2026-11-29-2047-fixes-ui.md; report filed. **Next:** B-1197 (solid primary text in dark, unmeasured beyond the badge: measure first; a theme colour change is the user's to see). Told the backlog session (m26) that `risa check`'s silence limit counts browser-lease waits. Browser checks: one check per `risa browser` call. Landing mode: run everything through.

## Trimmed 2026-11-29

| Slice | Item   | State  | Merge     |
| ----- | ------ | ------ | --------- |
| 136   | B-1154 | merged | ec9074818 |
| 135   | B-1153 | merged | c4c7a9687 |
| 134   | B-1150 | merged | 8ad4bd111 |

## Trimmed 2026-11-29

**Wave 29 (sixth session, 2026-11-29):** slice 130 (B-1143 header buttons 44px; opus) handed off (check green on 56529b590), merged d15aab844; CI components green (run 46291388464, 2edae3b0); synced dev (a853ef732, no migrations), recheck green (run 46291904729, e9b5605f). Slice 131 (B-1144, blocks the staging candidate, backlog session's relay; opus) added before landing: cause was the check (a newer note's kind link took `.first()` between reading the href and the click; CI log showed `?kind=note`), fixed in the spec, app unchanged, session-end 5/5; merged 8058c1116; CI components green (run 46292647583, 7c74f368); PR #437 open, Codex out of credits (land --no-review); browser app-shell, sign-in, session-end, ui pass (each alone; run one per `risa browser` call). Landing. Landing mode: run everything through.

| Slice | Item   | State  | Merge     |
| ----- | ------ | ------ | --------- |
| 131   | B-1144 | merged | 8058c1116 |
| 130   | B-1143 | merged | d15aab844 |

## Trimmed 2026-11-29

**Hand-over (2026-11-29, fourth session):** Wave 27 landed as dev 62892fb (PR #421, `--no-review`: Codex out of credits; CI components green, run 46268041753, after `risa sync --force` past dev brake B-1103); to-test/2026-11-29-0840-fixes-ui.md; report filed; details in the history file. B-1124 decided by skeptic s136 (ask a532, user can veto): keep 40% glass in both themes; dropped (reopen if vetoed). Lesson: in a dev sync resolve conflicts by hunk, never `git checkout --ours` a file.

## Trimmed 2026-11-29

**Wave 27 (2026-11-29, fourth session, run-through):** synced dev (e8b9ba10c). Slice 123: B-1121 Jot in the marketing copy (opus, 565a28131, merge 75106c215). Wave run: CI components green (run 46267206452, aaa9d89d); sync skipped (dev shares no file); browser `--changed` marketing pass; slice worktree removed; PR #421 open; Codex out of credits (review exit 4), landing `--no-review`. Docs folded into marketing (Jot naming). Land refused (dev moved, brake B-1103 live): `risa sync --force` (46624467), recheck CI components running. B-1124 (dark tab bar glass) decided by skeptic s136 (ask a532, user can veto): keep 40% in both themes, as the user chose on B-1083; dropped, no slice. Hot: `routes/marketing/features/`, `routes/marketing/home/`. Wave 26 landed as dev ad45703a5 (PR #413; history file). Lesson: in a dev sync resolve conflicts by hunk, never `git checkout --ours` a file.

| Slice | Item   | State                    | Merge     |
| ----- | ------ | ------------------------ | --------- |
| 123   | B-1121 | merged (opus, 565a28131) | 75106c215 |

## Trimmed 2026-11-29

| Slice | Item                                   | State                                  | Merge     |
| ----- | -------------------------------------- | -------------------------------------- | --------- |
| 122   | B-1052 todo tick Undo via shared toast | merged (opus, 601d3e2cd); wave CI next | 047a89faa |

## Trimmed 2026-11-27

**Wave 19 (this session, 2026-11-27):** ingest: nothing new in the inbox; triaged for us B-937, B-939, B-940 (B-325 still held for Capacitor). Synced dev into prd/fixes-ui as 17864957 (local dev 1 backlog commit ahead of origin). Only fixes-ui is running, so no hot-file overlap. Slices 103–105, parallel, all opus; all merged, items done. Wave gate: CI components (proposed). For the landing docs: providers.md's "Full rows carry no contact details" (B-422) is reversed by 105; 103 added `elsewhere` to `TimelineEntryRow` and `rowDayLabel` (timeline.md), and `LinkedEntries` imports the timeline route folder (follow-up filed). CI components on 1f79a41f (run 45951811176): `file`, 4 failures, all the branch's (blame 45952661845): timelineDoses, medicationForm, allergies (the brand list) sent to slice 104; providerTags to slice 105. Fixes merged (104 fix 7f9e9fd5, test-only; 105 fix test-only: linked entries' rows now carry their own Add tag, so the test scoped its pick). CI components rerun on d58283fb (run 45953425948): `flake` only (search.sync perf, brake list, not our files): green. Sync: up to date. Browser `--changed --base dev`: roundtrip fails at its tags step twice alone (not our code): filed B-951 (fixes-bug), told the backlog session (caretook-com-ea). PR #250 open; Codex review waiting. Follow-up B-950 (fixes-nit): move TimelineEntryRow into components/entry. Reports go to the backlog session (ListAgents: `caretook-com-<n>`).

| Slice | Item                                              | State                   | Merge    |
| ----- | ------------------------------------------------- | ----------------------- | -------- |
| 105   | B-940 provider rows show phone and address (opus) | merged (slice 4f49f76d) | 0ebc73a6 |
| 104   | B-939 medication brand names (opus)               | merged (slice dfddba9b) | 13111221 |
| 103   | B-937 linked entries use the timeline row (opus)  | merged (slice 683a0e4b) | 88660c00 |

## Trimmed 2026-11-26

**Wave 18 (this session, 2026-11-26):** slices 99–102 written, all opus: 99 B-899 (copy link into ⋯, lands first for tags-2), 100 B-923 (specialty suggestions), 101 B-924 (provider header on a phone), 102 B-925 (care period arrows gap; after 99). The backlog session asked for a recheck after the 95021acb sync: the wave's CI run is the gate. Still held: B-325 (Capacitor). All four merged; sync skipped (dev docs only). Wave CI run 45903344661 on 9ccd9e8d: file. Dev's: doc.test.mjs (B-928). Ours, sent back: slice 99 (inScreens menus and Delete confirm, groupSettings viewer ⋯), slice 102 (timelineHeader no-overlap bound). Docs folded (197999f6). Fixes merged (99: 4d604b62, 102: 0df8ef02); rerun 45905436254 on abec828a: file, only dev's doc.test.mjs (B-928); ours green. Sync: no merge needed. Browser `--suite` was classifier-blocked; ran `--changed --base dev` (roundtrip, ui). PR #237 open, Codex review waiting. Next: land `--tier components`; then rotate (past the soft context limit).

| Slice | Item  | State                                                                      | Merge        |
| ----- | ----- | -------------------------------------------------------------------------- | ------------ |
| 102   | B-925 | merged (opus)                                                              | (this merge) |
| 101   | B-924 | merged (opus); docs: providers.md header line, ui-kit DetailHeader min-w-0 | bfb256e0     |
| 100   | B-923 | merged (opus)                                                              | 33df29e0     |
| 99    | B-899 | merged (opus); docs: timeline.md copy-link line                            | 63bebd6c     |

## Trimmed 2026-11-26

**Wave 16 (2026-11-26, this session; run-through):** slices 86–94 written from the triaged items (B-885, B-897+B-900, B-902, B-904, B-905, B-906, B-908, B-909, B-916). 90 waits for 89. Models: 86 sonnet, the rest opus. Still held: B-694, B-325.

**Previous hand-over:** wave 14 landed 2026-11-25 as dev 51e9466 through PR #201, `--no-review` (Codex out of credits), CI components green (run 45749161182, 2cb10cc5); to-test/2026-11-25-2238-fixes-ui.md. Slices 79–84 (B-819, B-833, B-843, B-848, B-849 sonnet, B-850; others opus); details in the history file. Lesson: a label rename slice also greps `scripts/browser-checks/` (83 missed layout-offline.spec). `browser --suite` blocked by the permission classifier; `--changed --base dev` 6/6 after the fix. Docs folded into app-shell.md, live-notes.md; slice worktrees removed.

| Slice | Item         | State  | Merge    |
| ----- | ------------ | ------ | -------- |
| 94    | B-916        | merged | f1180db4 |
| 93    | B-909        | merged | 54443809 |
| 92    | B-908        | merged | e29899de |
| 91    | B-906        | merged | 1fdf6bb0 |
| 90    | B-905        | merged | 26b57cd9 |
| 89    | B-904        | merged | 59623a1e |
| 88    | B-902        | merged | 8df165c5 |
| 87    | B-897, B-900 | merged | bc45cde9 |
| 86    | B-885        | merged | 39d0e40d |

## Trimmed 2026-11-26

**Previous hand-over:** wave 12 landed 2026-11-24 as dev ea382775 through PR #180 (slices 73 B-803 glass tab bar, 74 B-804 offline banner, 75 B-806 AppLoading as root HydrateFallback; all opus); CI components green (run 45547361491, 2246ae8f); details in the history file. Docs folded into app-shell.md.

## Trimmed 2026-11-26

**Wave 14 (2026-11-25, this session):** synced dev (d2d851b7) into prd/fixes-ui first. Slices 79–84: B-819 no-group loading (opus), B-833 quick entry tips use the group's names (opus), B-843 members invite cards on a phone (opus), B-848 header overlap at medium widths (opus), B-849 View menu Condensed/Full (sonnet, a rename), B-850 Full view rich live notes (opus; may outgrow a fix). All six run at once; hot files set on the registry row; items claimed. All six merged. CI components run 45742849440 (a9c81be4): brake; blame: branch's timelineRichText.browser.test ("Cards" after 83's rename, sent to 84) and groupChoicePending.browser.test (loads read before the loader ran, sent to 79); groups.int admin codes flaky (not ours). Fixes merged: 79 (10ee64c0), 84 (8ccf1fef); CI components green (run 45744852768, 39c3f1a4). Synced dev (local 731fa6da); slice worktrees removed; recheck components on the synced tip out; `browser --suite` blocked by the permission classifier (as in wave 5), `browser --changed --base dev` 5/6: layout-offline.spec failed on the old "Cards" label (slice 83 missed scripts/browser-checks); fixed by a sonnet fix agent (merge 858da9a4), layout-offline then passed. Recheck components green on the synced tip (run 45746157575, 6759b1b2). PR and Codex review next, then land. Slice 83 also renamed Settings > Timeline layout and edited docs/domain/timeline.md (a loop shouldn't; kept as the wave's fold). Slice 80 added "event"/"events" as quick entry `appointmentWord` rows (packages/data vocabulary); the parser's preview still titles events "Appointment with …" (follow-up, B-537 wording). At landing fold into live-notes.md: Full view cards render a note's formatting from its Yjs snapshot via `lib/live-notes/noteRichText.ts` and `components/entry/NoteRichText.tsx` (no Tiptap on the timeline; cache per doc in notes.sync.ts; mentions show their typed name) (slice 84). At landing fold into app-shell.md: header section links are icons only (label sr-only, `title` hint) from `sm` to `lg`; the group menu trigger shrinks and truncates (slice 82). Still held: B-694 (the user approves each form live), B-325 (Capacitor). Wave 13 landed as dev 62ebbeeb (PR #190), details in the history file.

| Slice | Item  | State           | Merge    |
| ----- | ----- | --------------- | -------- |
| 84    | B-850 | merged (opus)   | c492621a |
| 83    | B-849 | merged (sonnet) | df82660c |
| 82    | B-848 | merged (opus)   | 4f356153 |
| 81    | B-843 | merged (opus)   | 606ed5da |
| 80    | B-833 | merged (opus)   | 3632f035 |
| 79    | B-819 | merged (opus)   | cf023ddf |

## Trimmed 2026-11-25

**Wave 13 (2026-11-25, the user's pre-call wave):** only B-342, B-817, B-828 (slices 76–78, all opus). Held for later: B-325 (native safe area), B-694 (long create forms on tabs), B-819 (no-group page feedback), B-833 (quick entry tip uses a group provider). Slice worktrees made with `CARETOOK_USAGE_WATCH=off` (split week). **Deadline:** land and `pnpm prd rm fixes-ui` within about 2 to 2.5 h of 2026-11-25 start, before orchestration-split wave 6 (if late, wave 6 waits). Hot files set on the registry row.

| Slice | Item  | State         | Merge    |
| ----- | ----- | ------------- | -------- |
| 78    | B-828 | merged (opus) | ee6117ca |
| 77    | B-817 | merged (opus) | e57ed71a |
| 76    | B-342 | merged (opus) | dc2e5fc4 |

## Trimmed 2026-11-25

**Next step (hand-over):** wave 12 landed 2026-11-24 23:51 as dev ea38277 through PR #180, `--no-review` (Codex out of credits); CI components green (run 45547361491, 2246ae8f), landed unsynced (dev shared no file); browser --changed --base dev 11/11. Slices, all opus: 73 (B-803, 3rem glass tab bar, sliding `data-tab-bar-indicator` pill), 74 (B-804, `OfflineBanner` after a 3 s grace, mounted after the staff announcement), 75 (B-806, `brand/AppLoading` as root HydrateFallback, 300 ms CSS delay). Sent back twice: the banner flashed on every online cold load (grace added); the first CI run (45545458788) broke staff.browser.test (`header + [data-region="announcement"]`). Lesson: a new region in the layout breaks frame tests that pin sibling order; name staff/frame tests in such a slice. Report filed; to-test/2026-11-24-2351-fixes-ui.md. Docs folded into app-shell.md (trimmed to budget). Slice worktrees removed. **Next session:** `pnpm backlog ingest` and `list`; no triaged fixes-ui item waits except the held B-694 (user approves each form live) and B-325 (Capacitor; its blank-start half now done by B-806).

## Trimmed 2026-11-25

| Slice | Item  | State                                       | Merge    |
| ----- | ----- | ------------------------------------------- | -------- |
| 69    | B-793 | merged; CI green; worktree removed; PR #177 | 4bc3c614 |

## Trimmed 2026-11-25

| Slice | Item  | State           | Merge                  |
| ----- | ----- | --------------- | ---------------------- |
| 68    | B-697 | landed (wave 9) | 1b24ff73               |
| 67    | B-693 | landed (wave 9) | 8ba36ee2               |
| 66    | B-669 | landed (wave 9) | e2f1d254, fix da4d28c8 |

## Trimmed 2026-11-25

| Slice | Item  | State                      | Merge    |
| ----- | ----- | -------------------------- | -------- |
| 65    | B-695 | merged                     | 336425e9 |
| 64    | B-695 | merged (tests only)        | 5e79829a |
| 63    | B-695 | merged (22 files, over 12) | 93a86cc8 |
| 62    | B-788 | merged                     | e00d3ae5 |

## Trimmed 2026-11-24

**Wave 6** (session started 2026-11-24 after wave 5's landing): slices 49–58 written; base prd/fixes-ui 06a7d588 (dev f7d3ec8b plus docs). Asks a199–a201 decided by skeptics (B-698 Log opens the Dose sheet, B-700 Given all as Schedule, B-680 builds from its notes). Chains 54→55, 53+55→56, 57→58. Models: opus for all but 58 (sonnet). Still held, with why: B-684 and B-695 (app-wide sweeps, a wave each, after wave 6); B-693, B-697 (toast system B-669, onboarding-2 held); B-694 (user approves each form live); B-325 (Capacitor). Consent text in connectorRules.ts says "appointments": slice 49 left it (a consent change is the user's). At landing fold into connectors.md: `upcoming` is "Upcoming events and todos" (items `event`/`todo`), prompt `prepare_for_event` with arg `event`, `add_event` titled "Add an event"; no aliases. components.md Motion: two durations, `--motion-fast` 120 ms and `--motion` 240 ms (`--motion-slow` gone); menus/popovers on `--motion`; sheets only fade; Collapse and Chevron on `--motion` (slice 50). Hand tests: Today card vs day summary side by side, a toast by eye. live-notes.md: full screen is a native dialog the editor frame moves into (same Tiptap/Yjs instance); it closes on Escape itself since ProseMirror swallows Escape, except while the mention popup is open (slice 51; that case untested). app-shell.md: failed chunks reload once to the target (`staleChunk.ts`, entry.client.tsx, web only); bug not reproduced (slice 52). Hand test: stale tab across a staging deploy. medications.md: passes order by time, then name; no manual order (sort_order kept, unused) (slice 53). medications.md: DoseSlot.extra / AsNeededToday.extra mark a double dose; ExtraDoseWarning on Today rows, pass cards, as-needed past max and the medication page (slice 54). ui-kit.md/components.md: `ui/SearchFilterBar` ("Type to search", `?q=`, FilterMenu + chips) on medications, providers, Planner (below the tabs, per tab, text not carried) and Todos; substring match via `lib/core/textFilter.ts`, Past filters ids into the paged SQL (slice 57). Hand test: phone, bar under the Planner tabs. medications.md: `MedicationCard` (stretched link with state, controls z-10) for list, Today and as-needed rows; list Log opens the Dose sheet (closing it lands on the timeline, not the list: follow-up candidate) (slice 55).

| Slice | Item  | State           | Merge    |
| ----- | ----- | --------------- | -------- |
| 58    | B-748 | merged (sonnet) | 27823c3e |
| 57    | B-680 | merged (opus)   | e020375b |
| 56    | B-700 | merged (opus)   | e0e5dbb3 |
| 55    | B-698 | merged (opus)   | 0419f380 |
| 54    | B-606 | merged (opus)   | c312d03e |
| 53    | B-701 | merged (opus)   | a30cf79a |
| 52    | B-735 | merged (opus)   | 12bcaa29 |
| 51    | B-765 | merged (opus)   | 15167ea9 |
| 50    | B-613 | merged (opus)   | 0157d117 |
| 49    | B-583 | merged (opus)   | aef5557c |

## Trimmed 2026-11-24

**Wave 5 landed 2026-11-24** as dev f7d3ec8b through PR #164, `--no-review` (Codex out of credits), components CI `flake` (run 45485782241, usersAdmin int test, not ours, filed B-782); report filed; to-test/2026-11-24-1608-fixes-ui.md. Slices 34–48 merged; the three components failures were test-only fixes (34, 42, 48). Docs folded (ui-kit, medications, care-groups, assistant, timeline). All slice worktrees removed. Browser suite not run (permission classifier blocked it). Lesson: keep slice worktrees until land's own tier is green (land ranks components above integration). **Next session:** wave 6: `pnpm backlog ingest`/`list`, write slices for the triaged items not held (see the held list), then run them.

| Slice | Item  | State                                                                                                       | Merge    |
| ----- | ----- | ----------------------------------------------------------------------------------------------------------- | -------- |
| 48    | B-737 | merged (easy mode gets no copy links)                                                                       | a2a3ebd2 |
| 47    | B-736 | merged                                                                                                      | da9de73f |
| 46    | B-692 | merged (DateTimeField `onCalendarPick`: ui-kit doc at landing)                                              | 438dd248 |
| 45    | B-691 | merged (touches ui/Popover.tsx: all popovers scroll inside)                                                 | 4ad16c07 |
| 44    | B-756 | merged                                                                                                      | d59db667 |
| 43    | B-617 | merged (ui kit: OUTLINED, motion-press, IconButton count; docs at landing)                                  | abb099ce |
| 42    | B-762 | merged (17 files: quick entry parser in packages/, MedicationForm, ProviderForm; assistant doc at landing)  | b7c7882c |
| 41    | B-676 | merged                                                                                                      | ec911d5d |
| 40    | B-621 | merged (other quick entry tests may now see the panel: watch CI)                                            | 6df9f7cb |
| 39    | B-636 | merged                                                                                                      | 5cbbe830 |
| 38    | B-664 | merged                                                                                                      | 221141c3 |
| 37    | B-679 | merged (packages/: integration tier)                                                                        | 3d21f402 |
| 36    | B-673 | merged (shared matcher lib/core/nameSuggestions.ts; edits allergies.browser.test.tsx, may conflict with 34) | f0f672c7 |
| 35    | B-672 | merged (typing-mode lists cover the next field: tests Tab after a fill)                                     | d1cdca07 |
| 34    | B-594 | merged                                                                                                      | 86d98496 |

## Trimmed 2026-11-24

**Wave 4** (2026-11-24, session 1): slices 18–33 written from the triaged items; base `prd/fixes-ui` = dev 91f30299. Running topic: symptom-catalog (its hot files excluded). Chains: 22→23, 25→26→27→28, 30→31. Models: sonnet for 20, 21, 28; opus for the rest. Merge order: handed-off slices merge in plan order among themselves, without waiting for an earlier slice still running when a chain waits on a later one (20 and 25 merged before 19, 21, 22, 24). At landing fold into docs: care-groups.md (RoleHelp dialog, GROUP_ROLES sees/changes; member rows carry no role description on purpose), providers.md (phone label select with Custom).

| Slice | Item  | State           | Merge    |
| ----- | ----- | --------------- | -------- |
| 33    | B-699 | merged (opus)   | 98a3381c |
| 32    | B-629 | merged (opus)   | 4cbcd7b2 |
| 31    | B-678 | merged (opus)   | dad4b7b0 |
| 30    | B-677 | merged (opus)   | 7603ae58 |
| 29    | B-668 | merged (opus)   | 760dca52 |
| 28    | B-674 | merged (sonnet) | e6739d85 |
| 27    | B-688 | merged (opus)   | a7d65e3c |
| 26    | B-687 | merged (opus)   | 3c1d55a1 |
| 25    | B-686 | merged (opus)   | 948eebc8 |
| 24    | B-685 | merged (opus)   | 4fee8d5d |
| 23    | B-763 | merged (opus)   | 633ba99c |
| 22    | B-683 | merged (opus)   | d832219e |
| 21    | B-682 | merged (sonnet) | 5d3a4404 |
| 20    | B-702 | merged (sonnet) | a0510b3d |
| 19    | B-663 | merged (opus)   | 28e7247b |
| 18    | B-618 | merged (opus)   | 4ecaa3f5 |
| 17    | B-603 | merged (opus)   | 18180d36 |
| 16    | B-592 | merged (opus)   | 6af2f056 |
| 15    | B-585 | merged (opus)   | 52d2e14b |
| 14    | B-316 | merged (opus)   | 3c7a6607 |
| 13    | B-535 | merged (opus)   | 1dc972d8 |
| 12    | B-537 | merged (opus)   | 5566480a |
| 11    | B-575 | merged (sonnet) | 123f2b24 |
| 10    | B-536 | merged (sonnet) | c9c510cf |
| 9     | B-319 | merged (opus)   | 488e09bf |
| 8     | B-421 | merged (opus)   | fc5dbe18 |
| 7     | B-422 | merged (opus)   | 8834115b |
| 6     | B-413 | merged (opus)   | 13ac9f5a |
| 5     | B-519 | merged (opus)   | b2aa214a |
| 4     | B-412 | merged (opus)   | 91aced06 |
| 3     | B-538 | merged (opus)   | 439b6571 |
| 2     | B-416 | merged (opus)   | f6f40e4f |
| 1     | B-256 | merged (opus)   | b5373bc9 |

## Hand-offs moved from _Status_ (2026-11-27, waves 16–20 and the idle closes)

**Previous hand-over:** wave 16 landed 2026-11-26 as dev d6e934e9 through PR #231, `--no-review` (Codex out of credits), CI components green (run 45879574428, 200c4c14); report a283; to-test/2026-11-26-1413-fixes-ui.md. Slices 86–94 (B-885 sonnet; B-897+B-900, B-902, B-904, B-905, B-906, B-908, B-909, B-916 opus); rows in the history file. Parked mid-wave for orchestration-split-3 wave 1 (dev 00c60f0c, new browser.sh via hooks.browser) at the backlog session's request, then synced. Browser `--changed --base dev`: layout-offline, first-sync, marketing pass; ui failed once under load (0×0 sheet), passed alone twice: filed B-922 (fixes-tooling). Lesson: slice 93 ran to 13 files; split an item with a schema key, an API and two screens. Docs folded (5ef43e2c) into assistant, app-shell, ui-kit, providers, medications. Slice worktrees removed.

**Wave 17 (this session, 2026-11-26):** B-694 (Long create forms on tabs) released: the user approved every split today. Slices 95–98, all opus: 95 shared tabs component; 96 provider tabs and 97 medication tabs (both after 95, parallel); 98 schedule overlay (after 97). Synced: prd/fixes-ui up to date with dev. Still held: B-325 (Capacitor).

**Wave 17 landed 2026-11-26** as dev 919af00 through PR #235, `--no-review` (Codex out of credits), CI components green (run 45892683323, f9403a5b), browser ui pass; to-test/2026-11-26-1548-fixes-ui.md. B-694 (long create forms on tabs), slices 95–98 all opus (shared FormTabs; provider Essentials | More; medication Essentials | Details | Refills; At set times overlay). Parked mid-wave once for orchestration-split-3 wave 4 (48db0d34), then synced. Docs folded (f375234f) into ui-kit, providers, medications. Follow-up idea: FormTabs could focus after the switch commits so forms needn't wrap `revealField` in `requestAnimationFrame` (noted on B-694).

**Released 2026-11-26** by the backlog session (caretook-com-3c; ListAgents if it rotates again): orchestration-split-3 wave 5 is on dev (6265872b; that PRD is done). Synced: prd/fixes-ui merged dev as 95021acb (tooling and scripts only for us). Rotated right after so the next session runs on the new scripts. Reports go to caretook-com-3c.

**Wave 18 landed 2026-11-26** as dev dc9bffb through PR #237, `--no-review` (Codex out of credits); CI components failed only dev's doc.test.mjs (B-928; run 45906838038, 765d0282); landed unsynced (dev's 1 commit in other files); report a290; to-test/2026-11-26-1755-fixes-ui.md. Slices 99–102 all opus (B-899 copy link into the entry ⋯; B-923 specialty datalist; B-924 provider header Edit + ⋯; B-925 arrows `-me-2`); rows in the history file. Two CI fix rounds for tests asserting the old menus and roundtrip's viewer step. Lesson: changing who sees a ⋯ breaks tests outside its folder and `scripts/browser-checks/`; grep `aria-label^="Actions"` there when writing such a slice. `browser --suite` is classifier-blocked (ask before it); ran `--changed --base dev`. Docs folded (197999f6). Slice worktrees removed. Rotated after (past the soft context limit).

**Wave 19 landed 2026-11-27** as dev 36b84a4a through PR #250, `--no-review` (Codex out of credits), CI components flake only (search.sync perf, not ours; run 45953425948); to-test/2026-11-27-0155-fixes-ui.md; report filed. Slices 103–105 all opus (B-937, B-939, B-940); details in the history file. Browser roundtrip fails at its tags step from dev's tags-2 (B-951; the backlog session is raising it). Follow-up B-950 (fixes-nit). Docs folded (68cec34a, 3faeaeb1). Slice worktrees removed. Rotated after (past the soft context limit).

**Wave 20 landed 2026-11-27** as dev 697b53fcd through PR #255 (Codex clean on 8651988), CI components green (run 46036495830, 91686c31), landed unsynced (dev's 1 commit in other files); to-test/2026-11-27-1222-fixes-ui.md; report filed. Slices 106 (B-957 first-load steps and progress bar, `lib/sync/startup.ts`) and 107 (B-962 note full screen edge to edge), both opus, merged 40d5df4c6 and e32df1434. Browser `--changed --base dev` 7/7 pass. Docs folded (7932e7a8a) into app-shell and live-notes. Slice worktrees removed. Lessons: slice 106 ran to 19 files; format the plan with prettier before slices start (both slice checks tripped on it); a Status commit after a clean Codex verdict stales it (commit Status before `risa pr`). `risa status-trim` fails (risa v0.1.2 can't import prettier; told the backlog session); Status is under 6 KB so untrimmed. Rotated after (past the soft context limit).

**Idle (session of 2026-11-27, after wave 20):** `risa sync` needed no merge (todo-subtasks-3's 6d975d86a shares no file), ingest found nothing new; only B-325 (held for Capacitor) is triaged for fixes-ui. Inbox B-961 (shared displays audit, needs its own PRD) and B-972 (planner Tags tab, a feature) are the backlog session's. Wave 21 starts when a new fixes-ui item is triaged; a background loop on `risa backlog list` wakes this session. No slice in flight. Resumed run-through later on 2026-11-27: anchors ok, ingest empty, still only B-325; idle again. **Closed 2026-11-27** at the backlog session's request (caretook-com-69, standing order): hand-over docs landed, worktree removed. B-325 waits for Capacitor; a new fixes-ui item restarts the topic with `risa start fixes-ui`.

**Restarted 2026-11-27 (fixes-ui-4f), run-through:** landing mode still run everything through. Anchors ok, ingest empty, dev = origin/dev (85aa63a6e). Only B-325 (Native readiness: safe-area inset and cold-start blank page) is triaged for fixes-ui, held for Capacitor; B-973 (trim components.md under budget) is fixes-nit, not ours. No wave to start. **Closed again 2026-11-27** at caretook-com-69's word: B-325 moved to hosting (held with the Capacitor prerequisites), so fixes-ui has 0 waiting and the dispatcher stops restarting it; B-973 stays fixes-nit. No slice in flight. A new fixes-ui item restarts the topic with `risa start fixes-ui`.

## Moved from Status by hand (2026-11-28)

**Restarted 2026-11-27 (this session), run-through:** landing mode run everything through. Anchors ok, ingest empty, prd/fixes-ui = dev (1e628db49). Wave 21: B-975 (marketing AI 'will not') slice 108 on sonnet; B-980 (subtask add button on the title line) slice 109 on opus; parallel.

**Wave 21 landed 2026-11-27** as dev 40ff2e6 through PR #297 (Codex clean on 75f1874), CI components green on the synced tip (run 46092112343, 6f0b5cce); to-test/2026-11-27-2025-fixes-ui.md. Slices 108 (B-975 marketing AI 'will not', sonnet, 1689bd40d) and 109 (B-980 subtask add on the title line via `TodoQuickAdd inline`, opus, c5e753432). Sync conflict in TodoTree (todo-links-2's `chain`), kept both. Browser `--changed --base dev`: marketing pass. Docs folded into todos. Slice worktrees removed. Lesson: format the plan after every Status edit, not only after writing slices (slice 108's check tripped on it). No fixes-ui item waits: topic closed.

**Restarted 2026-11-27 (next session), run-through:** landing mode run everything through. Anchors ok, ingest empty, prd/fixes-ui = dev (fae76d70c). Wave 22: B-999 (day headers abbreviate the weekday on phones) slice 110 on opus. Hot: `routes/app/groups/timeline/`, `lib/timeline/`.

**Wave 22 landed 2026-11-27** as dev f41af6ffc through PR #305 (Codex clean on 88d910a), CI components green on the synced tip (run 46102756026, a4d044ac; the sync brought seeds, datastore reset); landed on an unsynced tip (dev's 1 commit shared no file). to-test/2026-11-27-2235-fixes-ui.md. Slice 110 (B-999 `shortDayLabel` below `sm`, full label stays the heading's name; opus, 4b24c08e0). Browser `--changed`: none mapped. Docs folded into timeline (trimmed to stay under budget). Slice worktree removed. No fixes-ui item waits: topic closed.

**Restarted 2026-11-28, run-through:** landing mode run everything through. Fixed 2 stale anchors (slices 96, 97: forms moved to `components/`). Ingest empty, prd/fixes-ui = dev (04f86cd85). Wave 23: slices 111 (B-1015), 112 (B-1016), 113 (B-1021), all opus, parallel. Hot: `components/entry/`, `routes/app/groups/timeline/`, `routes/app/groups/todos/`, `lib/todos/`, `components/tags/`.

**Restarted 2026-11-28 (next session), run-through:** landing mode run everything through. No cut-off landing; ingest empty; sync: up to date with dev (prd/fixes-ui = dev + the wave 23 docs commit b16e882e4). Wave 24: slices 114 (B-1022), 115 (B-1023), both opus, parallel. Hot: `components/todos/`, `routes/app/groups/todo/`, `routes/app/groups/todos/`, `routes/app/groups/planner/`, `lib/todos/`, `components/tags/`.

**Hand-over (2026-11-29, eighth session):** none in flight (slice table below). **Wave 31 landed 2026-11-29** as dev 2a75ebbdb through PR #449 (`--no-review`: Codex out of credits), CI components green on the synced tip (run 46315183818, 67ccdece; pre-sync 46314561121, 3ae991a6). Slices 134 (B-1150 booklet contacts: Call first and Care team as the two columns; opus, 8ad4bd111), 135 (B-1153 Viewers see no Jot tab, corner button or keys, gated on `canLog` in `layout/route.tsx`; opus, c4c7a9687), 136 (B-1154 `:root[data-pull]` moves the frame by `--pull-y`, `app.css`; opus). Browser sign-in, session-end, ui pass; `pnpm datastore:reset` after the sync (migrations 0058, 0059) was refused by the permission classifier, not run. to-test/2026-11-29-1707-fixes-ui.md; report a573 filed. Docs folded into booklet, app-shell (app-shell at budget). Slice worktrees removed. **Next: B-1157 (hide the empty Timeline's 'Add an entry' button from Viewers),** triaged into fixes-ui by this session. Browser checks: one check per `risa browser` call. Landing mode: run everything through.

**Wave 24 landed 2026-11-28** as dev 76ff2f2 through PR #333 (Codex clean on 4b6e82f; docs fold after it), CI components green (run 46160421549, 4b6e82fb) after one fix (slice 114 broke plannerAddTodo's page Edit test; fix 126253a21, merge 3f1db7e6e); landed on an unsynced tip (dev's 3 commits shared no file). to-test/2026-11-28-1046-fixes-ui.md; report filed. Slices 114 (B-1022 shared `TodoMenu` on `list`-look rows and the todo page header, delete on the device, todo route's clientAction gone, not on Upcoming cards; opus, 99c5a2939) and 115 (B-1023 Add tag's gap is padding on the item before it; opus, fb20719d5). Browser `--changed`: none mapped. Docs folded into todos (trimmed to budget) and tags. Slice worktrees removed. No fixes-ui item waits: topic idle (slice table above: none in flight).

**Wave 23 landed 2026-11-28** as dev cbed7d899 through PR #330 (Codex clean on 2838d42), CI components green (run 46156373520, 89bd9f2c); sync skipped (dev shared no file), landed on an unsynced tip. to-test/2026-11-28-0957-fixes-ui.md. Slices 111 (B-1015 one `TimelineEntryRow` with `look`, `TimelineEntryCard` gone, `PassLogItem` follows; opus, 1bca848ec), 112 (B-1016 Done as trees via `doneTreePage`; opus, e8c1c0298), 113 (B-1021 add-tag button is the chips list's last item; opus, 299ddb718). Browser `--changed`: roundtrip pass (no `--suite`: the user wants it asked first). Docs folded into components, timeline, todos, layout (trimmed to stay at or under dev). Slice worktrees removed. Waiting for the next wave: B-1022 (todo rows get a ⋯ menu), B-1023 (add-tag wraps 6px in on narrow rows).

## Moved from Status by hand (2026-11-30)

**Wave 28 landed 2026-11-29** as dev adfa136 through PR #432. Slices 124 (B-1126 centred `Sheet` inside `useViewportInsets`; opus, fcc309488), 125 (B-1128 `openQuickEntry` `flushSync` + focus in the tap; opus, a446723f5), 126 (B-1136 pull spinner at the top, `html` primary while pulled; opus, 090242e73), 127 (B-1138 fixed header shrinking on scroll, `--app-header-h`; opus, 35680bf84, CI fix 2a6d4f999 for `staff` and `timelineBlank`), 128 (B-1139 toast region placement; opus, 6ba81b705), 129 (B-1140 `useQuickEntryWarm`/`useQuickEntryReads`, ~11 live reads held per group page after idle; opus, 660c44e22). Browser `--changed`: 4/4 pass after `datastore:reset` (no `--suite`). Slice worktrees removed.

**Wave 25 landed 2026-11-28** as dev ca413eb91 through PR #381 (Codex clean on 03f5566 after 2 rounds; docs fold after it), CI components green (run 46217822666, 03f5566c); landed on an unsynced tip (dev's 2 commits shared no file). to-test/2026-11-28-2204-fixes-ui.md; report filed. Slices 116 (B-1084 pass log ⋯ via `EntryMenu`, `usePassLogRemoval`, Undo re-logs via `relogPassLog`; opus, c02cc7195), 117 (B-1085 condensed `ASIDE_CLASS[look]` one 24px line, ⋯ and avatar side by side; opus, d25eaac6f), 118 (B-1091 `ListFilter`; sonnet, b2115bcbe), 119 (B-1048 symptom and tag counts link; opus, 4f9dbe973), 120 (B-1047 `usePullToRefresh`, standalone only; opus, c839dee42, Codex fix bd408070c), 121 (B-1070 meta 'the free shared care journal', decided by skeptic s120, ask a474; sonnet, b29c9b39b). Browser `--changed`: 5/5 pass after `datastore:reset` (sync had brought migrations: reset after every sync that brings them). Codex follow-ups: B-1099 (Undo re-logs as new rows, credited to the undoer, drops tags), B-1100 (delete under a filter deletes only the visible doses), both fixes-bug. Docs folded into timeline, app-shell, marketing. Slice worktrees removed. Waiting: B-1052 (todo Undo as the shared toast) until code-health-6 frees `routes/app/groups/planner/` (its hot files): slice table above: none in flight.
