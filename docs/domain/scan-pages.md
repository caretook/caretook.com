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

- A screen is given **readers** (`ScanReader`, `whatIsIt.ts`; on screen `OneReader` and `ManyReader`, `lib/scan/scanFound.ts`): a kind, its target and `weigh(text)`, how surely the page is its kind. `whatIsIt` orders them; the surest is shown, and the others are offered as chips ("It's a label"). Nothing is guessed across kinds: a page no reader takes says so.
- The camera follows the first one-record reader. Where a list reader is alone, the screen starts at the photo and file buttons.
- A page is read by the readers of the render it is read in (`park` and `resume` in `useScan`), and waits for the long list of medicine names (`useDrugNamesLoading`, at most 5 s) rather than be sorted by the short one.

## The review

**One scan after another** (`useScan`'s `onAnother`, "Done, scan another"): the last record is kept out of the next by its `tells` value (the Rx number), never by words in common. Next to nothing in view for 1.5 s, a new barcode, or a `tells` or `marks` value that differs starts the next one clean (`nextOne`: what was gathered meanwhile is dropped); words in view 2 s with nothing telling are read, and wiped if the number then says it is the last one. The camera's hold is `atRest`, a ref: a hand-over runs between renders.

`ScanReview` shows a page's rows (`lib/scan/reviewRows.ts`): each ticked or not, with what is in doubt. Given `one`, it is one record's quick check (a label's): no tick, the values in two sections. Left by "Read as", it hands its worked-on rows to a door (`onLeave`), which opens with them again. `day` asks a day once for the page. Its printed lines show at rest only under "look closer", and pinned over a row opened. Unticked at first: a row the group has (`here`), a second row for the same entry, a stopped medicine. A list's page opens with no row ticked (doubt `page`, no badge) where it speaks of state (`saysState`; not a status column read whole), has an unknown heading between medicines, or directions lines of unproved order. So do lines no row took (`unread`); one naming a medicine or strength: a row to add (`missed`). Save writes the ticked rows together, with one Undo (`MedicationListReview`). It takes back only what nobody changed or used since (`removeMedications`, `removeProviders`; the server judges again by the upload's flag), and says what stays. A ticked stopped row is saved as stopped. "Tick all" (`tickAllOf`) ticks clear rows. `compact`: the short row.

## Paste and the website

- **Where nothing scans** (the website, a phone too old) the one `ScanButton` says "Paste a list" (`paste`; on the website `pdf`, "Paste a list or use a PDF"), and the screen is the paste view: a modal (`PasteSheet`) reading a paste or file at once. `useCanScan` is null until the phone answers, and the button shows nothing until then.
- `pastedText` (`domain/scan/`) makes pasted words a `ScanText`: bullets go, numbers stay (a number may be a strength), at most 20,000 characters, ended at a whole line; read from the box.
- **The website reads a PDF's own text** (`lib/scan/webPdf.ts`, `pdfjs-dist`): the first 20 pages as the apps do (`WEB_PDF_PAGES`); the review says when a file had more. A page is typed, a picture or blank (`pageKind`: under five rows, and pictures over half of it). Pictures aren't read there: the review says how many pages (`pagesSaid`). **The apps try it first** (`stillFrom`): it gives a table's cells where the phone's reader gives lines; with a picture page, a failure, or no answer in 10 s, the phone reads the file, drawing the pages named to it (`ownText`), and rows of a `drawn` file are weighed as a photo's. The reader is a chunk of its own, asked for when a PDF is picked, in both builds (shipped inside the apps), and out of the website's precache list (`PDF_CHUNK`, `scripts/build/manifest.mjs`).
- Nothing is sent or kept before Save, on the website as on a phone ([data copies](../../ops/data-copies.md)). Where it can't capture, leaving the tab clears nothing.

## Where it is

- **Add medication** (`MedicationScan`): a label fills the form, its type a guess (`guessMedicationType`) or none; a list goes to the review, its medicines with no type.
- **Add contact** (`ContactScan`) and both setup steps: a page of contacts goes to the review. A new place's kind comes from its name. A practice printed over its one person is that person's place and one row; over several people, or with a phone or address of its own, it is a row (`cards.fixture.ts`, scored by `cards.test.ts`).
- **A Lab results entry** (`LabReportScan`, flag `labScan`): a report's values go to the review ([lab results](lab-results.md)); `ScanKind` and Jot don't know its reader (`pageColumns.ts`).
- **A camera that may see a label or a page** (Jot; a door with both readers) asks no kind: one small outline (`ScanOutline`, the one outline of every camera; whoever cuts by it measures the one drawn), one line, and "A label, a list or report." under the picture. Two of a label's fields, or `whatIsIt`, name it "Label" and show its fields; a page names itself, the outline glides out, the line asks for a photo and nothing is read. "Change" beside the name shows the kinds: a tap wins and stays for the scan, and to Label it keeps what is in view (the camera says only what changed). Words in view 4 s that nothing places bring the kinds by themselves (`unplaced`). A photo is the primary until a label is in hand. **Devices** (`ScanDevice`, the `device` prop: the seam to [scan-displays](scan-displays.md)): the line and the kinds name a device; a photo with under 12 words that no reader takes, or any photo after "Device" by hand, goes whole to `onPhoto`, unread; `strip` stands in the lower half while `count` is over none, and Done then calls `onCheck`.
- **Take a photo is one tap** on an iPhone: the running camera's own still (`takeStill`, `textCapture.ts`; `shoot` in `ScanScreen.tsx`) is read at once. A still under 9 megapixels, none, or none within the wait opens the phone's own camera instead, then and after; one that comes after Start over is dropped.
- **Example drawings** (`ScanExamples`, [scan-displays](scan-displays.md)'s, inside `ScanOutline`) turn once as a sorting camera opens: a device every other one (`ScanDevice.kinds`), a bottle and a list between, the band's line naming each (`kind.example.*`). The list's is the outline's own (`ahead`: dashed corners where it will go). Gone for the sitting at the first photo or once words are in view. After a device's photo the line stays the device's.
- **Jot** (`QuickEntryScan`, lazy): its button is always there (B-3518). Each scan becomes one card under the box: a label opens Add medication with the fields filled (`scanHandover.ts`, in memory, dropped when the app is left), a list or contacts open their review, and "Make it a note" puts the words in the box as a plain note (`noteWords`). Remove leaves its own Undo line for 20 s (a toast can't be reached from the modal sheet), the scan in memory until then.
- **A photo of small print is read again in two bands** (`lib/scan/pageStrips.ts`, `isSmallPrint`: 18 lines or more, or lines under 1.25% of the longer side): cut from the photo as taken with a fifth shared, each read 2,000 px wide, the lines joined by place (`joinStrips`). The iPhone hands a PDF's own text over by its cells too.
- **The phone's reader is asked for the setting's languages** (`languagesFor`, `textCapture.ts`; `TextCapture.swift`): English alone for English, English and Spanish for Spanish, for the camera, a photo and a PDF. Never guessed from what is scanned.
- **Undo of an added medication** (`removeMedications`; the server's `undoAdd` judges again): the medication, its entry, and the tags and conditions its own save put on it, named on the delete's flag (`medicationUndoAddMetadata`) and removed by the server, so one it keeps (changed or used since) keeps them. Its new tags, contact and med time (`takeBackBeside`, flagged) go too unless used since; a toast names what stays.

## A new kind

A target beside the others with its rules, made-up pages in `pages.fixture.ts` (`@caretook/data/scan-pages`) with the rows that are right, a reader with its `weigh`, its words in the `scan` catalog, and a review for its rows. Then give the reader to the screens that should take it. The privacy page, the camera prompt and Android's notice name what is scanned: reword them on the user's word ([legal changes](../../ops/legal-changes.md)).
