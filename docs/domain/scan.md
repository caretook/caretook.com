# Scanning a label

Reads a medicine's label with the phone, in the iPhone and Android apps only, and fills the Add medication form. ✅ Built: medicine labels and boxes. 🟡 Lab results, contacts and notes would each be a new target. The web has none of it.

**The rule above all: a value that isn't sure stays empty.** A wrong strength that looks right is the danger, so nothing here corrects or guesses, and every scanned field is marked until the person changes it.

## The five seams

1. **A target is data** (`ScanTarget`, `packages/data/src/domain/scan/target.ts`): its fields (key, hint for a phone's model, `accept` and `prove`), `read(text)` and `toDraft`. The medicine's is `medicationTarget`, given the names, the barcode lookup, the group's passes and now.
2. **Every source gives one thing,** `ScanText`: lines, each with its place when there is one, and barcodes. The camera, a photo and a PDF alike.
3. **The screen and the mark know no form:** `ScanScreen` (`components/scan/`) takes a target and its words, and hands back a draft; `ScannedMark` goes round any field.
4. **Provenance is general** (`keepRead`): a value from a model is kept only when the text read holds it, whole, and it passes the field's own bar. What the rules read is never replaced.
5. **A target is tested from saved made-up text** (`labels.fixture.ts`, `SCAN_LABELS`). Never write down anything from a real label.

**A new target:** its fields and rules beside `medicationTarget`, labels in the fixture, a caller that opens `ScanScreen` with its words and fills its own form. Reword the camera permission (`Info.plist` and `ios/App/App/*.lproj/InfoPlist.strings`), which names a medicine label beside the photos people add.

## Reading

- `textCapture.ts` (`lib/native/`) is the only way to the plugin (`TextCapture.swift`; Android's `TextCapturePlugin`). It logs nothing, and a failure is a kind, never a message. The iPhone's camera and readers are Apple's; Android's are Google's, which send Google usage numbers and never the picture or words, so `ReaderNotice` comes before the first start there.
- The camera runs behind the page, where the scan's window is: `useCapture` sets `data-camera-behind`, and `app.css` makes the page see-through and hides everything but the scan. It says only what changed, so a scan is read every `READ_EVERY_MS`.
- **A turned bottle is the main use, and one item isn't one row.** An iPhone's scanner says the whole label as one item, its rows run together with spaces, and as the bottle turns that item's text becomes other rows. So `TextCapture.swift` sends each printed row with its own place (by where its words stand), and rows are followed from one moment to the next by place and words (`withIds`), on both phones alike.
- **A label is never held level,** so each phone sends a row's own box and its `tilt`, and `level` turns them before anything compares rows: about the rows' own middle, so a wobbling hand moves them little, and each page of a PDF by its own lean (`page`). **Not proven on a phone:** Android's `tilt` (`placeOf` in `LabelReader.kt`) follows Google's corner order as documented and compiles, but has never run on one.
- **The edge of view cuts rows, and a cut row is only a part** (`cutEnds`): a bottle's side or the camera's frame cuts every row that reaches it at one place. So three or more rows that end together at the far right are cut there, and one or two that reach furthest are whole only when they end with a word the target knows (`knowsWord`: "MOUTH", "TABLET", a date with its whole year; never "MOU", nor a number, since a cut 30 is a 3). At the left, where rows are printed from one place anyway, they are whole only when three of them and at least half start with such a word. A row is a part (`ScanLine.part`) until it was seen with both ends its own, and a cut piece beside its row seen whole is dropped. A photo's rows are held to the same (`cutParts`); a PDF's page is whole.
- **Nothing is read from a part but what the cut can't change:** no directions, date, prescriber, pharmacy or name; no count, refill or prescription number that starts or ends it (and then none from elsewhere either); no strength that starts it. A strength is unsure when another part of its row says a number it lacks.
- **What that costs, and what it doesn't catch.** With few rows in view (a phone held close and slid down the label) the left can't be proven, and fields stay empty until more is in view. A row that reaches furthest by itself, cut exactly between two words and ending on one the target knows, still reads as whole: a medicine's row could lose its last word that way (a release's "ER"), and nothing here catches it. Replayed over the ten made-up labels (turned at three speeds with half to three quarters in view, tilted and wobbling, marks lost, letters at the edge misread, and held still with four to nine tenths in view): no wrong value in any run. A replay is a guess at what a camera does; the phone's own check is the proof.
- **Two lasting readings that differ in a number, a mark in it (2.5 and 25, 1/2 and 12), a unit or a plain word of directions are two values,** never one misread: both rows stay, one on top of the other, and the field is unsure. Only a letter's slip lets the longer-held reading win. A number or a unit never grows into another.
- `gatherLines` joins what each row showed over time: only words that lasted count, a mark at a seam stays ("2" + "2.5 MG" is no 25), a number at a seam is only ever cut, never misread (a "2" is no "12"), a view with no words in common is another side and goes below, and a row's end seen before the whole row isn't a second row.
- `settle` ticks a field after three like readings over 600 ms. A longer reading that holds the ticked words in order replaces it (a cut word may grow, a number never); any other steady value leaves it unsure until Start over. At Done (`finalReading`) a ticked value the last reading doesn't say exactly is unsure. The reading is of all the rows gathered, so what left the view still counts.
- **Two lines on top of each other** are such readings, or parts of a row that never joined: directions, a prescriber, a pharmacy or a date there, or a strength that starts such a part, are unsure. A name that repeats a word is too, and a prescriber or pharmacy with a word twice running is left out. Directions that end on a word needing another ("FOR"), or have more under a lone number, stay empty.
- **Directions** (`medicationRules.ts`) stop at the next field's line, a person's, a pharmacy's or a medicine's (misread ones too), a phone, a date, or a line that isn't plain words (`directionsWords.ts`).
- **The name** fills only when every word is a listed name's, a salt's or a release's (`matchDrug`), or from a barcode one product fits. A salt or release printed after the strength or on the next line is part of it (`nameFrom`); when some of it can't be told, the name is unsure, and a shorter one already ticked goes. Else what was read is said and the nearest names offered.
- **A schedule** is proposed only from plain English directions (`scheduleFrom`), else it is unknown.
- **The phone's own model is off:** neither app asks one. Apple's, asked through its FoundationModels framework (iPhone 16 Pro, December 2026), filled none of the fields the rules had left empty over 20 texts of the made-up labels, half of them perfect, gave one wrong prescriber, and refused or was blocked on 14. The Swift that asked it went (`git log -- '*TextSorter.swift'`); the seam stays: `sortText` answers `unavailable`, and `sortScan` asks only for fields the rules never saw a value for (`fieldsToAsk`), never the name (`rulesOnly`), directions only whole (`saysDirections`) and with no schedule from them. A model must run on the phone, never in a cloud.
- Text and pictures are in memory only, and go at Done, Cancel, Start over or when the app is left.

## The form

`MedicationForm` has **Scan label** when adding, on a phone that can. `fillFromScan` (`lib/medications/scanFill.ts`) fills only what's empty; a second scan replaces the first one's untouched values, so two labels never mix. A field it fills starts afresh by its key; the rest keep what was typed. A value too long is left out, never cut. The prescriber and pharmacy are the group's contact of that name, else a new one, written on Save.

## Lists

- `lib/medications/data/drugNames.txt`: RxNorm's Prescribable Content, cut to names people type. `DrugNameLoader` asks for it once the app is idle; until then the short list serves. The Name field's suggestions come from it everywhere, the web too (`drugNames.ts`). Rebuild: download the monthly file, then `node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <its date>`.
- `apps/web/native-data/barcodes.bin`: the FDA's NDC directory (product code to name, strength, form, type), in the apps only (`scripts/build/native.mjs`). Rebuild: `node scripts/data/buildBarcodes.mjs <product.txt> <its date>`. A combination has no strength: the directory's order isn't the label's. **Not proven on a phone:** unit tests only; no real box has been scanned.

## The phone's own check

A build of its own (`--label-check`) scores the reading of the made-up labels, some turning like a bottle, for a new system version or phone: [native apps](../../ops/native-apps.md).
