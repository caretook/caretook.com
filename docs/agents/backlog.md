Standing priorities:

1. Write the PRDs the table marks "to write" (`risa plan <topic>`), then run them.
2. Tests: cover every role against every table.
3. Hosting: go live by working through [`ops/runbook.md`](../../ops/runbook.md) with the user, staging first.
4. After invites: the launch work in [notifications](../domain/notifications.md); then Capacitor (bearer storage, `VITE_API_ORIGIN`).

Everything planned (bugs, changes, features, big plans, questions) lives in the inbox store (`risa.json`'s `inbox`, `planning: true`), not in git: two files there, plus the PRDs and plans (`risa doc inbox`).

## The two files

- **The inbox (`<store>/<name>.md`) is the user's.** Plain bullets under `##` headings (Bugs, Changes, Features, Big plans, Questions; the heading sets the type), with indented lines for details. No ids or fields.
- **`<store>/backlog.md` is the tracker** that agents keep and the user reviews: one item per bullet, with id `B-<n>`, type, status, `prd` (its topic), `owner` (the branch that claimed it), `commit` and notes, and a summary table at the top.
- **The PRD table** at its top is the registry: `PRD`, `Flags` (`hold`: waits on the user; `done`; `standing`: never finishes; `alone`: nothing beside it; `design-fable`: its planner, plan pass and code reviews run on Fable; `plan-skeptic-fable`, `code-skeptic-fable`, `skeptic-fable`: that skeptic (or both) on Fable, else Opus; or `—`; `standing` and `hold` are separate: a standing topic is dispatchable while it has waiting items, and is on hold only when it carries `hold`, the user's brake), `After` (topics), `Hot files` (path prefixes) and `Doc and notes`. **Row order is the priority.** Edit it only with `risa backlog prd add|set|move` (`set flags+=hold`/`flags-=hold` keep the other flags; `flags=` replaces them) (one store commit each; `migrate` converted the old prose table once). `risa backlog prd list [--json]` gives each topic's state, worked out, never stored: `done` or `hold` from the flag, `running` when a `prd/<topic>` worktree exists, a `standing` topic `planned` with triaged items and `idle` without, else `planned` when its plan is in the store and `to-write` when not. `doctor` reports an unknown `After` topic, a cycle, waiting items with no row or a done row, an unknown flag.
- `risa backlog archive [B-<n>…]` moves landed, staging, live and dropped items (all, or the ids named; one unfinished id refuses the call) to `<store>/backlog-archive.md`. **`risa tidy --yes` owns this cleanup:** dropped items always, finished ones once their topic has no `prd/` worktree. `show` and `list --all` read it, `set` and `note --archived` change an archived item in place (it stays archived), and ids are never reused.

## Ingest and triage

- **Ingest links them.** `risa backlog ingest` files every untagged inbox bullet as an item (status `inbox`) and appends its id to the bullet: `- Login link can be clicked twice (B-1)`. Beyond tags, agents add, reword, move or remove a line only through `risa backlog inbox add|edit|move|remove`, on the user's word. Editing or deleting a filed bullet doesn't change its item: say so in a new bullet, or change the tracker.
- **When:** orchestrators at every wave boundary (with `doctor`, then rereading the list); the user whenever they like. Nothing ingests on its own, so a half-typed bullet is never filed.
- **Agents propose, the user reviews.** An orchestrator or planning agent sets a new item's PRD (`set B-<n> prd=<topic> status=triaged`) with a `note` saying why; the user checks the summary table. A small fix goes to `prd=fixes-<cat>` by the category rule in [`plans/fixes-rules.md`](../../plans/fixes-rules.md), never `quick-fixes`.

## Statuses

inbox → triaged (has a PRD) → in-progress (claimed) → ready → landed → staging → live, or dropped.

- `claim B-<n>` takes an item for your branch; **the first claim wins**, and others get an error (`--force` overrides).
- `done B-<n>` (the orchestrator, after merging the slice into `prd/<topic>`) records the commit and sets ready.
- From then on the status is **worked out from git**: landed once `dev` contains the commit, staging and live once `origin/staging` and `origin/main` do. `list` shows it; `refresh` fetches and writes it. Every write recomputes it from local refs.

## Writing

`risa backlog` (Risa's `backlog/`) runs from any worktree. Each write takes a lock, fetches the store, edits its copy and makes one store commit, so the lists are live for everyone without merges and no trunk commit or pickup follows. The header of Risa's `backlog/backlog.mjs` lists the commands and is the source for these rules.

- **Who writes:** the user (the inbox, and anything in the tracker), orchestrators, planning agents and loops. Others write too, so agents change the tracker only through `risa backlog`, which rereads it under the lock, never by writing back a copy read earlier. Agents may commit backlog changes without asking.
- **Never in git.** No branch holds the inbox or the tracker; a worktree's `plans/<topic>-*.md` are git-ignored store copies (`risa backlog plans pull|save`). Read with `risa backlog list` and `inbox`.
- **The inbox commands:** `inbox add <type> <text…> [--details …] [--anyway]`, `inbox edit <words…> --to <text> [--details …]`, `inbox move <words…> <type>` and `inbox remove <words…>` change the store's inbox file, one store commit each. `inbox add` stops on a look-alike (exit 3); `inbox edit`, `move` and `remove` refuse a filed bullet (`move` names the `set B-<n> type=…` line). Plain `inbox` lists unfiled bullets; `ingest` files the store's new lines and drops each from the store once it is on origin's trunk.
- **Writes commit only what they changed:** the tracker, the archive, or the inbox (`ingest`; `archive`'s removals).
- **Several ids, one commit:** `set`, `note`, `claim`, `release` and `done` take several ids (`set B-1 B-2 prd=x status=triaged`; `note B-1 B-2 <text>`, where ids after the first need the `B-` prefix). The subject names them, shortened past three (`B-1, B-2, B-3 +2: note`). `claim` is all-or-nothing: if any id is another branch's, nothing is claimed and the error names it.
- **Trailers:** a backlog commit on the trunk (a `risa backlog commit` of hand edits, the quarantine list) ends with `Backlog-Tool: <command>` and `Backlog-Ids: …`, and nothing else adds them; a trunk write may amend dev's HEAD under the rules in `backlog/amend.mjs` (store writes never do).
- **Look-alikes:** `risa backlog similar <text…>` lists open and archived items sharing most content words (no model). `add` prints them and files nothing (exit 3): note the existing item, or rerun with `--anyway`. `ingest` always files the user's line and notes its look-alikes on the new item.
- `risa backlog doctor [--fix]` finds mis-tags, duplicate ids, stale statuses and summary drift (`--fix`: statuses and the summary only).
- `pnpm log` hides backlog commits (`chore(backlog)`) when you read history.
