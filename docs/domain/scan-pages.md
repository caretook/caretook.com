# Scanning a list or a page

The label scan ([scan](scan.md)) grown to whole pages: a medication list, a page of contacts, pasted text and, on the website, a PDF. ✅ Built: Add medication, Add contact, both setup steps, Jot, and a lab report on a Lab results entry. Never read into a field: the patient's name, birth date or address. Handwriting isn't read.

**Fill first** (`FILL_FIRST`, the user, 2026-12-23): this is a tool for entering data, so what is read fills its field and doubt blanks nothing; the person sees every row before Save. A row that can't be made sense of comes unticked (`doubt`), never dropped. And a list never changes a medication the group has: a row the group has is unticked.

## Two shapes of target

- **One record** (`ScanTarget`): a label. The camera can follow it, and its fields show as they are read.
- **A page's rows** (`ScanListTarget`, `target.ts`): `readRows(text)` gives a `ScanRow` for each entry (a reading, the printed lines it came from, `doubt`: `stopped` for a medicine the page says was stopped, `unsure` when rows ran together). From a still or pasted text only, never the live camera. Built: `medicationListTarget`, `contactsTarget`, `labTarget`.
- **`pageRows`** puts a page in the order it is read: lines made level, tied into rows and columns, the left column first; `pageEntries` parts the entries. Pasted lines have no places: a row each, a tab between cells.

## The medication list rules

- **Judged by a corpus** of 78 made-up pages (`corpus.fixture.ts`; `heldout.fixture.ts` and `fresh.fixture.ts`, a reviewer's two sets), each with its right rows, a point for each row's name, strength, directions and stopped: `corpus.test.ts` with the fixtures' names, `lib/medications/listCorpus.test.ts` with the app's own list. A rule change must raise the score with no page down (`SHORT` holds what is short; `CORPUS_TABLE=1` prints the table). A fault found is a new page first, not a new phrase rule.
- **What to expect of a page of a kind nobody wrote down:** about 8 fields in 10. The two sets scored 80% and 78% while unseen (directions 6 in 10, a medicine in 10 missed, none invented), beside 99% once fitted; both sets are fitted now, so no unseen number stands for today's rules. Every row is seen before Save, so doubt fills and never blanks.
- **Stopped** only where the page says it as the medicine's state: under a heading, in a status column or after "Status:", on a line of its own that starts with a plain stop word ("on hold" and "held" too), straight after the name, strength and form, or in brackets. Elsewhere the words are directions, never cut, and the medicine is current. A stop field every entry has says nothing where it is empty.
- **A line under a medicine** with no strength of its own stays on it as words (a salt, a brand); a name over its own strength line is its own row, listed or not. Two medicines on one line part only where the first says its form: without one it is a combination.

## Readers and weighing

- A screen is given **readers** (`ScanReader`, `whatIsIt.ts`; on screen `OneReader` and `ManyReader`, `lib/scan/scanFound.ts`): a kind, its target and `weigh(text)`, how surely the page is its kind. `whatIsIt` orders them; the surest is shown, and the others are offered as chips ("It's a label"). Nothing is guessed across kinds: a page no reader takes says so.
- The camera follows the first one-record reader. Where a list reader is alone, the screen starts at the photo and file buttons.
- A page is read by the readers of the render it is read in (`park` and `resume` in `useScan`), and waits for the long list of medicine names (`useDrugNamesLoading`, at most 5 s) rather than be sorted by the short one.

## The review

`ScanReview` (`components/scan/`) shows a page's rows (`lib/scan/reviewRows.ts`): each ticked or not, its values to change, its printed lines, and what is in doubt. Unticked from the start: a row the group has (`here`), a second row for the same entry, a stopped medicine. Save writes the ticked rows together and one Undo takes them back together (`MedicationListReview`, `ContactsReview`: the two a caller renders, with `listedMedications` and `listedContacts`). A stopped row that is ticked is saved as stopped.

## Paste and the website

- **Where nothing scans** (the website, a phone too old) the one `ScanButton` says "Paste a list" (`paste`; on the website `pdf`, "Paste a list or use a PDF"), and the screen is the paste view. On a phone that scans, the screen has "Paste text" too. `useCanScan` is null until the phone answers, and the button shows nothing until then.
- `pastedText` (`domain/scan/`) makes pasted words a `ScanText`: bullets go, numbers stay (a number may be a strength), at most 20,000 characters, ended at a whole line. It reads the box, never the clipboard.
- **The website reads a PDF's own text** (`lib/scan/webPdf.ts`, `pdfjs-dist`): the first 20 pages, as the apps do (`WEB_PDF_PAGES`; `pageLimit` in `TextCapture.swift`, `MOST_PAGES` in `TextCapturePlugin.kt`), and the review says when a file had more. Pictures and PDFs that are only pictures aren't read there ("This PDF is a picture"). The reader is a chunk of its own, asked for when a PDF is picked, in the web build only (`BUILD_TARGET`), and out of the service worker's precache list (`PDF_CHUNK`, `scripts/build/manifest.mjs`). Its worker is a file of ours; it fetches nothing, compiles nothing and draws nothing, so the CSP is as it was. The `ui` browser check opens a PDF on the built site.
- Nothing is sent or kept before Save, on the website as on a phone ([data copies](../../ops/data-copies.md)). Where it can't capture, leaving the tab clears nothing: people leave to copy the next thing.

## Where it is

- **Add medication** (`MedicationScan`): a label fills the form; a list goes to the review. A list's medicine is saved with no type (a list says none; its form asks once, at its first edit).
- **Add contact** (`ContactScan`) and both setup steps: a page of contacts goes to the review. A new place's kind comes from its name. A practice printed over its one person, as a business card has it, is that person's place and one row; over several people, or with a phone or address of its own, it is a row (`cards.fixture.ts`, scored by `cards.test.ts`).
- **A Lab results entry** (`LabReportScan`, flag `labScan`): a report's values go to the review ([lab results](lab-results.md)). Its reader stands alone there: `ScanKind` and Jot don't know it. Its rules read by columns (`pageColumns.ts`: `columnsOf` finds a header row from a table of heading patterns, `columnAt` names the column a cell stands in); the two older rule files keep their own header readers. A row's page-wide fact (the report's day) rides on each row as a field.
- **Jot** (`QuickEntryScan`, lazy): its button shows while the box is empty. What was scanned becomes one card: a label opens Add medication with the fields filled (`scanHandover.ts`, in memory, dropped when the app is left), a list or contacts open their review, and "Make it a note" puts the words in the box as a plain note (`noteWords`). Remove leaves its own Undo line for 20 s (a toast can't be reached from the modal sheet), the scan in memory until then.

## A new kind

A target beside the others with its rules, made-up pages in `pages.fixture.ts` (`@caretook/data/scan-pages`) with the rows that are right, a reader with its `weigh`, its words in the `scan` catalog, and a review for its rows. Then give the reader to the screens that should take it. The privacy page, the camera prompt and Android's notice name what is scanned: reword them on the user's word ([legal changes](../../ops/legal-changes.md)).
