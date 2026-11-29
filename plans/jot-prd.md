# PRD: Jot (jot)

Backlog: B-1083. Mockup (approved 2026-11-28, its colours wrong): https://claude.ai/artifact/J6AuvXYCmSfmxrPBrT5Bno. Colours come from the theme tokens (`primary`, `base-*`, `neutral`), never the mockup's hexes (the user, 2026-11-28).

## Decisions

| Decision                                                                                                                                                                                                          | Why                                                                                                                                     | Source             | Cost to change later                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------- |
| The full timeline drops its inline box at every width, not only phones                                                                                                                                            | the item: "the full-app timeline removes its inline quick entry box"; wide screens keep the header button and the keys                  | the item           | medium: the box comes back in one slice; box tests already run through a test seam |
| The timeline's box tests move to a test-only route module that renders the same `QuickEntryBox` above the timeline, not to the real window                                                                        | they test the box, which is one shared component; the window has its own tests; rewriting ~12 files to open a dialog first buys nothing | assumed            | low: tests only                                                                    |
| Marketing copy's "Jot" naming goes to `fixes-ui` as its own item, B-1121 (Name Jot in the marketing copy), run after jot lands                                                                                    | `marketing-4` is running and holds the features and home `content` files as hot files; one copy change isn't worth holding the topic    | assumed            | low: one copy edit                                                                 |
| The Jot circle shows wherever the tab bar shows on group routes, to every role (readers too)                                                                                                                      | the header button does so today: readers get the window with `READER_REFUSAL`, and their Go to commands work                            | assumed            | low: one condition                                                                 |
| Name "Jot" on every user-visible quick-entry surface: the window's title, the header button, the tab bar button, the box's hidden heading, the placeholder "Jot down what happened…", the repeating-event message | the item: "'Jot' everywhere users see quick entry"                                                                                      | the item           | low: copy                                                                          |
| Code names stay `quickEntry*` / `QuickEntry*`                                                                                                                                                                     | no user sees them; a rename touches ~100 files for nothing                                                                              | assumed            | low                                                                                |
| The window keeps the kit Sheet's title row ("Jot" and Close)                                                                                                                                                      | the dialog needs a name and a visible Close; "nothing else in the window" read as no extra hints or controls                            | assumed            | low: one prop                                                                      |
| Opening Jot (circle, header button, keys) focuses the box; the empty Today's "Add an entry" opens Jot                                                                                                             | the window "moves up above the keyboard": the keyboard comes up with it; "Add an entry" pointed at the removed box                      | assumed            | low                                                                                |
| A dismissed welcome card's focus goes to the "Timeline" heading (its existing fallback)                                                                                                                           | the box it focused is gone                                                                                                              | assumed            | low                                                                                |
| The current-section pill slides within each side and fades across the gap                                                                                                                                         | the item offers either; sliding within a side keeps today's motion where it can                                                         | assumed            | low                                                                                |
| The tab bar is 56px (`--tab-bar-bar` 3.5rem); the spacer and toasts clear the raised circle too                                                                                                                   | the item's sizes; nothing scrolls under the circle                                                                                      | the item / assumed | low                                                                                |
| The centred window is a `placement` option on the kit `Sheet`, used only by Jot                                                                                                                                   | the item: "the kit Sheet in a centred placement, not a new overlay"                                                                     | the item           | low                                                                                |
| Header Jot button: hidden below `sm`, kept from `sm`; it uses the Jot icon too                                                                                                                                    | the item; one icon for one job everywhere                                                                                               | the item / assumed | low                                                                                |
| Easy mode keeps its own box and gains no circle (it has no tab bar)                                                                                                                                               | the item: "easy mode keeps its box"                                                                                                     | the item           | —                                                                                  |

No question met the planner's _What to ask_ bar: the item names the scope (the timeline box goes, easy keeps its own), no role or data changes, no dependency.

## Problem

Quick entry is the fastest way to log care, but on a phone it hides behind a small header icon, and the full timeline carries a second copy of the box inline. Its name ("Quick entry") is a description, not a name people remember. The tab bar, the one control under every thumb, has no way to log.

## Solution

Quick entry becomes **Jot**. On phones, a raised round Jot button sits in the middle of the tab bar (Timeline and Providers on the left, Medications and Planner on the right). Tapping it opens a small centred window that starts one line tall, grows and shrinks with what's typed, and rides above the on-screen keyboard. Wide screens keep the header button and the `/` and Cmd/Ctrl+K keys, which open the same window. The full timeline no longer has its own inline box: Jot is the one way in. Easy mode keeps its large box.

## User stories

1. As a caretaker on a phone, I want a Jot button in the middle of the tab bar, so that logging is one thumb tap from any group screen.
2. As a caretaker, I want the feature called Jot wherever I see it (the window, its buttons, its placeholder "Jot down what happened…", its messages), so that I know it by one name.
3. As a caretaker on a phone, I want Jot to open as a small centred window that starts one line tall and grows as I type, so that it feels light and doesn't hide the screen.
4. As a caretaker on a phone, I want the window to sit above the on-screen keyboard, so that I can see what I type and the cards it makes.
5. As a caretaker, I want the same hints as today (examples when the empty box is focused; usual and recent under the sparkles button) and nothing else in the window, so that it stays quick.
6. As a caretaker on a phone, I want the header's quick entry icon gone, so that there's one Jot button, in the tab bar.
7. As a caretaker on a wide screen, I want to keep the header Jot button and the `/` and Cmd/Ctrl+K keys, so that nothing I use goes away.
8. As a caretaker, I want the full timeline without its own inline box once Jot ships, so that there's one way to jot, the same on every screen; "Add an entry" on an empty Today opens Jot.
9. As someone using easy mode, I want my big box to stay on the easy timeline, so that easy mode is unchanged.
10. As a caretaker, I want the tab bar more see-through, with the current section's pill moving within its side, so that the bar looks light and the raised circle reads as its own control.
11. As someone who reduces motion, I want the window's growing and the pill's move to happen at once, so that nothing animates.

## Implementation decisions

- **Name:** one constant set in the quick entry copy module: the window's title, the header and tab bar buttons' label ("Jot"), the box's hidden heading, the placeholder "Jot down what happened…". The parser's repeating-event message (client-safe schema) says "Jot can't make a repeating event…". Code names, the `[data-quick-entry]` hook and the `quick-entry` marketing section id stay.
- **Jot icon:** a new icon component beside the quick entry copy (imported by its own path, so the shell doesn't load the box), a custom inline SVG (a slanted pen above a wavy line; not lucide's Pencil), `currentColor` strokes, sized by class, `aria-hidden`. Used by the header button and the tab bar circle.
- **Tab bar:** still one `TabBar` over `GROUP_SECTIONS`, split in two halves around a centre gap: the first half of the sections left, the rest right (four today: two and two). The circle (68px, raised above the bar's top edge, its own shadow) is a button that calls `openQuickEntry`, `aria-haspopup="dialog"`, named "Jot", shown when the frame offers quick entry (`useOfferQuickEntry`'s condition, passed down from the frame). Light: a deep navy fill from the theme (`neutral`, or `primary` mixed toward black: tokens only); dark: white (`base-content`/`base-100` light end); a 1.5px inner ring 3px in and the icon (~40px) both `primary` (a lighter indigo on navy). The bar: 56px, glass about 40% surface in both themes, stronger blur. The pill: a `primary` pill per half that slides within its half (`transform`, `--motion`) and fades when the current section changes sides; none under reduced motion. The bar still hides with the keyboard. `--tab-bar-height` (the spacer, toasts) covers the circle's overhang.
- **Header button:** hidden below `sm`; from `sm` it stays, named "Jot", with the Jot icon. The keys still follow `useOfferQuickEntry`, which stays true on phones (the circle is the button there).
- **Centred window:** `Sheet` gains `placement: "full" | "center"` (default `"full"`, today's behaviour). `"center"`: at every width a centred card, inset from the edges, its height its content's up to the space left above the keyboard (`useKeyboardInset`: today a private hook in the toast region, moved to the keyboard module and exported so both use it), centred in that space; its height change animates on `--motion` (none under reduced motion); the overlay, focus trap, exit, Escape and outside tap as today. `QuickEntrySheet` uses it, and focuses the box on open (from any opener). The box's field already starts one line tall and grows with its text (`rows={1}`, `field-sizing-content`); nothing changes in the box.
- **Timeline:** the full view drops its `QuickEntryBox`; "Add an entry" calls `openQuickEntry`; the welcome's dismissal focuses the heading. The easy view is untouched.
- **Test seam:** a test-only route module beside the timeline renders the timeline route's component with a `QuickEntryBox` above it (the timeline's units and group) only where the route rendered it before (`canWrite`, and not easy mode), re-exporting its loader; the box tests use it through a `timelineWorld` routes entry. Before the box is removed it renders the route alone (a re-export), so the swap lands first and the removal changes only the seam.

## Testing decisions

- Component tests only (`renderWithDevice`, [components](../docs/domain/components.md#component-tests)); no new browser check: nothing here crosses the server or sync.
- The kit `Sheet`'s centred placement: its own component test (height follows content, sits above a faked keyboard inset, reduced motion skips the transition), beside `sheetExit`'s.
- The tab bar's halves, circle and pill: a new tab bar component test with `frame: true` at phone width, like `tabBarKeyboard`'s.
- The name: the existing `quickEntrySheet`, `quickEntryCommand` and `quickEntryShortcut` tests' selectors move to "Jot".
- The timeline without its box: `timelineWelcome` (welcome focus, "Add an entry" opens Jot) plus the box-presence assertions in `timelineLayout` and `timelineHeader`.
- No word-for-word copy tests beyond the selectors (preference: test structure, not prose).

## Out of scope

- Renaming code (`quickEntry*`), the `assistant` area doc's file names, or the connector tools' descriptions.
- The marketing pages' copy: B-1121 (Name Jot in the marketing copy), `fixes-ui`, after this lands.
- Search and filtering from Jot (`quick-entry-find`), undo changes (`undo-first`), the rest of `quick-entry-4`.
- A Jot button in easy mode or on the entry page (no tab bar there).

## Notes

- Hot files: none of the running topics' (`marketing-4`'s content files are avoided by moving the copy to `fixes-ui`).
- At landing, the assistant, app-shell, timeline and ui-kit docs take the new name, the tab bar's shape, the timeline without its box and `Sheet`'s placement.
