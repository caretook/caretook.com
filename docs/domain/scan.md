# Scanning a label

Reads a medicine's label with the phone, in the apps only, for the quick check or the Add medication form. ✅ Built: labels and boxes. **A live label is decided by its one turn, and checked by questions: [scan-bottle](scan-bottle.md).** Other kinds: [scan-pages](scan-pages.md).

**The scan fills first,** for the least toil ([the goal](../../AGENTS.md)). What is read fills its field at once and is never emptied; the person corrects a slip on the form, which opens with every scanned field marked. **Never bring the blanking back.** The careful way stands behind `FILL_FIRST` (`scanText.ts`), with its tests, which pass `false`.

## The five seams

1. **A target is data** (`ScanTarget`, `packages/data/src/domain/scan/target.ts`): its fields (key, hint for a phone's model, `accept` and `prove`), `read(text)` and `toDraft`. The medicine's is `medicationTarget`, given the names, the group's passes and now.
2. **Every source** (camera, photo, PDF) **gives one thing,** `ScanText`: lines, each with its place when there is one, and barcodes, which no reader looks at (the lookup went, B-4568): a recording knows a printed test label by its own.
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
- **The cue** (`enough.ts`, `cueStep`; a target with no turn): a scan looks for what is `needed` and what most labels show (`wanted`: refills, Rx number; a box's facts say it has none). **It stops only at `enough`:** those read and sure, its picture held. Every other word reads on: `missing` names what to turn for; `either`, or Done; `ready`, turned: no more; `check`, a doubt; `far`, no words.
- **A sure value is locked** (`fill`), but a name, strength and number. A release ("ER") once read whole stays. What a second bottle filled gets a "?" (`oneRecord`).
- **Words by language** (`words/`): a label reads by the setting's (`scanLanguagesFor`: English, or both; `labelRules`), lists and labs by both.
- **Doubt is one mark, set by the reading** (`Reading.doubt`, each read; `cut` names those a turn cures): `DoubtMark` draws it: the scan's row (dashed while reading: `settling`), each check, the form ("Check:" names them). Asked about only: directions not whole or with a word that looks cut or misread (`directionsInDoubt`; an unlisted whole word is the label's; none is changed), a strength with no sign of the medicine's row and no form after it (`sureOf`), a shop no row calls a pharmacy with no place row under it, a name not exact; and, but for the form, a value off the edge or rivalled. A package's contents row is no strength, its form's row no name. Form: `formIn`. No rule sees a steady misreading.
- **Off the edge** (`offEdge`): every row that says the value (a count: its field's) has it at an end always cut (`ScanLine.edge`; a photo's: `withEdges`), unless rows start or end with its word there (`knowsLabelWord`). It is `Reading.edge`, never weighed by `fill`; a turn cures it. **Rivalled** (`keptChanging`): another value, no part of it, was read as often.
- **On a turned bottle**: a short or cut last row has a lower box ("day"): down to 0.6 of the first row's height it is theirs when it starts where the row over it does and says plain words; another field's smaller row between is passed over. Two readings of a row cut at either end are one (`mendEnds`). A verb cut beyond telling still starts directions when how many of what follows, in doubt. The strength is the name's row's first, its unit found under it past scattered rows (`endsOver`); a place's row gives none.
- **The careful way, off** (the rest of this list, down to the name, is it where it says empty or unsure). Real recordings (never committed) are the measure. **The edge of view cuts rows, and a cut row is only a part** (`cutEnds`, `ScanLine.part`): rows that end together at an edge are whole only when most end there with a word the target knows (`knowsWord`; never a number, since a cut 30 is a 3). A photo's rows are held to the same (`cutParts`); a PDF's page is whole.
- **A narrow label wraps what it prints** (`unwrapped`, `medicationRules.ts`): a word broken with a hyphen is one word again when its halves make a name, a salt, a form or a word of directions ("LISINO-" over "PRIL"), and a unit that starts the row under a number that ends one is that number's. Such a row's end is its own (`knowsWord`'s `below`).
- **Two lasting readings that differ in a number, its mark (2.5 and 25), a unit or a plain word of directions are two values:** the field is unsure; only a letter's slip lets the longer-held one win.
- `gatherLines` joins what each row showed over time: only words that lasted count, a mark at a seam stays ("2" + "2.5 MG" is no 25), a view sharing no words goes below.
- **Directions** (`medicationRules.ts`) stop at the next field's line, a person's, a pharmacy's or a medicine's (misread ones too), a phone, a date, or a line that isn't plain words (`directionsWords.ts`); a "do not take" sentence is theirs.
- **The name** fills when every word is a listed name's, a salt's or a release's (`matchDrug`), or, a letter or two off, when one listed name is that near (`nearDrug`). A salt or release after the strength or on the next line is part of it (`nameFrom`), a doctor's "Dr." never (`titleIn`); when some can't be told, the name is unsure, a shorter one already ticked goes. Else the name box takes what was read, near names as picks; a cut salt or release word, or the brand after "for", is only shown (`readsNoName`).
- **A schedule** needs every word plain, else unknown. A `near` one has a "?": on the directions in a check, on the dose times in the form, where it follows till hand-set.
- **The phone's own model reads no page:** Apple's (2026-12) refused 14 of 20 made-up labels and filled nothing the rules left empty. `sortText` answers `unavailable`; `sortScan` asks only for fields the rules never saw (`fieldsToAsk`), never the name. Its one job: filling in [a device's display](scan-displays.md), which a phone without it types from the same photo. Never a cloud.
- Text and pictures stay in memory; a [check](scan-check.md) shows them.

## The quick check, and the form

A label scanned into a form nobody has touched opens `MedicationLabelCheck`: the shared `ScanReview` with one record (`one`), [its questions](scan-bottle.md) first. The one current match by name and strength gets Update: its fill (`refillUpdate`). A touched form is filled as below.

`MedicationForm` has **Scan** when adding (where nothing scans, it pastes). `fillFromScan` (`lib/medications/scanFill.ts`) fills only what's empty; a second scan replaces untouched values, so two labels never mix. A field it fills starts afresh by its key. A value too long is left out. The prescriber and pharmacy are the group's contact of that name, else a new one, written on Save.

## Lists

- `lib/medications/data/drugNames.txt`: RxNorm's names, a brand in brackets after its generic (a scan pairs rows by it). `DrugNameLoader` asks once idle; the short list serves till then. The Name field suggests from it, web too (`drugNames.ts`). Rebuild: `node scripts/data/buildDrugNames.mjs <RXNCONSO.RRF> <RXNREL.RRF> <date>`, monthly.
- `lib/medications/data/supplementNames.txt`: supplement ingredients, the names common on the labels in NIH's Dietary Supplement Label Database (DSLD, CC0: name it as the source, no NIH logo or look of endorsement). Rebuild: `node scripts/data/buildSupplementNames.mjs <unpacked CSV folder> <date>`; the full download never goes into the repo.

## The phone's own check

Its own build (`--label-check`) scores the made-up labels for a new system or phone ([native apps](../../ops/native-apps.md)) and records scans: [recordings](scan-recordings.md).
