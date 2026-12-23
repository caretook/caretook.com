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
- `gatherLines` makes one label of the lines seen over time (a bottle turned); `settle` ticks a field after three like readings over 600 ms, and two different steady values leave it unsure until Start over. At Done a ticked value the last reading says otherwise, says more than or no longer says is unsure too (`finalReading`). An iPhone's scanner soon says the whole label as one item, under one of its rows' ids: a row seen before it is the same row, not a second one.
- **Directions** (`medicationRules.ts`) stop at the next field's line, a person's, a pharmacy's or a medicine's (misread ones too), a phone, a date, or a line that isn't plain words (`directionsWords.ts`).
- **The name** fills only when every word is a listed name's, a salt's or a release's (`matchDrug`), or from a barcode one product fits. A salt or release printed after the strength or on the next line is part of it (`nameFrom`); when some of it can't be told, the name is unsure, and a shorter one already ticked goes. Else what was read is said and the nearest names offered.
- **A schedule** is proposed only from plain English directions (`scheduleFrom`), else it is unknown.
- **The rows:** Apple's live scanner runs a label's rows together with spaces, so `TextCapture.swift` parts them by where each word stands. Directions a medicine's line still ran into are unsure.
- **The phone's own model is off:** neither app asks one. Apple's, asked through its FoundationModels framework (iPhone 16 Pro, December 2026), filled none of the fields the rules had left empty over 20 texts of the made-up labels, half of them perfect, gave one wrong prescriber, and refused or was blocked on 14. The Swift that asked it went (`git log -- '*TextSorter.swift'`); the seam stays: `sortText` answers `unavailable`, and `sortScan` asks only for fields the rules never saw a value for (`fieldsToAsk`), never the name (`rulesOnly`), directions only whole (`saysDirections`) and with no schedule from them. A model must run on the phone, never in a cloud.
- Text and pictures are in memory only, and go at Done, Cancel, Start over or when the app is left.

## The form

`MedicationForm` has **Scan label** when adding, on a phone that can. `fillFromScan` (`lib/medications/scanFill.ts`) fills only what's empty; a second scan replaces the first one's untouched values, so two labels never mix. A field it fills starts afresh by its key; the rest keep what was typed. A value too long is left out, never cut. The prescriber and pharmacy are the group's contact of that name, else a new one, written on Save.

## Lists

- `lib/medications/data/drugNames.txt`: RxNorm's Prescribable Content, cut to names people type. `DrugNameLoader` asks for it once the app is idle; until then the short list serves. The Name field's suggestions come from it everywhere, the web too (`drugNames.ts`). Rebuild: download the monthly file, then `node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <its date>`.
- `apps/web/native-data/barcodes.bin`: the FDA's NDC directory (product code to name, strength, form, type), in the apps only (`scripts/build/native.mjs`). Rebuild: `node scripts/data/buildBarcodes.mjs <product.txt> <its date>`. A combination has no strength: the directory's order isn't the label's.

## The phone's own check

A build of its own (`--label-check`) scores the reading of the made-up labels, for a new system version or phone: [native apps](../../ops/native-apps.md).
