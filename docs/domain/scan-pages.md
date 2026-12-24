# Scanning a list or a page

The label scan ([scan](scan.md)) grown to whole pages: a medication list, a page of contacts, pasted text and, on the website, a PDF. ✅ Built: Add medication, Add contact, both setup steps, Jot, and a lab report on a Lab results entry. Never read into a field: the patient's name, birth date or address. Handwriting isn't read.

**Fill first** (`FILL_FIRST`, the user, 2026-12-23): this is a tool for entering data, so what is read fills its field and doubt blanks nothing; the person sees every row before Save. A row that can't be made sense of comes unticked (`doubt`), never dropped. And a list never changes a medication the group has: a row the group has is unticked.

## Two shapes of target

- **One record** (`ScanTarget`): a label. The camera can follow it, and its fields show as they are read.
- **A page's rows** (`ScanListTarget`, `target.ts`): `readRows(text)` gives a `ScanRow` for each entry (a reading, the printed lines it came from, `doubt`: `stopped` for a medicine the page says was stopped, `unsure` when rows ran together; `reading.unsure` names the values it is about, `byField` when all in them). From a still or pasted text only, never the live camera. Built: `medicationListTarget`, `contactsTarget`, `labTarget`.
- **`pageRows`** puts a page in the order it is read: lines made level, tied into rows and columns, the left column first; `pageEntries` parts the entries. Pasted lines have no places: a row each, a tab between cells.

## The medication list rules

In [scan-list-rules](scan-list-rules.md): unknown means unsure, the corpus that judges a change, what a medicine is for, stopped, and how lines part into medicines. Read it before touching `medicationListRules.ts`.

## Readers and weighing

- A screen is given **readers** (`ScanReader`, `whatIsIt.ts`; on screen `OneReader` and `ManyReader`, `lib/scan/scanFound.ts`): a kind, its target and `weigh(text)`, how surely the page is its kind. `whatIsIt` orders them; the surest is shown, the others are offered as chips ("It's a label"). One no reader takes says so.
- The camera follows the first one-record reader.
- A page is read by the readers of the render it is read in (`park` and `resume` in `useScan`), and waits for the long list of medicine names (`useDrugNamesLoading`, at most 5 s) rather than be sorted by the short one.

## The review

`ScanReview` shows a page's rows (`lib/scan/reviewRows.ts`): ticked or not, its doubts. Printed lines show only under "look closer" and over an open row. Unticked at first: a row the group has (`here`), an entry's second row, a stopped medicine. A list's page opens with no row ticked (doubt `page`, no badge) where it speaks of state (`saysState`; not a status column read whole), has an unknown heading between medicines, or directions lines of unproved order. So do lines no row took (`unread`). Save writes the ticked rows, with one Undo (`MedicationListReview`, `ContactsReview`) that takes back only what nobody changed or used since (`removeMedications`, `removeProviders`; the server judges again by the upload's flag). A ticked stopped row is saved stopped. "Tick all" (`tickAllOf`) ticks clear rows. `compact`: the short row. `warn`: an allergy on file (`useAllergyWarning`).

## Paste and the website

- **Where nothing scans** (the website, a phone too old) the one `ScanButton` says "Paste a list" (`paste`; on the website `pdf`, "Paste a list or use a PDF"), and the screen is the paste view: a modal (`PasteSheet`) reading a paste or file at once. `useCanScan` is null until the phone answers, and the button shows nothing until then.
- `pastedText` (`domain/scan/`) makes pasted words a `ScanText`: bullets go, numbers stay (a number may be a strength), at most 20,000 characters, ended at a whole line; read from the box.
- **The website reads a PDF's own text** (`lib/scan/webPdf.ts`, `pdfjs-dist`): the first 20 pages as the apps do (`WEB_PDF_PAGES`); the review says when a file had more. Pictures and picture PDFs aren't read there. The reader is a chunk of its own, fetched when a PDF is picked, web build only (`BUILD_TARGET`), and out of the precache list (`PDF_CHUNK`, `scripts/build/manifest.mjs`). The CSP is as it was. The `ui` check opens a PDF.
- Nothing is sent or kept before Save, on the website as on a phone ([data copies](../../ops/data-copies.md)). Where it can't capture, leaving the tab clears nothing.

## Where it is

- **Add medication** (`MedicationScan`): a label fills the form; a list goes to the review. A list's medicine is saved with no type (its form asks at its first edit).
- **Add contact** (`ContactScan`) and both setup steps: a page of contacts goes to the review. A new place's kind comes from its name. A practice printed over its one person is that person's place and one row; over several people, or with a phone or address of its own, it is a row (`cards.fixture.ts`, scored by `cards.test.ts`).
- **A Lab results entry** (`LabReportScan`, flag `labScan`): a report's values go to the review ([lab results](lab-results.md)); its rules read by columns (`pageColumns.ts`).
- **Jot** (`QuickEntryLines`, lazy; the store is `lib/scan/waitingScans.ts`, in memory only): a paste of two lines or more, a file or a scan is a line under the box; one pasted line is typing. A line is read the likeliest way, else as a Note, and "Read as" (`ReadAsMenu`), on the line, in every review and in a saved note's ⋯, reads the same words or photo another way (`still`). A lab report is told too and makes new entries (`addScannedLabs`). Check opens the kind's review over Jot, never by itself; "Check 3" walks them; Add note saves at once. A line keeps its edits (`kept`), says what was added with its Undo, and stays until added or removed. More details hands the label to the form (`scanHandover.ts`) and Jot is back when that closes (`resumeQuickEntry`). While it holds a line Jot is full: only X, Escape and Done close it, or Add note on a lone line. A picked PDF of a note or a lab report has a tick, off at first, to keep it in the entry's Files (`keepPdf`): stored at the save, dropped by its Undo. The box has one icon: Scan where the phone scans, else a file.
- **One scan after another** (`ScanScreen`'s `another`): the camera tells a label from a page before any checklist, with a switch to say it. "Done, scan another" keeps what was read as a line and starts the next: a bottle is another one by its name, strength and number. A page's photo stops on what it read. Between scans the box lists up to three kept, then folds to one line. Done hands over. Jot's scanner has it, and so has every door where the phone scans and the frame offers Jot (`useScanDoor`: the new medicine form, Add contact, a lab report): one scan and Done is the door's own check; more wait in Jot, which opens over the form. A lab page of the report's own days grows its line (`growScan`). A new medicine's form closes once Jot is closed with none of its lines waiting and nothing typed.

## A new kind

A target beside the others with its rules, made-up pages in `pages.fixture.ts` (`@caretook/data/scan-pages`) with the rows that are right, a reader with its `weigh`, its words in the `scan` catalog, and a review for its rows. Then give the reader to the screens that should take it. The privacy page, the camera prompt and Android's notice name what is scanned: reword them on the user's word ([legal changes](../../ops/legal-changes.md)).
