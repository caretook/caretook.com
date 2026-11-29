# PRD: The care booklet on the marketing site

Topic `marketing-4`. Item B-1035. After `care-booklet` (landed).

## Decisions

| Decision                                                                                                                                                                                                                   | Why                                                                                                  | Source                       | Cost to change later    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------- | ----------------------- |
| Features page: the "Sheets to print" block becomes the care booklet block, moved to right after easy mode, with the approved copy; the assistants block gains a weekly-chart point; the meta description names the booklet | the item's words; one block per feature                                                              | asked: as recommended (a482) | low: one content module |
| Home: a fifth "What Caretook helps with" card ("On paper, too") and step 3 of "How it works" reworded for paper; the hero stays                                                                                            | "how-it-works" in the item is home's steps section; the hero lead is held to 25 words by marketing-3 | asked: as recommended (a483) | low: one content module |
| FAQ: a new "Getting started" question for someone who doesn't use apps                                                                                                                                                     | the booklet fits "Who is Caretook for?"                                                              | asked: as recommended (a481) | low: one content module |
| Two-way claims name only the weekly medication chart                                                                                                                                                                       | todo and write-in read-back (B-1026, B-1034) are unshipped, in `care-booklet-2`; the claims rule     | assumed                      | low                     |
| The copy is the user's approved text, word for word; tests check structure only                                                                                                                                            | the user asked to approve each change; no word-for-word copy tests                                   | preference                   | low                     |
| The features block keeps no screenshot (its printer icon shows large)                                                                                                                                                      | screenshots wait on B-40                                                                             | assumed                      | low                     |
| The block's id becomes `booklet` (its jump-link hash)                                                                                                                                                                      | the block is now the booklet                                                                         | assumed                      | low: an id and a test   |

## Problem

The marketing site lists three printable sheets, but the app now prints a whole care booklet (any member, pages picked by a checklist), and a member's own AI assistant can read a photo of the marked weekly medication chart back into Caretook. Families with someone who prefers pen and paper don't learn that Caretook is built for them too.

## Solution

Say it where a visitor looks: the features page's booklet block, a card and a step on home, and an FAQ answer. Each says only what ships today: the booklet's pages, printing just the pages you pick, and the weekly chart's photo read-back through a connected assistant (owner-enabled, adding only what isn't logged, never changing a recorded dose).

## User stories

1. As a visitor caring for someone who prefers paper, I want the features page to show the care booklet and what's in it, so that I know Caretook works without a phone at the bedside.
2. As a visitor, I want to learn that a photo of the marked weekly chart can be logged back in by my own assistant, so that paper and the app stay in step.
3. As a visitor skimming home, I want a card and a step that mention paper, so that I see it without opening the features page.
4. As a visitor with a question, I want the FAQ to answer whether Caretook works for someone who doesn't use apps, so that I needn't write in.
5. As the user, I want the site to say only what has shipped, so that no promise outruns the app.

## Implementation decisions

- **Copy only:** the features, home and FAQ content modules change; no section component, layout, route, icon or look change (the `print` icon exists).
- **Features:** the `printouts` showcase becomes `booklet`, placed fourth (after `timeline`, `quick-entry`, `easy-mode`), with paragraphs and points from the approved copy; the `assistants` showcase gains one point; the meta description stays 70 to 200 characters.
- **Home:** `helps.items` gains a fifth item (icon `print`); `steps.items[2]` is reworded; still three steps.
- **FAQ:** one item in the `getting-started` group, after "Who is Caretook for?"; the JSON-LD follows from the same content.
- **Claims:** every claim checked against [booklet](../docs/domain/booklet.md) and [connectors](../docs/domain/connectors.md) (`log_past_doses`): the reach (14 days), the owner switch, adding only what isn't logged, conflicts raised, never changing a recorded dose; nothing about todo or write-in read-back.
- **Docs:** marketing.md's _Features page_ line names the booklet block's place.

## Testing decisions

- Content unit tests beside each module (prior art: `features/content.test.ts`, `home/content.test.ts`, `faq/content.test.ts`): structure only, never wording.
- Features: `booklet` is the fourth block, has paragraphs and points and a known icon; the old "names only the printouts that exist" test becomes one that the booklet's points name its pages and no unshipped sheet (the as-needed log, visit notes, the Timeline sheet).
- Home: five helps items, one with the `print` icon; still three steps.
- FAQ: the existing shape and JSON-LD tests cover the new item; one test that `getting-started` holds a question after "Who is Caretook for?".
- No browser check: no layout or route changes; the orchestrator's landing runs the `marketing` check once.

## Out of scope

- Todo-sheet and write-in read-back copy (B-1026, B-1034): when `care-booklet-2` ships, a follow-up topic.
- Screenshots of the booklet (B-40).
- The hero, the about page, the legal pages (the connector privacy sections already cover what an assistant reads).

## Notes

- The approval questions: a481 (FAQ), a482 (features), a483 (home), each filed `--waits` at the user's request on B-1035; all three answered "Approve as drafted" (2026-11-29). The plan carries the approved text word for word.
