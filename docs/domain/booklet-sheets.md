# Booklet sheets made to be scanned

Part of the [booklet](booklet.md). PRDs: `booklet-landscape`, `booklet-landscape-2`, `sheet-choice`.

The Timeline and to-do sheets, made to be photographed once filled in (nothing in the app reads them yet).

- **`SheetFrame`** draws one sheet: four corner marks (one solid: top left on a front, top right on a back), two QR codes and the code in letters, at `lib/booklet/sheetMap.ts`'s places, as SVG (browsers drop backgrounds in print). Without a code it draws none of them and nothing else moves. `sheetQr.ts`: version 1, loaded lazily.
- **Scale:** `SHEET_SCALE` (`WriteIn.tsx`, 0.935), one for Letter and A4, so the marks stand inside the half inch. Type is set back up to its full printed size (`typeInUnits`), but for the signs between digit boxes.
- **The code:** 8 letters and digits (`newSheetCode`, nothing personal), made at each Print; `-B` on a Timeline's back, `-2`, `-3` on a to-do list's next sheets.
- **Print** (`useSheetCodes`): each marked page says what it shows (`useSheetCode`); Print makes the codes, saves the records in one write (`savePrintedSheets`, offline too), puts the codes on the page, then prints. A page that has since changed loses its code. Without one (changed while it saved, a failed save, a code maker that takes over 5 s) the sheet still prints, and a line says so. The browser's own menu prints no codes, or the last Print's while the page is unchanged.
- **The record** (`printed_sheet`: `kind`, `code`, `layout_version`, `shown`): everything that decides where a box is and what it means, never "the standard sheet": a reader needs no catalog, members or settings of its day. Made by every role that opens the booklet, a viewer too; read by every member; never changed or deleted alone, as the paper can come back any day: it goes with the group, stays when its printer leaves, is in the group's export, and isn't copied to a demo.
- **A place or size changed** on a sheet: give `SHEET_MAP_VERSION` (the standard Timeline sheet) or `CHOSEN_SHEET_VERSION` (a chosen one) the next number neither has used, or raise `TODO_SHEET_VERSION`.

## The two pages

- **Timeline** (write-in): one paper, a front (three check-ins, the Shift handoff, three New to-dos) and a back (four check-ins), drawn by `TimelineSide.tsx`. Every square and digit box stands where `lib/booklet/sheetMap.ts` says (the label check reads filled sheets by the same map), in the map's units times `--sheet-unit`, so the sheet can print at another scale. On the standard sheet the four symptom squares are the person's most-logged of the last 30 days, filled up with the drawn four (`sheetSymptoms.ts`, the one rule, with each one's catalog id). "Written by" has up to three members who may log, by name (`sheetPeople.ts`; same initials are numbered; AM or PM gets a third letter, "AMo").
- **To-do list** (`todoSheet`): the Todos tab's order (`todoTrees`, `todoOrder`), a subtask indented under its parent, absolute due dates, the assignee's real name after the title, a Done square and the members' squares, then three New to-do boxes. The app cuts it into whole sheets itself (`todoSheets.ts`, pure: each row's height counted from its letters, cautiously), each with its own heads and marks, the boxes on the last.

## What the Timeline sheet shows

- **The choice** (`sheet_choice`, one row a group; no row: the standard sheet): pain or not, symptoms by catalog id, vitals by type (`sheetChoiceZSchema`). Saved whole, online, by `booklet.saveSheetChoice` (owners and admins); every member's sheet follows, offline too. A device reads it leniently (`lib/booklet/sheetChoice.ts`): a merged symptom is what it became, an archived or unknown one is skipped, and a choice no sheet has room for is the standard one.
- **The layout** (`sheetMap.ts`) is a rule over the set alone: how many symptoms, pain, which vitals. A name's length, a language or a unit moves nothing. Six symptoms a line; a vital has a fixed width and the lines fill in order, two at most; a part with nothing chosen is left out whole. Nutrition is always there, and room left over goes to More notes or a taller food box.
- **The limit:** three lines of symptoms and vitals together (`fitsSheet`): six symptoms, pain and every vital fill it. Up to two lines a side has three check-ins in front and four behind, as the standard; with three, two and three, and the handoff and New to-dos get the room.
- **Drawn from its record:** the page lays the sheet out from what `printed_sheet` will say (`timelineSides`), never from the choice, so a record alone tells where each box is. The label check knows only the standard sheet.
- **Names** (`sheetNames.ts`) print in two lines, cut by whole words; two that would read the same keep their ends, else words no other has.
- **The page** (`…/booklet/timeline-sheet`, `booklet/sheet/`): ticks under a small picture drawn by the sheet's own `SheetCheckIn`. What would not fit can't be ticked. `useSheetChoice` sends one save at a time, the newest asked for, and shows what was asked until the device's copy has it, asking the server (`booklet.sheetChoice`) while the copy is behind. "Use the standard sheet" deletes the row, with Undo.
