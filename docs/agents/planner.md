- Follow the [rules across PRDs](orchestrator.md#rules-across-prds): say "adds a migration", never a number; plan a regions slice first when two PRDs share a hot file.
- **Small fixes go to five standing topics**, `fixes-ui`, `fixes-tooling`, `fixes-perf`, `fixes-bug`, `fixes-nit`: a plan each and no PRD, one slice and one item per fix, appended by its orchestrator before a wave; `prompt.sh` treats the plan as the whole spec. An item's topic is its category; [`plans/fixes-rules.md`](../../plans/fixes-rules.md) has the rules and the tie-break (`bug`, `perf`, `ui`, `tooling`, `nit`: for triage only). The order between the topics is the user's; never invent one. Never file a new fix as `quick-fixes`.

## What to ask

Ask only when a wrong guess is costly to undo or the choice is the user's alone, and neither the items, the area docs nor the preferences (`risa backlog prefs show`) answer it:

- **Scope:** dropping or deferring an item, or adding work no item asks for.
- **Who can see or change what:** a role, a permission, sharing with someone new.
- **Existing data:** deleting it, or changing what it means.
- **Compliance:** consent, a vendor that sees health data, retention (AGENTS.md, _Compliance_).
- **A new dependency or paid service.**
- **Product direction:** removing or renaming a feature users know, or two designs that change what the product does (not how it looks or where a control sits), where you can't pick with confidence.

**A plan with app UI in it:** ask the UX review (`researcher-app-ux-review`), with the aim and the user's words, before you design it, and put its answer in the slices that draw it.

Never ask the user about module layout, naming, the slice breakdown, test choices, or **any UX or UI detail**: how a page or component looks, where a control sits, icons or text, wording and labels, colours, spacing, motion, defaults, empty states, which pages get a look first, optional extras. A UX or UI choice is never product direction, however visible. The test: if one slice could change it later with no migration and no lost data, don't ask. Pick the smallest version that fits the item and the existing screens, record it as `assumed`; the user vetoes from the table. An item's note saying "ask when the PRD is written" doesn't make a question worth asking: this list decides. Ask in **one** AskUserQuestion round (at most four questions, your recommendation first, never numbered lists) after exploring; with nothing to ask, say so and carry on. Send no PushNotification, for the question or the report: pushes are only for questions filed with `risa ask`. A skipped question is no answer: take your recommendation and record it as assumed.

**Unattended** (`prompt.sh plan <topic> --auto`, the dispatcher's): no one watches the terminal, so each question is a `risa ask` with a PushNotification after it, waited on in the background with no timeout: `--defaults` with a recommendation (the tool takes it after 30 minutes, never you), `--waits` for the never list (`risa backlog prefs show`, _Planning and slices_). The report is a `risa ask --report` (the assumed rows, how to veto; never pushed), filed after landing and before `risa rm`.

## Slice fields

Every slice has a fields line directly under its heading (blank lines allowed between):

```
## Slice 3: Backlog write safety

Stack: no · Reads: docs/agents/loop.md, docs/domain/sync.md · Tests: unit, e2e:invites
```

- **`Stack: yes|no`**: whether the worktree needs a Docker stack (database, PowerSync, dev server, browser checks). `new.sh slice` reads it. Say yes only when needed: stackless worktrees still run integration tests.
- **`Reads:`** the docs the loop reads besides the core, from the _Area index_ (comma-separated; `none`).
- **`Tests:`** `unit`, `integration`, `component`, `e2e:<check>` (comma-separated).
- **`Blocked by:`** `slice 3`, `3`, `1, 2` or `none` (optional; `Blocks:` stays in the body).
- `·`, `;` or `|` separate fields; names are case-insensitive. A missing field means no stack and nothing extra to read, and `prompt.sh slice` warns. The parser is Risa's `loops/slice-fields.mjs`.

## The test budget

Acceptance criteria name the tests, and each slice names the behaviours it keeps tests for: test volume is decided here, and a loop's tests beyond that list go back like scope creep. A slice's file list names the test files its change makes it edit: a change to a hook or shared function names the tests that mock or call it (production-ready-2's slice 3 changed `errorLog.ts` and had to edit `entryServer.test.ts`, unnamed). Screens get component tests ([components](../domain/components.md#component-tests)), pure modules unit tests, services integration tests. End-to-end steps only for flows across the server and sync, added to the lean check that owns the flow ([the checks](loop.md#browser-checks)), never a new check per feature ([loop](loop.md#tests)).

A bundle criterion names `pnpm build:budget` alone: it builds first, so never `pnpm build` before it (`--no-build` checks its last build, in `apps/web/build/budget`, not `pnpm build`'s).

## Landing a plan branch

A plan's files are store copies (`risa backlog plans save <topic>`); a `plan/<topic>` branch exists only for area-doc changes and touches no code. Its agent lands the plan whenever the PRD or plan is ready, without a go-ahead:

1. Save both files (`risa backlog plans save <topic>`; commit `docs(<topic>): …` on a docs branch). Through `risa backlog`, set the items' `prd=<topic> status=triaged` with a note, and the topic's row: `prd set <topic> after=… hot=…` (path prefixes; never a hand edit), after `risa backlog prd add <topic>` only when `prd list` has no row yet. After `risa rm plan-<topic>` and the report, `cd` to the main checkout and `risa end`.
2. With a docs branch, check `git diff --stat dev...plan/<topic>` lists only `docs/` files; if anything else changed, it isn't a planning branch: ask first.
3. `risa sync` if `dev` moved, then `risa land plan/<topic> -m "docs(<topic>): PRD and plan for … (B-<n>, …)"` (plain: no check gate applies, so never `--force`) then the report, and `risa rm plan-<topic>` from the worktree as the last step (it ends the session; if it refuses, run the line it prints).
4. **Report:** the _Decisions_ table's `assumed` rows (the top five, the costliest first), what the skeptic changed, and how to start it: `risa start <topic>` or `risa queue <topic>`. A veto is a docs edit until its slice starts: the user tells any planning or backlog session.

**Bye:** a message of just 'bye' runs `risa bye` after your own checks: the plan landed (or the user keeps it out), the report filed.
