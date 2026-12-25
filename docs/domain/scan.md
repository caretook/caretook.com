# Scanning a label

Reads a medicine's label with the phone, in the iPhone and Android apps only, for the quick check or the Add medication form. ✅ Built: medicine labels and boxes. Lists, pages of contacts, paste and the website's PDF: [scan-pages](scan-pages.md).

**The scan fills first,** for the least toil (the goal, [AGENTS.md](../../AGENTS.md)). What is read fills its field at once and is never emptied; the person corrects a slip on the form, which opens with every scanned field marked. On real bottles the careful rules ("an unsure value stays empty") filled too little. **Never bring the blanking back.** The careful way stands behind one switch, `FILL_FIRST` (`scanText.ts`), with its tests, which pass `false`.

## The five seams

1. **A target is data** (`ScanTarget`, `packages/data/src/domain/scan/target.ts`): its fields (key, hint for a phone's model, `accept` and `prove`), `read(text)` and `toDraft`. The medicine's is `medicationTarget`, given the names, the barcode lookup, the group's passes and now.
2. **Every source gives one thing,** `ScanText`: lines, each with its place when there is one, and barcodes. The camera, a photo and a PDF alike.
3. **The screen and the mark know no form:** `ScanScreen` (`components/scan/`) takes readers and their words, and hands back what was found; `ScannedMark` goes round any field.
4. **Provenance is general** (`keepRead`): a value from a model is kept only when the text read holds it, whole, and it passes the field's own bar. What the rules read is never replaced.
5. **A target is tested from saved made-up text** (`labels.fixture.ts`, `SCAN_LABELS`). Never write down anything from a real label.

**A new target:** [scan-pages](scan-pages.md), _A new kind_. The camera permission (`Info.plist` and `ios/App/App/*.lproj/InfoPlist.strings`) names what is scanned beside the photos people add.

## Reading

- `textCapture.ts` (`lib/native/`) is the only way to the plugin (`TextCapture.swift`; Android's `TextCapturePlugin`). It logs nothing, and a failure is a kind, never a message. The iPhone's camera and readers are Apple's; Android's are Google's, which send Google usage numbers and never the picture or words, so `ReaderNotice` comes before the first start there.
- The camera runs behind the page, where the scan's window is: `useCapture` sets `data-camera-behind`, and `app.css` makes the page see-through and hides everything but the scan. It starts the camera only once that window has a size (else it is black). It says only what changed, so a scan is read every `READ_EVERY_MS`.
- **A turned bottle is the main use, and one item isn't one row.** An iPhone's scanner says the whole label as one item, its rows run together. So `TextCapture.swift` sends each printed row with its own place (by where its words stand), and rows are followed from one moment to the next by place and words (`withIds`), on both phones alike.
- **A label is never held level,** so each phone sends a row's box and `tilt`, and `level` turns them about the rows' own middle before rows are compared, each page of a PDF by its own lean. **Not proven on a phone:** Android's `tilt` (`placeOf` in `LabelReader.kt`).
- **Fill first** (`FILL_FIRST`, live): `fill` (`settle.ts`) gives a field the first value read; it changes to a reading that says the same and more, that more readings have said, or that three in a row have. `readLabel` reads the careful way, and where that holds a field back gives the value whose rows a live scan saw longest (`held`), so a clean row beats a misread. Directions start from the largest print's verb (a letter off or cut too, when a dose follows) and pass over print much smaller, words that aren't plain, a row read again and a time grid's word, to the stop rule or a row too far under; the prescriber after the label's short word however misread; a part fill's count; a name from a row that lost its unit, or cut or a letter off (`nearDrug`), so it shows early; a listed name in larger print over a brand note; a prescriber or pharmacy wrapped over two rows; a date with no name, when none is named as the fill date. What the pill looks like is never the name.
- **The cue** (`enough.ts`): turn (a `needed` field empty or `cut`), enough, or check (a doubt left after 6 s). It is said in the band in the camera's picture (`ScanBand`), with a buzz at the last two; when they stop holding, turn again.
- **A whole page in view** brings up a card to take a photo (`PageCard`), once a scan; reading waits.
- **Doubt is one mark, set by the reading** (`Reading.doubt`, each read; `cut` names those a turn cures): the scan's row shows a "?" for the tick, the form "Not sure: check it" (`ScannedMark`) and an amber dot on that tab. Directions are sure only when they read whole (`directionsInDoubt`: from the first step, an end needing no more, a dose with its count, how often, each number in place, no strange word, no row of their words unread under them); a strength only by a sign its row is the medicine's (`sureOf`). **No rule can see** an edge that takes exactly a word or a digit, or a row never seen, so the form calls nothing confirmed: one line says to compare with the label, and every scanned field carries "Scanned: check it" until the person changes it.
- **On a turned bottle**: a short or cut last row has a lower box ("day"): down to 0.6 of the first row's height it is theirs when it starts where the row over it does and says plain words; another field's smaller row between is passed over. Two readings of a row cut at either end are one (`mendEnds`): "every 8 hours" keeps its 8. A verb cut beyond telling still starts directions when how many of what follows, in doubt. The row under a wrapped name ("10 MG TABLET") is never directions. The strength is the name's row's first, its unit found under it past scattered rows (`endsOver`); a place's row gives none.
- **Each iPhone row says how sure the reader was** (`confidence`) and what else it weighed (`others`), for recordings to be scored by. No rule reads them.
- **The careful way, off** (the rest of this list, down to the name, is it where it says empty or unsure). Real recordings (never committed) are the measure. **The edge of view cuts rows, and a cut row is only a part** (`cutEnds`, `ScanLine.part`): rows that end together at an edge are whole only when most end there with a word the target knows (`knowsWord`; never a number, since a cut 30 is a 3). A photo's rows are held to the same (`cutParts`); a PDF's page is whole.
- **A narrow label wraps what it prints** (`unwrapped`, `medicationRules.ts`): a word broken with a hyphen is one word again when its halves make a name, a salt, a form or a word of directions ("LISINO-" over "PRIL"), and a unit that starts the row under a number that ends one is that number's. Such a row's end is its own (`knowsWord`'s `below`).
- **Two lasting readings that differ in a number, its mark (2.5 and 25), a unit or a plain word of directions are two values:** the field is unsure; only a letter's slip lets the longer-held one win.
- `gatherLines` joins what each row showed over time: only words that lasted count, a mark at a seam stays ("2" + "2.5 MG" is no 25), a view sharing no words is another side and goes below.
- **Directions** (`medicationRules.ts`) stop at the next field's line, a person's, a pharmacy's or a medicine's (misread ones too), a phone, a date, or a line that isn't plain words (`directionsWords.ts`); a "do not take" sentence is theirs.
- **The name** fills when every word is a listed name's, a salt's or a release's (`matchDrug`), from a barcode one product fits, or, read a letter or two off, when only one listed name is that near (`nearDrug`). A salt or release printed after the strength or on the next line is part of it (`nameFrom`); when some of it can't be told, the name is unsure, and a shorter one already ticked goes. Else the name box takes what was read, the nearest names as picks; a cut salt or release word, or the brand after "for", is only shown (`readsNoName`).
- **A schedule** is proposed only when every word is plain (`scheduleFrom`), else unknown.
- **The phone's own model is off:** neither app asks one. Apple's (2026-12) filled no field the rules had left empty over 20 made-up labels, and refused 14. The seam stays: `sortText` answers `unavailable`, and `sortScan` asks only for fields the rules never saw (`fieldsToAsk`), never the name. A model must run on the phone, never in a cloud.
- Text and pictures live in memory and go when the scan ends or the app is left.

## The quick check, and the form

A label scanned into a form nobody has touched opens `MedicationLabelCheck`: the shared `ScanReview` with one record (`one`), what was read clearly first, then what has a "?". "More details" opens the form with it. A touched form is filled as below.

`MedicationForm` has **Scan** when adding (where nothing scans, it pastes). `fillFromScan` (`lib/medications/scanFill.ts`) fills only what's empty; a second scan replaces the first one's untouched values, so two labels never mix. A field it fills starts afresh by its key; the rest keep what was typed. A value too long is left out, never cut. The prescriber and pharmacy are the group's contact of that name, else a new one, written on Save.

## Lists

- `lib/medications/data/drugNames.txt`: RxNorm's Prescribable Content names, a brand in brackets after its generic (how a scan knows two rows are one medicine). `DrugNameLoader` asks once the app is idle; till then the short list serves. The Name field suggests from it, the web too (`drugNames.ts`). Rebuild: `node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <RXNREL.RRF> <date>` on the monthly file.
- `apps/web/native-data/barcodes.bin`: the FDA's NDC directory (product code to name, strength, form, type), in the apps only (`scripts/build/native.mjs`). Rebuild: `node scripts/data/buildBarcodes.mjs <product.txt> <its date>`. A combination has no strength: the directory's order isn't the label's. **Not proven on a phone:** unit tests only; no real box has been scanned.

## The phone's own check

Its own build (`--label-check`) scores the made-up labels for a new system or phone ([native apps](../../ops/native-apps.md)) and records scans: [recordings](scan-recordings.md).
