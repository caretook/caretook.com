# History: fixes-nit

Finished-wave history moved out of [the plan](fixes-nit-plan.md)'s _Status_ by `pnpm prd status-trim fixes-nit`, the newest trim first.

## Trimmed 2026-11-27

| Slice | Item  | State  | Merge    |
| ----- | ----- | ------ | -------- |
| 7     | B-930 | merged | 93466070 |
| 6     | B-637 | merged | fec66e7e |
| 5     | B-630 | merged | 477b78c1 |
| 4     | B-544 | merged | 87b37a46 |

## Moved by hand 2026-11-30

Wave 1 (slices 1–3) landed in dev (72298bc8). Wave 2 (slices 4–7) landed as a1d501f7 (PR #239). Wave 3 (slice 8, B-931) landed 2026-11-26 as 30315b3 through PR #240: CI `components` green on 87f36114 (run 45916082224), browser `--changed` 2/2, Codex out of credits (`--no-review`); report a292 filed; ui-kit _Tokens_ unchanged (the /80 → `text-muted`, /40 → `text-faint` picks live in the code). Slice worktree removed.

**2026-11-29 (fixes-nit, boundary check 2):** ingest found nothing new; B-1096 still the only triaged fixes-nit item and still held: med-intervals is now `running` (hot `apps/web/app/routes/app/groups/medications/`). No wave 8 written; rotated idle. Next session: recheck that hold.

**2026-11-29 (fixes-nit, boundary check):** ingest found nothing new; the only triaged fixes-nit item is B-1096 (move the print sheets into a shared print folder), still held: med-intervals is `planned`, not landed, and its hot files cover `apps/web/app/routes/app/groups/medications/`. No wave 8 written; rotated idle. Next session: recheck that hold.
