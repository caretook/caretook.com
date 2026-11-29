# Plan: The care booklet on the marketing site

> Source PRD: [`plans/marketing-4-prd.md`](marketing-4-prd.md). User-story numbers (US) refer to it. Item B-1035. Topic `marketing-4`.

## Status

_From the user:_ none yet.

**Landing mode: run everything through** (started run-through by the dispatcher). Codex reviews the PR; land each green wave without asking.

Wave 1 (slices 1 to 3) started 2026-11-29: worktrees `.loops/marketing-4-<n>` made, one background agent each; all three merged; components green on 6935597d (run 46249148837; first run failed only on Prettier in this plan); slice worktrees removed; dev synced (7d2adedf9); integration recheck and `marketing` browser check running, then PR and Codex review, agents on sonnet (plan's `Model: sonnet`). Backlog: B-1035 only; nothing new for this topic.

| Slice | Wave | State  | Merge into `prd/marketing-4` (slice commits) |
| ----- | ---- | ------ | -------------------------------------------- |
| 1     | 1    | merged | b286bb120 (d371853c0)                        |
| 2     | 1    | merged | fad89cc73 (b1673e223)                        |
| 3     | 1    | merged | fea797cbf (b86556ddb)                        |

## Architectural decisions

- Web build only; every edit is a content module under `apps/web/app/routes/marketing/` and its test. No component, route, icon, look or dependency change.
- **The copy below is the user's approved text: use it word for word.** Tests check structure, never wording.
- The claims rule (marketing.md): only what ships. Read-back is the weekly medication chart only (`log_past_doses`); nothing about todo or write-in sheets.
- Nobody edits `site/claims.test.ts`.

## How to run this plan

- **Wave 1** (slices 1 to 3, at once): features, home, FAQ. Each owns one content module and its own test file; they share none.
- The `marketing` browser check runs once, by the orchestrator at landing, with `RISA_BROWSER_SLOTS=4`; no slice runs it.
- At landing the orchestrator updates marketing.md's _Features page_ line (the booklet block is fourth, after easy mode).

## Slice 1: Features: the care booklet block

Stack: no · Reads: docs/domain/marketing.md, docs/domain/booklet.md, docs/domain/connectors.md · Tests: unit · Blocked by: none · Check: apps/web/app/routes/marketing/features/content.test.ts · Model: sonnet

US 1, 2, 5.

**Build**

- `features/content.ts` `content.showcases`: replace the `printouts` block with a `booklet` block (icon `print`, no image) and move it to fourth, right after `easy-mode`:
  - heading: "A care booklet, for anyone who'd rather use paper"
  - paragraphs: "Not everyone helping wants an app. Print a care booklet for the bedside, the fridge or a binder, and anyone can follow it with a pen." · "Tick the pages you want and print just those, like this week's medication chart, or the whole booklet. Each page shows the day it was printed." · "Connect your own Claude or ChatGPT and the paper comes back in: photograph a filled-in weekly medication chart, and your assistant logs its doses from the last two weeks, adding only what isn't logged yet and telling you about any that don't match."
  - points: "The profile: birthday, code status, allergies, conditions and a note for helpers" · "The medication list, and a weekly bedside chart with a box for each dose" · "An emergency sheet: code status, who to call, insurance and the care team" · "Providers, care team contacts, and the todos, with blank lines to write new ones"
- The `assistants` block's `points`: add "Reads a photo of the printed weekly medication chart and logs its doses, never changing one already recorded".
- `content.meta.description`: "What's in Caretook, the free shared care journal: a timeline, logging in seconds, an easy mode, a printable care booklet, notes written together, medications, todos, providers and sharing." (188 characters).

**Acceptance**

- [ ] `features/content.test.ts`: the first four block ids are `timeline`, `quick-entry`, `easy-mode`, `booklet`; the "every part that exists" list has `booklet` in place of `printouts`; the printouts test becomes: the booklet block has four points, a known icon, and names no unshipped sheet (`/as-needed|visit notes|timeline sheet/i` absent); the description is 70 to 200 characters. No wording asserted.

**Blocks:** none.

## Slice 2: Home: a paper card and step

Stack: no · Reads: docs/domain/marketing.md, docs/domain/booklet.md · Tests: unit · Blocked by: none · Check: apps/web/app/routes/marketing/home/content.test.ts · Model: sonnet

US 3, 5.

**Build**

- `home/content.ts` `homeContent.helps.items`: append `{ icon: "print", title: "On paper, too", body: "Print a care booklet for anyone who'd rather use a pen: medications, a weekly dose chart, contacts and todos. Connect your own AI assistant, and a photo of the marked chart logs those doses for you." }`.
- `homeContent.steps.items[2]`: title "Log from a phone, or on paper", body "Add a note, a reading or a dose in seconds, even with no signal: it syncs when you're back online. Or print the care booklet and mark doses by hand."
- The hero is unchanged.

**Acceptance**

- [ ] `home/content.test.ts`: the helps list has five items, one with the `print` icon; the steps list still has three, each with a title and body. Existing checks pass. No wording asserted.

**Blocks:** none.

## Slice 3: FAQ: for someone who doesn't use apps

Stack: no · Reads: docs/domain/marketing.md, docs/domain/booklet.md, docs/domain/connectors.md · Tests: unit · Blocked by: none · Check: apps/web/app/routes/marketing/faq/content.test.ts · Model: sonnet

US 4, 5.

**Build**

- `faq/content.ts` `content.groups` (`getting-started`): insert after "Who is Caretook for?":
  - question: "Does Caretook work for someone who doesn't use apps?"
  - answer: "Yes. Easy mode keeps the app simple for anyone who finds apps hard. For anyone who'd rather not use one at all, any member can print a care booklet: the profile, the medications, a weekly dose chart to mark by hand, contacts and todos." · "If an owner turns on assistants and a member connects their own Claude or ChatGPT, it can read a photo of a filled-in weekly medication chart and log those doses in Caretook, adding only what isn't there yet. What it reads goes to the AI vendor that member chose."

**Acceptance**

- [ ] `faq/content.test.ts`: `getting-started` has one more item than before, placed right after the "Who is Caretook for?" question (found by that question, not by index); the shape and JSON-LD tests pass with it. No wording asserted beyond finding the anchor question.

**Blocks:** none.
