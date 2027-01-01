# Booklet sheets made to be scanned

Part of the [booklet](booklet.md). PRDs: `booklet-landscape`, `booklet-landscape-2`.

The Timeline and to-do sheets, made to be photographed once filled in (nothing in the app reads them yet).

- **`SheetFrame`** draws one sheet: four corner marks (one solid: top left on a front, top right on a back), two QR codes and the code in letters, at `lib/booklet/sheetMap.ts`'s places, as SVG (browsers drop backgrounds in print). Without a code it draws none of them and nothing else moves. `sheetQr.ts`: version 1, loaded lazily.
- **Scale:** `SHEET_SCALE` (`WriteIn.tsx`, 0.935), one for Letter and A4, so the marks stand inside the half inch. Type is set back up to its full printed size (`typeInUnits`), but for the signs between digit boxes.
- **The code:** 8 letters and digits (`newSheetCode`, nothing personal), made at each Print; `-B` on a Timeline's back, `-2`, `-3` on a to-do list's next sheets.
- **Print** (`useSheetCodes`): each marked page says what it shows (`useSheetCode`); Print makes the codes, saves the records in one write (`savePrintedSheets`, offline too), puts the codes on the page, then prints. A page that has since changed loses its code. Without one (changed while it saved, a failed save, a code maker that takes over 5 s) the sheet still prints, and a line says so. The browser's own menu prints no codes, or the last Print's while the page is unchanged.
- **The record** (`printed_sheet`: `kind`, `code`, `layout_version`, `shown`): everything that decides where a box is and what it means, never "the standard sheet": a reader needs no catalog, members or settings of its day. Made by every role that opens the booklet, a viewer too; read by every member; never changed or deleted alone, as the paper can come back any day: it goes with the group, stays when its printer leaves, is in the group's export, and isn't copied to a demo.
- **A place or size changed** on a sheet: raise `SHEET_MAP_VERSION` or `TODO_SHEET_VERSION`.

## The two pages

- **Timeline** (write-in): one paper, a front (three check-ins, the Shift handoff, three New to-dos) and a back (four check-ins), drawn by `TimelineSide.tsx`. Every square and digit box stands where `lib/booklet/sheetMap.ts` says (the label check reads filled sheets by the same map), in the map's units times `--sheet-unit`, so the sheet can print at another scale. The four symptom squares are the person's most-logged of the last 30 days, filled up with the drawn four (`sheetSymptoms.ts`, the one rule, with each one's catalog id). "Written by" has up to three members who may log, by name (`sheetPeople.ts`; same initials are numbered).
- **To-do list** (`todoSheet`): the Todos tab's order (`todoTrees`, `todoOrder`), a subtask indented under its parent, absolute due dates, the assignee's real name after the title, a Done square and the members' squares, then three New to-do boxes. The app cuts it into whole sheets itself (`todoSheets.ts`, pure: each row's height counted from its letters, cautiously), each with its own heads and marks, the boxes on the last.
