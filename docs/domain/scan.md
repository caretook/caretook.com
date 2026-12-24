# Scanning a label

Reads a medicine's label with the phone, in the iPhone and Android apps only, and fills the Add medication form. ✅ Built: medicine labels and boxes. 🟡 Lab results, contacts and notes would each be a new target. The web has none of it.

**The goal:** securely and privately make a caregiver's life easier than it was before Caretook. Tracking always takes some work, so keep any toil we add as small as possible, and make sure what they get back is worth it.

**So the scan fills first.** What is read fills its field at once and is never emptied; the person corrects a slip on the form, which opens with every scanned field marked. The user tried both ways on real bottles (2026-12-23): the careful rules ("an unsure value stays empty") filled too little. **Never bring the blanking back.** The careful way stands behind one switch, `FILL_FIRST` (`scanText.ts`), with its tests, which pass `false`: for a "check it" mark if one is ever wanted, never to empty a field.

## The five seams

1. **A target is data** (`ScanTarget`, `packages/data/src/domain/scan/target.ts`): its fields (key, hint for a phone's model, `accept` and `prove`), `read(text)` and `toDraft`. The medicine's is `medicationTarget`, given the names, the barcode lookup, the group's passes and now.
2. **Every source gives one thing,** `ScanText`: lines, each with its place when there is one, and barcodes. The camera, a photo and a PDF alike.
3. **The screen and the mark know no form:** `ScanScreen` (`components/scan/`) takes a target and its words, and hands back a draft; `ScannedMark` goes round any field.
4. **Provenance is general** (`keepRead`): a value from a model is kept only when the text read holds it, whole, and it passes the field's own bar. What the rules read is never replaced.
5. **A target is tested from saved made-up text** (`labels.fixture.ts`, `SCAN_LABELS`). Never write down anything from a real label.

**A new target:** its fields and rules beside `medicationTarget`, labels in the fixture, a caller that opens `ScanScreen` with its words and fills its own form. Reword the camera permission (`Info.plist` and `ios/App/App/*.lproj/InfoPlist.strings`), which names a medicine label beside the photos people add.

## Reading

- `textCapture.ts` (`lib/native/`) is the only way to the plugin (`TextCapture.swift`; Android's `TextCapturePlugin`). It logs nothing, and a failure is a kind, never a message. The iPhone's camera and readers are Apple's; Android's are Google's, which send Google usage numbers and never the picture or words, so `ReaderNotice` comes before the first start there.
- The camera runs behind the page, where the scan's window is: `useCapture` sets `data-camera-behind`, and `app.css` makes the page see-through and hides everything but the scan. It starts the camera only once that window has a size (a dialog opens after the hook's effect ran; a camera started with no place showed black on the first scan), and on the iPhone a move that comes while a start waits for the camera stays. It says only what changed, so a scan is read every `READ_EVERY_MS`.
- **A turned bottle is the main use, and one item isn't one row.** An iPhone's scanner says the whole label as one item, its rows run together. So `TextCapture.swift` sends each printed row with its own place (by where its words stand), and rows are followed from one moment to the next by place and words (`withIds`), on both phones alike.
- **A label is never held level,** so each phone sends a row's own box and its `tilt`, and `level` turns them before anything compares rows: about the rows' own middle, so a wobbling hand moves them little, and each page of a PDF by its own lean (`page`). **Not proven on a phone:** Android's `tilt` (`placeOf` in `LabelReader.kt`) follows Google's corner order as documented and compiles, but has never run on one.
- **Fill first** (`FILL_FIRST`, live): `fill` (`settle.ts`) gives a field the first value read; it changes to a reading that says the same and more, that more readings have said, or that three in a row have. `readLabel` reads the careful way, and where that holds a field back gives the value whose rows a live scan saw longest (`held`), so a misread gives way to the clean row. Directions start from the largest print's verb (a letter off or cut too, when a dose follows) and pass over print much smaller, words that aren't plain, a row read again and a time grid's word, to the stop rule or a row too far under; the prescriber after the label's short word however misread; a part fill's count; a name from a row that lost its unit, or cut or a letter off (`nearDrug`), so it shows early; a listed name in larger print over a brand note; a prescriber or pharmacy wrapped over two rows; a date with no name, when none is named as the fill date. What the pill looks like is never the name.
- **Each iPhone row says how sure the reader was** (`confidence`, its item's, 0 to 1) and what else it weighed (`others`), and the start says which reader ran (`reader`): for recordings to be scored by. No rule reads them.
- **The careful way, off** (the rest of this list, down to the name, is it where it says empty or unsure). **The edge of view cuts rows, and a cut row is only a part** (`cutEnds`, `ScanLine.part`): rows that end together at the far right are whole only when most end with a word the target knows (`knowsWord`; never a number, since a cut 30 is a 3), and never when three end within half a letter of each other; at the left, only when most start with such a word. A photo's rows are held to the same (`cutParts`); a PDF's page is whole.
- **A narrow label wraps what it prints** (`unwrapped`, `medicationRules.ts`): a word broken with a hyphen is one word again when its halves make a name, a salt, a form or a word of directions ("LISINO-" over "PRIL"; "LOSARTAN-" over another name stays two), and a unit that starts the row under a number that ends one is that number's ("300" over "MG"). Such a row's end is its own (`knowsWord`'s `below`). `SCAN_LABELS` has one of each.
- **Nothing is read from a part but what the cut can't change:** no directions, date, prescriber, pharmacy or name, and no number that starts or ends it.
- **What the careful way cost:** with few rows in view the left can't be proven and fields stayed empty; on real bottles most did. Replays of made-up labels only guess at a camera: recordings of real scans (outside the repo, never committed) are the measure.
- **Two lasting readings that differ in a number, a mark in it (2.5 and 25, 1/2 and 12), a unit or a plain word of directions are two values,** never one misread: both rows stay, one on top of the other, and the field is unsure. Only a letter's slip lets the longer-held reading win. A number or a unit never grows into another.
- `gatherLines` joins what each row showed over time: only words that lasted count, a mark at a seam stays ("2" + "2.5 MG" is no 25), a number at a seam is only ever cut, never misread (a "2" is no "12"), a view with no words in common is another side and goes below, and a row's end seen before the whole row isn't a second row.
- `settle` ticks a field after three like readings over 600 ms; another steady value leaves it unsure until Start over, and at Done (`finalReading`) a ticked value the last reading doesn't say is unsure.
- **Two lines on top of each other** are two readings, or parts of a row that never joined: what is read there is unsure, and directions that end on a word needing another ("FOR") stay empty.
- **Directions** (`medicationRules.ts`) stop at the next field's line, a person's, a pharmacy's or a medicine's (misread ones too), a phone, a date, or a line that isn't plain words (`directionsWords.ts`).
- **The name** fills when every word is a listed name's, a salt's or a release's (`matchDrug`), from a barcode one product fits, or, read a letter or two off, when only one listed name is that near (`nearDrug`). A salt or release printed after the strength or on the next line is part of it (`nameFrom`); when some of it can't be told, the name is unsure, and a shorter one already ticked goes. Else what was read is said and the nearest names offered.
- **A schedule** is proposed only from plain English directions (`scheduleFrom`), else it is unknown.
- **The phone's own model is off:** neither app asks one. Apple's (FoundationModels, iPhone 16 Pro, December 2026) filled no field the rules had left empty over 20 texts of the made-up labels, gave one wrong prescriber, and refused or was blocked on 14. The seam stays: `sortText` answers `unavailable`, and `sortScan` asks only for fields the rules never saw (`fieldsToAsk`), never the name. A model must run on the phone, never in a cloud.
- Text and pictures are in memory only, and go at Done, Cancel, Start over or when the app is left.

## The form

`MedicationForm` has **Scan label** when adding, on a phone that can. `fillFromScan` (`lib/medications/scanFill.ts`) fills only what's empty; a second scan replaces the first one's untouched values, so two labels never mix. A field it fills starts afresh by its key; the rest keep what was typed. A value too long is left out, never cut. The prescriber and pharmacy are the group's contact of that name, else a new one, written on Save.

## Lists

- `lib/medications/data/drugNames.txt`: RxNorm's Prescribable Content, cut to names people type. `DrugNameLoader` asks for it once the app is idle; until then the short list serves. The Name field's suggestions come from it everywhere, the web too (`drugNames.ts`). Rebuild: download the monthly file, then `node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <its date>`.
- `apps/web/native-data/barcodes.bin`: the FDA's NDC directory (product code to name, strength, form, type), in the apps only (`scripts/build/native.mjs`). Rebuild: `node scripts/data/buildBarcodes.mjs <product.txt> <its date>`. A combination has no strength: the directory's order isn't the label's. **Not proven on a phone:** unit tests only; no real box has been scanned.

## The phone's own check

Its own build (`--label-check`) scores the reading of the made-up labels for a new system or phone ([native apps](../../ops/native-apps.md)), and records real scans: [recordings](scan-recordings.md).
