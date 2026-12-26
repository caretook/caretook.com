# Scanning a label

Reads a medicine's label with the phone, in the apps only, for the quick check or the Add medication form. ✅ Built: labels and boxes. Other kinds: [scan-pages](scan-pages.md).

**The scan fills first,** for the least toil ([the goal](../../AGENTS.md)). What is read fills its field at once and is never emptied; the person corrects a slip on the form, which opens with every scanned field marked. **Never bring the blanking back.** The careful way stands behind `FILL_FIRST` (`scanText.ts`), with its tests, which pass `false`.

## The five seams

1. **A target is data** (`ScanTarget`, `packages/data/src/domain/scan/target.ts`): its fields (key, hint for a phone's model, `accept` and `prove`), `read(text)` and `toDraft`. The medicine's is `medicationTarget`, given the names, the barcode lookup, the group's passes and now.
2. **Every source** (camera, photo, PDF) **gives one thing,** `ScanText`: lines, each with its place when there is one, and barcodes.
3. **The screen and the mark know no form:** `ScanScreen` (`components/scan/`) takes readers and their words, and hands back what was found; `ScannedMark` goes round any field.
4. **Provenance is general** (`keepRead`): a value from a model is kept only when the text read holds it, whole, and it passes the field's own bar. What the rules read is never replaced.
5. **A target is tested from saved made-up text** (`labels.fixture.ts`, `SCAN_LABELS`). Never write down anything from a real label.

**A new target:** [scan-pages](scan-pages.md), _A new kind_. The camera permission (`Info.plist`, `ios/App/App/*.lproj/InfoPlist.strings`) names what is scanned.

## Reading

- `textCapture.ts` (`lib/native/`) is the only way to the plugin (`TextCapture.swift`; Android's `TextCapturePlugin`). It logs nothing, and a failure is a kind, never a message. The iPhone's camera and readers are Apple's; Android's are Google's, which send Google usage numbers and never the picture or words, so `ReaderNotice` comes before the first start there.
- The camera runs behind the page, where the scan's window is: `useCapture` sets `data-camera-behind`, and `app.css` makes the page see-through and hides everything but the scan. It starts the camera only once that window has a size. It says only what changed.
- **A turned bottle is the main use, and one item isn't one row.** An iPhone's scanner says the whole label as one item, its rows run together. So `TextCapture.swift` sends each printed row with its own place, and rows are followed between moments by place and words (`withIds`).
- **A label is never held level,** so each phone sends a row's box and `tilt`, and `level` turns them about the rows' own middle before rows are compared, each page of a PDF by its own lean. **Unproven:** Android's `tilt` (`placeOf`).
- **Fill first** (`FILL_FIRST`, live): `fill` (`settle.ts`) gives a field the first value read; it changes to a reading that says the same and more, that more readings have said, or that three in a row have. `readLabel` reads the careful way, and where that holds a field back gives the value whose rows a live scan saw longest (`held`), so a clean row beats a misread. Directions start from the largest print's verb and pass over print much smaller, words that aren't plain, a row read again and a time grid's word, to the stop rule or a row too far under; the prescriber after the label's short word however misread; a part fill's count; a name from a row that lost its unit, or cut or a letter off (`nearDrug`); a listed name in larger print over a brand note; a prescriber or pharmacy wrapped over two rows; a date with no name, when none is named as the fill date.
- **The cue** (`enough.ts`, `cueStep`): a scan looks for what the form needs (`needed`) and what most labels show (`wanted`: refills, Rx number). **It stops only at `enough`:** all read and sure (three readings), its picture held. Every other word reads on, Done always there: `missing` names what to turn for; `ready`, turned round and nothing more came; `check`, a doubt left; `far`, no words. No clock and no holding still ends a scan. `ScanOutline`: how far.
- **A sure value is locked** (`fill`): never a "?" again, changed only by its row seen whole or a value read clean more often. A name and strength (`marks`) aren't: a second bottle in view shows a "?".
- **Words by language** (`words/`): a label reads by the setting's (`scanLanguagesFor`: English, or both; `labelRules`), lists and labs by both.
- **Doubt is one mark, set by the reading** (`Reading.doubt`, each read; `cut` names those a turn cures): `DoubtMark` draws it: the scan's row (dashed while reading: `settling`), each check, the form ("Check:" names them). Asked about only: directions not whole or with a word that looks cut or misread (`directionsInDoubt`; an unlisted whole word is the label's; none is changed), a strength with no sign of the medicine's row and no form after it (`sureOf`), a shop no row calls a pharmacy with no place row under it, a name not exact; and, but for the form, a value off the edge or rivalled. A package's contents row is no strength, its form's row no name. Form: `formIn`. No rule sees a steady misreading.
- **Off the edge** (`offEdge`): every row that says the value has it at an end cut each time (`ScanLine.edge`; a photo's: `withEdges`), unless its word there is one rows start or end with whole (`knowsLabelWord`). It rides on `Reading.edge`, which `fill` never weighs; a turn cures it. **Rivalled** (`keptChanging`): another value, no part of it, was read as often.
- **On a turned bottle**: a short or cut last row has a lower box ("day"): down to 0.6 of the first row's height it is theirs when it starts where the row over it does and says plain words; another field's smaller row between is passed over. Two readings of a row cut at either end are one (`mendEnds`). A verb cut beyond telling still starts directions when how many of what follows, in doubt. The strength is the name's row's first, its unit found under it past scattered rows (`endsOver`); a place's row gives none.
- **The careful way, off** (the rest of this list, down to the name, is it where it says empty or unsure). Real recordings (never committed) are the measure. **The edge of view cuts rows, and a cut row is only a part** (`cutEnds`, `ScanLine.part`): rows that end together at an edge are whole only when most end there with a word the target knows (`knowsWord`; never a number, since a cut 30 is a 3). A photo's rows are held to the same (`cutParts`); a PDF's page is whole.
- **A narrow label wraps what it prints** (`unwrapped`, `medicationRules.ts`): a word broken with a hyphen is one word again when its halves make a name, a salt, a form or a word of directions ("LISINO-" over "PRIL"), and a unit that starts the row under a number that ends one is that number's. Such a row's end is its own (`knowsWord`'s `below`).
- **Two lasting readings that differ in a number, its mark (2.5 and 25), a unit or a plain word of directions are two values:** the field is unsure; only a letter's slip lets the longer-held one win.
- `gatherLines` joins what each row showed over time: only words that lasted count, a mark at a seam stays ("2" + "2.5 MG" is no 25), a view sharing no words goes below.
- **Directions** (`medicationRules.ts`) stop at the next field's line, a person's, a pharmacy's or a medicine's (misread ones too), a phone, a date, or a line that isn't plain words (`directionsWords.ts`); a "do not take" sentence is theirs.
- **The name** fills when every word is a listed name's, a salt's or a release's (`matchDrug`), from a barcode one product fits, or, read a letter or two off, when only one listed name is that near (`nearDrug`). A salt or release printed after the strength or on the next line is part of it (`nameFrom`); when some of it can't be told, the name is unsure, and a shorter one already ticked goes. Else the name box takes what was read, the nearest names as picks; a cut salt or release word, or the brand after "for", is only shown (`readsNoName`).
- **A schedule** is proposed only when every word is plain (`scheduleFrom`), else unknown.
- **The phone's own model reads no page:** Apple's (2026-12) refused 14 of 20 made-up labels and filled no field the rules left empty. `sortText` answers `unavailable`; `sortScan` asks only for fields the rules never saw (`fieldsToAsk`), never the name. Its one job: [a device's display](scan-displays.md). Always on the phone, never a cloud.
- Text and pictures stay in memory, till the scan ends or the app is left.

## The quick check, and the form

A label scanned into a form nobody has touched opens `MedicationLabelCheck`: the shared `ScanReview` with one record (`one`), what was read clearly first, then what has a "?". A printed line shows only for a value in hand. "More details" opens the form. The one current match by name and strength gets Update: its fill (`refillUpdate`). A touched form is filled as below.

`MedicationForm` has **Scan** when adding (where nothing scans, it pastes). `fillFromScan` (`lib/medications/scanFill.ts`) fills only what's empty; a second scan replaces the first one's untouched values, so two labels never mix. A field it fills starts afresh by its key; the rest keep what was typed. A value too long is left out, never cut. The prescriber and pharmacy are the group's contact of that name, else a new one, written on Save.

## Lists

- `lib/medications/data/drugNames.txt`: RxNorm's Prescribable Content, cut to names people type. `DrugNameLoader` asks for it once the app is idle; until then the short list serves. The Name field's suggestions come from it everywhere, the web too (`drugNames.ts`). Rebuild: `node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <its date>`.
- `apps/web/native-data/barcodes.bin`: the FDA's NDC directory (product code to name, strength, form, type), in the apps only (`scripts/build/native.mjs`). Rebuild: `node scripts/data/buildBarcodes.mjs <product.txt> <its date>`. A combination has no strength. **Not proven on a phone:** unit tests only.

## The phone's own check

Its own build (`--label-check`) scores the made-up labels for a new system or phone ([native apps](../../ops/native-apps.md)) and records scans: [recordings](scan-recordings.md).
