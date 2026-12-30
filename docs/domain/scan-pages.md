# Scanning a list or a page

The label scan ([scan](scan.md)) for whole pages: a medication list, contacts, pasted text and, on the website, a PDF. ✅ Built: Add medication, Add contact, both setup steps, Jot, and a lab report on a Lab results entry. Never read into a field: the patient's name, birth date or address. No handwriting.

**Fill first** (`FILL_FIRST`, the user, 2026-12-23): a tool for entering data: what is read fills its field, doubt blanks nothing, and the person sees every row before Save. A row that makes no sense comes unticked (`doubt`), never dropped. A list changes a medication the group has only on the person's tick.

## Two shapes of target

- **One record** (`ScanTarget`): a label. The camera follows it; its fields show as read.
- **A page's rows** (`ScanListTarget`, `target.ts`): `readRows(text)` gives a `ScanRow` for each entry (a reading, the printed lines it came from, `doubt`: `stopped` for a medicine the page says was stopped, `unsure` when rows ran together; `reading.unsure` names the values it is about, `byField` when all in them). From a still or pasted text, never the live camera. Built: `medicationListTarget`, `contactsTarget`, `labTarget`.
- **`pageRows`** puts a page in the order it is read: lines made level, tied into rows and columns, the left column first; `pageEntries` parts the entries. Pasted lines have no places: a row each, a tab between cells.

## The medication list rules

In [scan-list-rules](scan-list-rules.md): unknown means unsure, the corpus that judges a change, what a medicine is for, stopped, and how lines part into medicines. Read it before touching `medicationListRules.ts`.

## Readers and weighing

- A screen is given **readers** (`ScanReader`, `whatIsIt.ts`; on screen `OneReader` and `ManyReader`, `lib/scan/scanFound.ts`): a kind, its target and `weigh(text)`, how surely the page is its kind. `whatIsIt` orders them; the surest is shown, and the others are offered as chips ("It's a label"). A page no reader takes says so.
- The camera follows the first one-record reader. Where a list reader is alone, the screen starts at the photo and file buttons.
- A page is read by the readers of the render it is read in (`park` and `resume` in `useScan`), and waits for the long list of medicine names (`useDrugNamesLoading`, at most 5 s) rather than be sorted by the short one.

## The review

**One scan after another** (`useScan`'s `onAnother`, "Done, scan another"): the next starts at once, from nothing but what is in view; nothing tells the last record from it (the user, 2026-12-28, [the bottle](scan-bottle.md)). A photo never stops a live camera (B-4041): in Jot it is a row, read behind (`takesPhoto`), unless a label is in hand.

`ScanReview` shows a page's rows (`lib/scan/reviewRows.ts`): each ticked or not; those in doubt [ask](scan-check.md). Given `one`, a label's quick check: no tick, the values in two sections. Left by "Read as", it hands its worked-on rows to a door (`onLeave`), which opens with them again. `day` asks the page's day once. The rows stand in [sections](scan-check.md), what is to check one card at a time. Opens unticked: a row the group has (`here`), a second row for the same entry, a stopped medicine. A list's row of the one current medication of its name (`listedUpdate`: strength, directions, dose times where they say another number a day) is asked about with old → new (`ReviewUpdates`, `words.update`); its tick updates (`as`), "Add as a new one" adds; none: folded. Plain orders only (`plainOrder.ts`). A list's page opens with no row ticked (`page`) where it speaks of state (`saysState`; not a status column read whole), has an unknown heading between medicines, or directions lines of unproved order. So do lines no row took (`unread`); one naming a medicine or strength is a row to add (`missed`). Save writes the ticked rows together, with one Undo (`addScannedMedications`), which takes back only what nobody changed or used since (`removeMedications`, `removeProviders`; the server judges again). A ticked stopped row saves as stopped. `holdsOf` names what holds a row: the app, "Tick all" (`tickAllOf`) too, ticks only one with none. `compact`: short rows.

## Paste and the website

- **Where nothing scans** (the website, a phone too old) the one `ScanButton` says "Paste a list" (`paste`; on the website `pdf`, "Paste a list or use a PDF") and opens the paste view: a modal (`PasteSheet`) reading a paste or file at once. Until the phone answers (`useCanScan` null) it shows nothing.
- `pastedText` (`domain/scan/`) makes pasted words a `ScanText`: bullets go, numbers stay (a number may be a strength), at most 20,000 characters, ended at a whole line.
- **The website reads a PDF's own text** (`lib/scan/webPdf.ts`, `pdfjs-dist`): the first 20 pages as the apps do (`WEB_PDF_PAGES`); the review says when a file had more. A page is typed, a picture or blank (`pageKind`: under five rows, and pictures over half of it). Pictures aren't read there: the review says how many pages (`pagesSaid`). **The apps try it first** (`stillFrom`): it gives a table's cells where the phone's reader gives lines; with a picture page, a failure, or no answer in 10 s, the phone reads the file, drawing the pages named to it (`ownText`), and rows of a `drawn` file are weighed as a photo's. The reader is a chunk of its own, asked for when a PDF is picked, in both builds (shipped inside the apps), and out of the website's precache list (`PDF_CHUNK`, `scripts/build/manifest.mjs`).
- Nothing is sent or kept before Save, on the website as on a phone ([data copies](../../ops/data-copies.md)). Where it can't capture, leaving the tab clears nothing.

## Where it is

- **Add medication** (`MedicationScan`): a label fills the form, its type a guess (`guessMedicationType`); a list goes to the review, each row's type guessed from its name alone.
- **Add contact** (`ContactScan`) and both setup steps: a page of contacts goes to the review, a new place's kind from its name. The rules, and a business card: [scan-contact-rules](scan-contact-rules.md).
- **A Lab results entry** (`LabReportScan`, flag `labScan`): a report's values go to the review ([lab results](lab-results.md)); `ScanKind` and Jot don't know its reader (`pageColumns.ts`).
- **A camera that may see a label or a page** (Jot; a door with both readers) asks no kind: one small outline (`ScanOutline`, every camera's; whoever cuts by it measures the one drawn), one line, and "A label, a list or a report." under it. Two of a label's fields, or `whatIsIt`, name it "Label" and show its fields; a page names itself, the outline glides out, the line asks for a photo and nothing is read. Where a label's field was read by then, "It's a label" over the band goes back in one tap (B-4486). "Change" beside the name shows the kinds: a tap wins for the scan, and to Label keeps what is in view. Words in view 4 s that nothing places bring the kinds (`unplaced`). **The buttons** (`scanRow.ts`, drawn by `ScanFoot`; every scanner's): one row, one primary, last at the bottom right, all usable; its `hold`, handed back, stops a flap. **Devices** (`ScanDevice`, the `device` prop: the seam to [scan-displays](scan-displays.md)): the line and the kinds name a device; a photo with under 12 words that no reader takes, or any photo after "Device" by hand, goes whole to `onPhoto`, unread; while `count` is over none, Done calls `onCheck`.
- **Take Photo is one tap** on an iPhone: the running camera's own still (`takeStill`, `textCapture.ts`; `shoot` in `ScanScreen.tsx`) is read at once. A still under 9 megapixels, none, or none within the wait opens the phone's own camera instead, then and after; one that comes once the camera has gone is dropped.
- **Example drawings** (`ScanExamples`, in `ScanOutline`) go by twice as a sorting camera opens: a pharmacy bottle, a Drug Facts box, a supplement jar, each spinning from its facts (the bottle: plain lines) to its front (`exampleSpin.ts`; reduced motion: the facts, or Rx, still), one device (the first of `ScanDevice.kinds`), a list where one is read, the band naming each (`kind.example.*`). The list's is the outline's own (`ahead`: dashed corners where it will go). Gone at the first photo or words in view. After a device's photo the line stays the device's.
- **The opening list** (`ScanStartGuide`): each row opens the how-to; the scan waits. A medicine's picture opens large (`MedicineTurn`); Choose Files keeps many as one paper.
- **Jot** (`QuickEntryScan`, lazy): its button is always there. Each scan is a card under the box: a label opens Add medication with the fields filled (`scanHandover.ts`, in memory, dropped when the app is left), a list or contacts open their review, and "Make it a note" puts the words in the box as a plain note. Remove leaves its own Undo line for 20 s.
- **A photo of small print is read again in two bands** (`lib/scan/pageStrips.ts`, `isSmallPrint`: 18 lines or more, or lines under 1.25% of the longer side): cut from the photo as taken with a fifth shared, each read 2,000 px wide, the lines joined by place (`joinStrips`). The iPhone hands a PDF's own text over by its cells too.
- **The phone's reader is asked for the setting's languages** (`languagesFor`, `textCapture.ts`; `TextCapture.swift`): English alone for English, both for Spanish, for the camera, a photo and a PDF; never guessed from the scan.
- **Undo of an added one** (`removeMedications`; the server's `undoAdd` judges again): the medication, its entry, and the tags and conditions its save put on it (the delete's flag, `medicationUndoAddMetadata`), which one kept (changed or used since) keeps. An update's Undo writes its old values back where they still stand. Its new tags, contact and med time (`takeBackBeside`, flagged) go too unless used since; a toast names what stays.

## A new kind

A target beside the others with its rules, made-up pages in `pages.fixture.ts` (`@caretook/data/scan-pages`) with the rows that are right, a reader with its `weigh`, its words in the `scan` catalog, and a review for its rows. Then give the reader to its screens. The privacy page, the camera prompt and Android's notice name what is scanned: reword them on the user's word ([legal changes](../../ops/legal-changes.md)).
