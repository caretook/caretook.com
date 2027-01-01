- **Waiting on another PRD:** ask its orchestrator (ListAgents, SendMessage) to message you when it lands in `dev`; watch `pnpm log dev` or `risa backlog list` in the background; then `risa sync --force`. **Unsure, or a choice past your topic:** ask the backlog session (SendMessage).
- **Run-through sessions never ask in the terminal:** `risa ask` (a question, or a report at each landing). A fresh [skeptic](machinery.md#the-skeptic) reads each question first. A recommended one takes `--defaults` (the tool takes it after 30 minutes) or `--waits` (never list (`risa backlog prefs show`, _Planning and slices_)). Then `risa ask --wait <id>` in the background; carry on. **No session sends a push** (a hook refuses it): risa-console rings the phone.

## Branches and protection

- `main` (live) and `staging` change only by PR merge on GitHub (`staging` from an `rc/*` candidate, `main` from `staging`). `dev` takes landings, `risa backlog` commits and small direct changes; `prd/<topic>` its slices' merges and `dev` syncs; others their session's commits.
- **Hooks** (`.githooks/`; `pnpm hooks:install`, run by `new.sh`, sets `core.hooksPath`): on `main` and `staging`, no commits, merges or pushes, and no local moves but a fast-forward to `origin`'s copy (`git fetch && git branch -f main origin/main`). The dev keeper overrides with `CARETOOK_ALLOW_PROTECTED=1`; agents never set it. `commit-msg` checks Conventional Commits on every branch.
- `risa sync`, `risa land` and `risa backlog` write their own commit subjects; backlog writes don't push `dev`.

## Running a wave

At every wave boundary: `risa backlog ingest`, `doctor` and `list`; propose new items for your topic ([backlog](backlog.md)), each a later wave's slice; a running slice's scope never changes.

1. A slice is **ready** when every slice it's blocked by is merged into `prd/<topic>`. Start only what the user (or landing mode) allows; `claim` its items.
2. `risa slice <topic> <n>` for each.
3. Spawn one background agent per slice (no `isolation: worktree`: it is one) with `risa prompt slice <topic> <n>`, plus what the plan doesn't say. Ask for no extra run of a file it edits: its slice check runs those, whatever `Check:` names.
4. On each hand-off, mark it, then review `git diff prd/<topic>...slice/<topic>/<n>`, the hand-off, the acceptance criteria.
5. Merge **in plan order** in your worktree: `git merge --no-ff -m "feat(<topic>): <what it adds> (slice <n>, B-<n>)" slice/<topic>/<n>`. Resolve shared-file conflicts. No local quick check; after the last merge, the `staticText` test ([landing](landing.md)).
6. Record the merge SHA, `risa backlog done B-<n>`; start what it unblocked. **The slice keeps its worktree and branch** until the wave is green; then `risa rm <topic>-<n>`.
7. **The wave's run:** `risa ci run <tier> --wait` in the background, at the proposed tier unless you have reason. On `file` or `brake`, `risa ci blame` (0 all dev's, 2 some the branch's, 5 unknown), then SendMessage each of the branch's failures to its slice's agent, with the tests and run link. One no slice explains gets a fresh fix agent in a slice's worktree. Merge the fix again.
8. **No rotation while a run is out or a fix is in flight** (`rotate` refuses only the run). **Land the wave** when it's green; don't wait for the whole PRD.

- **Stalls:** `risa watch <topic> --wait` runs in the background through a wave (rerun on exit); `--mark <n>` before acting. `nudge`: SendMessage. `restart` (once): TaskStop, wait for `stopped`, then a `--continue` agent in that worktree. `skeptic`: a fresh agent on `prompt skeptic stall`, recorded `--kind stall --slice <n>` (`--waits`: only ask); then restart, `left` or `asked`.

## Landing a wave

1. **Sync and check** in your worktree: `risa sync` (`--force` if land refuses; resolve conflicts; regenerate a migration if `dev` gained one; `datastore:reset`), `risa serve --restart`, then the browser checks: what `risa browser --changed --base dev` names, once (never `--suite` unless the user asks). Then recheck the synced tip at the tier `risa ci gate prd/<topic> --tier <t> --base dev --peek` names (none for docs and tooling).
2. **Open the PR** as soon as it's green: `risa pr <topic>` (pushes `dev` fast-forward only, then the branch; opens or updates the PR into `dev`). Rerun it after each push.
3. **Report:** show the user `risa ready`, the checks you ran, things to try by hand.
4. **Codex review, for a change with a CI tier** (`.github/workflows/` too; none for docs, role docs, a Risa pin or tooling at tier none; the code review came before the tests, as your prompt says), while the user tries it: `risa review <topic> --wait` in the background (exits 0 clean, 1 findings, 2 waiting or stale, 3 no PR, 4 out of credits, 75 timeout). Verify each finding, then **push it to the backlog**: a real one becomes an item (`risa backlog add bug … --prd <topic> --status triaged --note …`) or a `note` on one; only a critical, breaking one goes to a fix agent. Before declining one, run a land skeptic (`--action "decline <thread>"`): quote its `go` in the reply; a `no` makes it an item. **Reply on every thread** (`Tracked as B-<n>: …`, the fixing commit, or why you decline), `--resolve <threadId>` each declined or current one (an outdated one stops blocking once Codex's state on the head says `has_unresolved_findings: false`), then `--again`. After about three rounds or a 75: ask the user. **Out of credits** (4): land `--no-review` as the landing mode allows; say so in the report. **A clean verdict carries over a dev sync** when every commit since is a plain merge of `dev`, the PR's diff is unchanged and `dev` changed none of its files; else it's stale.
5. **Wait for the user.** Changes go back to a loop, repeat from step 1.
6. **Land on their word only:** `risa land <topic> --tier <t> -m "feat(<topic>): <what the wave adds> (B-<n>, …)"`. On top of the sync and doc-budget refusals, it needs the PR open with the local tip as its head and its reviews clean (the code review's `go`, and Codex's where step 4 has one; none for ordinary docs or a Risa pin alone; `--no-review` skips it), then [the gate](landing.md). It merges on GitHub pinned to that head, then dev-syncs the main checkout. If `dev` moved only in other files, it typechecks the merge and lands unsynced ([machinery](machinery.md#landing-reports)). `--local` is the user's-word fallback: no PR or Codex, same gate. Plan branches merge locally, ungated. A code landing writes a [`to-test/` file](machinery.md#landing-reports).
7. **Fold the docs** (`risa doc landing`, _Docs at landing_); land's notice tells other orchestrators to sync at their next boundary. Then drain, rotate.

- A go-ahead covers one landing, unless the landing mode covers more. Never land on your own judgement, or another PRD's.
- **`--force` and `--no-review`** need a fresh land skeptic's `go` for this tip and action (`--skeptic <id>`) or the user's word (`--by-user`). A `no`: fix it or ask. On a brake or an unsynced tip, `--force` needs `--by-user`; so does a skeptic's `--force` when dev's brake state can't be read (GitHub, the origin/dev fetch, the board).
- **Staging takes a candidate:** `risa ci candidate cut`, then `risa ci promote` (refuses a failing tip). Agents merge one no other way; the user's hand merge overrides. **Main:** only `risa ci release` writes `release-gate`.
- **In-flight status** stays in your plan; loops never edit AGENTS.md or `docs/`. A done PRD's decisions go to the area docs; mark it done.

## Rules across PRDs

Caretook's specifics:

- **Migrations:** a loop generates what's next on its base. When a sync brings another PRD's migration, keep `dev`'s, regenerate yours on top (`pnpm datastore:generate`), reread its SQL order. One pending migration per PRD if you can.
- **Seeds:** `timelineEntries.ts` ids follow position, so append, or give a feature its own seed file and ids.
- **Registries are composed from area parts.** Add a route, URL, error, permission, table or procedure to your area's part (create it if missing): `routes/…/<area>/routes.ts`, `lib/<area>/urls.ts`, `errors/<area>.ts`, `permissions/<area>.ts`, `db/schema/<area>/`, `domain/<area>/`, `packages/api/src/<area>/`, and its rule in `scripts/project/check-areas.d/<area>`. The top indexes change only for a new area. Areas are the `docs/domain/` names plus `core` ([layout](../layout.md)).
- **Additive edits to the registries still shared:** the `services/`, `models/` and `seeds/` indexes, `sync-config.yaml`, the device schema, the `sync.ts` upload switch, `KIND_META` and `GROUP_SECTIONS`. Append to the group; never reorder or reformat. Those in `.gitattributes` merge by union, which can revive a removed entry: read the file after merging a removal.
- **Hot files:** when two PRDs will change one screen, a small slice first splits it into regions or components and lands before both.
