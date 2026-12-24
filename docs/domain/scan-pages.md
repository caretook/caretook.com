# Scanning a list or a page

The label scan ([scan](scan.md)) grown to whole pages: a medication list, a page of contacts, pasted text and, on the website, a PDF. ✅ Built: Add medication, Add contact, both setup steps and Jot. Lab results would be a new kind. Never read into a field: the patient's name, birth date or address. Handwriting isn't read.

**Fill first** (`FILL_FIRST`, the user, 2026-12-23): this is a tool for entering data, so what is read fills its field and doubt blanks nothing; the person sees every row before Save. A row that can't be made sense of comes unticked (`doubt`), never dropped. And a list never changes a medication the group has: a row the group has is unticked.

## Two shapes of target

- **One record** (`ScanTarget`): a label. The camera can follow it, and its fields show as they are read.
- **A page's rows** (`ScanListTarget`, `target.ts`): `readRows(text)` gives a `ScanRow` for each entry (a reading, the printed lines it came from, `doubt`: `stopped` for a medicine the page says was stopped, `unsure` when rows ran together; `reading.unsure` names the values it is about, `byField` when all in them). From a still or pasted text only, never the live camera. Built: `medicationListTarget`, `contactsTarget`.
- **`pageRows`** puts a page in the order it is read: lines made level, tied into rows and columns, the left column first; `pageEntries` parts the entries. Pasted lines have no places: a row each, a tab between cells.

## The medication list rules

In [scan-list-rules](scan-list-rules.md): unknown means unsure, the corpus that judges a change, what a medicine is for, stopped, and how lines part into medicines. Read it before touching `medicationListRules.ts`.

## Readers and weighing

- A screen is given **readers** (`ScanReader`, `whatIsIt.ts`; on screen `OneReader` and `ManyReader`, `lib/scan/scanFound.ts`): a kind, its target and `weigh(text)`, how surely the page is its kind. `whatIsIt` orders them; the surest is shown, and the others are offered as chips ("It's a label"). Nothing is guessed across kinds: a page no reader takes says so.
- The camera follows the first one-record reader. Where a list reader is alone, the screen starts at the photo and file buttons.
- A page is read by the readers of the render it is read in (`park` and `resume` in `useScan`), and waits for the long list of medicine names (`useDrugNamesLoading`, at most 5 s) rather than be sorted by the short one.

## The review

`ScanReview` shows a page's rows (`lib/scan/reviewRows.ts`): each ticked or not, its values to change, its printed lines, and what is in doubt. Unticked from the start: a row the group has (`here`), a second row for the same entry, a stopped medicine. A list's page opens with no row ticked (doubt `page`, no badge) where it speaks of state (`saysState`; not a status column read whole), has an unknown heading between medicines, or directions lines of unproved order. So do lines no row took (`unread`). Save writes the ticked rows together and one Undo takes them back together (`MedicationListReview`, `ContactsReview`). It takes back only what nobody changed or used since (`removeMedications`, `removeProviders`; the server judges again by the upload's flag), and says what stays. A stopped row that is ticked is saved as stopped. Values are edited in place; "Tick all" (`tickAllOf`) ticks clear rows.

## Paste and the website

- **Where nothing scans** (the website, a phone too old) the one `ScanButton` says "Paste a list" (`paste`; on the website `pdf`, "Paste a list or use a PDF"), and the screen is the paste view: a modal (`PasteSheet`) reading a paste or file at once. `useCanScan` is null until the phone answers, and the button shows nothing until then.
- `pastedText` (`domain/scan/`) makes pasted words a `ScanText`: bullets go, numbers stay (a number may be a strength), at most 20,000 characters, ended at a whole line. It reads the box, never the clipboard.
- **The website reads a PDF's own text** (`lib/scan/webPdf.ts`, `pdfjs-dist`): the first 5 pages, as the apps do. Pictures and PDFs that are only pictures aren't read there ("This PDF is a picture"). The reader is a chunk of its own, asked for when a PDF is picked, in the web build only (`BUILD_TARGET`), and out of the service worker's precache list (`PDF_CHUNK`, `scripts/build/manifest.mjs`). Its worker is a file of ours; it fetches nothing, compiles nothing and draws nothing, so the CSP is as it was. The `ui` browser check opens a PDF on the built site.
- Nothing is sent or kept before Save, on the website as on a phone ([data copies](../../ops/data-copies.md)). Where it can't capture, leaving the tab clears nothing: people leave to copy the next thing.

## Where it is

- **Add medication** (`MedicationScan`): a label fills the form; a list goes to the review. A list's medicine is saved with no type (a list says none; its form asks once, at its first edit).
- **Add contact** (`ContactScan`) and both setup steps: a page of contacts goes to the review. A new place's kind comes from its name. A practice printed over its one person, as a business card has it, is that person's place and one row; over several people, or with a phone or address of its own, it is a row (`cards.fixture.ts`, scored by `cards.test.ts`).
- **Jot** (`QuickEntryScan`, lazy): its button is always there (B-3518). Each scan becomes one card under the box: a label opens Add medication with the fields filled (`scanHandover.ts`, in memory, dropped when the app is left), a list or contacts open their review, and "Make it a note" puts the words in the box as a plain note (`noteWords`). Remove leaves its own Undo line for 20 s (a toast can't be reached from the modal sheet), the scan in memory until then.

## A new kind

A target beside the others with its rules, made-up pages in `pages.fixture.ts` (`@caretook/data/scan-pages`) with the rows that are right, a reader with its `weigh`, its words in the `scan` catalog, and a review for its rows. Then give the reader to the screens that should take it. The privacy page, the camera prompt and Android's notice name what is scanned: reword them on the user's word ([legal changes](../../ops/legal-changes.md)).
