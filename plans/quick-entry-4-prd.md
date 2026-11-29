# PRD: What you can tell Jot

Topic `quick-entry-4`. Backlog item B-896 (Quick entry cheat sheet and vocabulary pages, linked from quick entry and onboarding). The rest of what `quick-entry-3`'s _The whole plan_ gave this topic (acting on existing things, B-1042) is in `quick-entry-find`, on hold on the user's word, and nothing here needs it.

## Decisions

Costliest to change first.

| Decision                                                                                                                                                                                                                                                                | Why                                                                                                                                                                                           | Source  | Cost to change later           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------ |
| The pages are planned now and cover what the parser reads today, without waiting for the held commands (`quick-entry-find`). Their words come from the parser's own tables, and a test fails when a page name, kind or word role is added without the pages covering it | B-896 says "just before launch, once the parser settles"; its row is not on hold and its one remaining dependency is done; the tables keep it current when the held commands land             | assumed | low: hold the row              |
| "help" and "what can I say" typed into Jot open the cheat sheet (a command, like "go to meds"), and "go to cheat sheet" and "go to words" open the pages. No separate help card with the list in it                                                                     | the user picked help into the quick entry plan (2026-11-28); the existing command card already does it; the hold names find, go to a record, undo/fix and acting on existing things, not this | assumed | low: rows in the command table |
| Two pages inside the care group, for every member of it: the cheat sheet (examples by kind) and the words, as two tabs under one "What you can tell Jot" heading                                                                                                        | B-896 asks for two pages; signed-in pages read no health data here and work offline                                                                                                           | assumed | low                            |
| The easy roles may open both pages (two paths on their allow-list)                                                                                                                                                                                                      | Easy helpers have the same box; the pages hold no care data and change nothing                                                                                                                | assumed | low: two paths                 |
| Examples use fixed fictional names ("Dr Lee", "metformin"), not the group's own                                                                                                                                                                                         | the tips already do the group's own four; a page of them adds a device read                                                                                                                   | assumed | low                            |
| The box shows a quiet "What can I say?" link while it is empty, and the tips panel carries the same link                                                                                                                                                                | shown while typing, a tap would drop the line; the tips panel covers the line under the box on a person's first focuses                                                                       | assumed | low                            |
| Onboarding's link is on setup's last page, beside Next, for the person setting the group up; invited members' onboarding (B-901) can add the same link when `onboarding-3` is planned                                                                                   | B-896: "the cheat sheet's slice adds its own link from onboarding"; the user said onboarding-3 doesn't wait for this                                                                          | assumed | low                            |
| Only what helps a person type is listed: kinds and their prefixes, vitals and units, dose words, symptom words, the vocabulary, times, repeats, pages and new-tab wording. Filler, negation helpers and typo matching are not                                           | they change how a line reads, but nobody types them on purpose                                                                                                                                | assumed | low                            |
| No new dependency, migration, API or sync change; English only                                                                                                                                                                                                          | the parser is English only (B-378 has the Spanish)                                                                                                                                            | assumed | low                            |

No question was asked: every choice is undoable in one slice, with no data behind it.

**The skeptic (2026-11-29): go.** It added: pass and unit examples in slice 1's test; the help phrases in the domain's frozen export list; the link closing the sheet on the cheat sheet itself. Declined: nothing.

## Problem

Jot reads a lot (vitals with or without units, doses, med times, symptoms, events with a provider, todos that repeat, times, commands), and nothing shows it. A caretaker learns the four example lines in the tips panel, which goes away for good after three focuses or one tap, and guesses the rest.

## Solution

- A **cheat sheet** page: example lines by kind, each with what it does, plus times, several at once, and commands.
- A **words** page: every word and unit Jot knows, grouped by what it does.
- Both a tap away from the box, a typed "help" away, and shown at the end of setup. Neither can drift from the parser: one is tested line by line through it, the other is built from its tables.

## User stories

1. As a caretaker, I want example lines for each kind of thing I log, so that I can copy the shape. (B-896)
2. As a caretaker, I want examples of times, units and several things in one line, so that I log a whole visit at once. (B-896)
3. As a caretaker, I want the list of words and units Jot knows, so that I stop guessing. (B-896)
4. As a caretaker with Jot open, I want a link to both from the box, so that I find them when I'm stuck. (B-896)
5. As an Easy helper, I want the same link to work, so that the easy box isn't a dead end. (B-896)
6. As a caretaker, I want to type "help" or "what can I say", so that I needn't find the link. (B-896)
7. As someone setting up a care group, I want to be pointed at the cheat sheet, so that I start out knowing it. (B-896)
8. As a developer adding a word, kind or page to the parser, I want a test to fail until the pages cover it, so that they never go stale. (B-896)

## Implementation decisions

- **The guide** is a pure, client-safe module beside the parser. It exports two values, and no page holds its own list:
  - the **cheat sheet**: an ordered list of sections (`id`, `title`, `examples`), each example a `line` and a short `says`. Every kind has a section (a record over the kinds, so a new kind fails typecheck), then times, several at once, and commands. An example also carries what it should read as (`reads`: the kinds its parts lead with, or a command), for the test.
  - the **words**: an ordered list of groups (`id`, `title`, `words`), computed from the parser's tables: kind prefixes and words, vitals (by vital), units (by measure), dose words (given, skipped, refused), symptom words, the vocabulary by role (a record over the roles, so a new role fails typecheck), pages by page, new-tab wording. Times and repeats have no word table and are examples only.
  - Symptom words are stems in the parser ("dizz"); the guide maps each stem to a whole word ("dizzy") by a record over the stems, so a new stem fails typecheck.
- **The parser** exports the constants the guide reads, from their own modules, unchanged.
- **The pages:** a layout-free pair of routes under one path of the group, sharing a header with a back link and `TabNav`; each section is a `Card` with a plain list. No loader, no device read. URLs come from `appUrls`.
- **The link:** one component, used by the box and the tips panel.
- **The command:** help is a page command. Two page keys (cheat sheet, words) join the page table, and a whole line matching the help phrases opens the cheat sheet. It is read where commands are read, before the split, so it never reaches the runner or recent lines.

## Testing decisions

- The guide: unit, through the real parser (`quickEntryCopy.test.ts` is the prior art): each example reads as it says; each listed word is in its table and each table row is listed.
- The pages, the link, the command and setup's link: component tests, asserting structure and the guide's exported values, never retyped wording.
- No end-to-end step: nothing crosses the server or sync.

## Out of scope

- Find, switch, call, go to a record, undo and fix, acting on existing things (`quick-entry-find`, held).
- Public marketing pages of the same lists; printing; Spanish (B-378).
- Invited members' onboarding (B-901, `onboarding-3`).
- Changing how any line reads.

## Notes

- The tips panel is hidden from screen readers; the box's description covers it. Its link is real, outside the hidden part.
- The setup pages belong to `code-health-10`, which is running: the row comes after it.
