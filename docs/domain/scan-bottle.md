# Scanning a bottle in one turn

A medicine's live label, in the medication scan and in Jot: turned partway once, decided once, then a check that asks only what isn't sure. Reading itself: [scan](scan.md). Lists, papers, cards, labs and devices have no turn.

## The turn

- **Pure, with no clock or camera:** `turnStep` and `turnReading` (`packages/data/src/domain/scan/turn.ts`). A target opts in with `turn` (`TurnSpec`): the vital fields (name, strength), the links (prescriber, pharmacy), and the rest, `filled`.
- **A look is one changed view, read alone** (`readAlone`); a bottle held still is one look, however long. Per field it counts the looks that gave each value, and how many gave it unmarked. **Never decide by one read of everything gathered:** on real recordings that was worse.
- **It ends** once the name, strength, prescriber and pharmacy all have a value, none has changed for `TURN_HOLD_MS` over two new looks, and the name and strength are sure; else at `TURN_LIMIT_MS` (6 s) from the first words in view of any kind, with what is there, be it nothing: "We read all we can" (where lists, papers and devices are read too, from the moment two fields say it is a label, 2 s after the first words at the latest once anything of a label is read; the user, 2026-12-28, after trying 5, 6 and 7 s). It asks for nothing on the way. Decided, nothing seen changes it. Done works at any moment.
- **The prescriber and pharmacy are always tried for,** on a bottle and a box, unless a Drug Facts or Supplement Facts heading was seen (`panel`): only a product sold with no prescription has one.
- **A facts panel says what is in the box** (`factsPanel.ts`), over any name or strength read elsewhere on it: each ingredient with its amount, once two looks name it. Until a medicine can hold its ingredients (B-4569) they fill and save as one, joined in the order of the alphabet ("Aspirin-caffeine", "500 mg-65 mg"); names that don't fit are left out whole, and a strength that isn't every ingredient's is left empty. Only names the list of medicines or the short list of supplements has. A supplement's name read anywhere but its panel keeps its "?", and so do its amounts: on a curved bottle a row is easily taken for the next one's.
- **Sure** is only for a name or strength: two unmarked looks, or three that say the same whatever they doubted, and every rival at most half as many. **A name read longer, even once, wins over the same name cut short,** and the short one's looks count for it ("Pantoprazole Sod DR" over "Pantoprazole"); never so for a strength. The lesser fields are never sure (`safe: []`): on the recordings each had a wrong value that looked sure. The scan and its check show them plainly, with no tick and no "?", and count them once ("5 more to check in the form"); the form marks each with a "?" and names them ("Check:"), each a button to its field.
- **No guards against a case nobody has hit:** a wrong reading is a bother, not a danger, and the check is where it is mended (the user, 2026-12-28).
- While it turns nothing is ticked (`useScan`).
- **The prescriber and pharmacy** come from `labelContacts.ts`: the label's own word for them, the large chains, the group's contacts, each a letter or two off. It only offers. **One that closely fits one contact is linked with no question** (`contactMatch`), by the contact's own name with a green check: a person by surname and a first name or initial that agrees (two whole ones must be the same), a shop by its own words. The same one entered twice counts as one; several different ones are asked.
- **Keep scanning takes nothing away; Start over clears everything** (the user, 2026-12-27). It stands at every stop. `turnAgain` runs another turn, with its own second and its own limit, and adds its looks to those before: it fills what is empty and may make sure what wasn't. A name or strength that was sure stays so, but for a name read longer. Done right after hands over what was there.
- **After "Done, scan another" the next scan starts at once, from nothing but what is in view** (the user, 2026-12-28: "we don't wait to be sure of anything we assume the user isn't stupid"). Nothing tells one bottle from the next, and the last one left in view is read again.
- **A label or a list** (`weighList`): two proven rows of one medicine are a list, and so is one beside another row that says anything else (`saysOther`). In doubt a list: it asks, where a label drops a dose unsaid. So a bottle that prints its medicine twice flips (B-4501): every rule tried dropped a dose somewhere.
- **After Keep scanning a bottle stays a bottle:** the kind is theirs, as if picked, until Start over, Change or the next scan.
- `replayTurn` (`lib/scan/replay.ts`) plays a recording through it; `replay` is the older way. The numbers were set on a small set of recordings: don't tune them there again.

## The picture

- **The label fills the outline, not the bottle** (the user, 2026-12-28): bottles are tall, wide and short, and a label in the outline is as large on each. The example drawing (`ScanExamples`), the opening guide's and every line of words say so, and to start at the name and dose, then turn toward the details.

## The question

- `StripQuestion` (`components/scan/`), through `ScanReview`'s `questions`, is **the one way a scan asks about a value in doubt**, for any kind: the printed row, up to three answers, Other. No answer is chosen beforehand.
- **Every answer says where it comes from.** A name or strength another look read has its own printed row under the first (`othersFrom`, `answerFrom`); with no row to show it says "Read in another look", and a name off the list says "Similar name". The caption is "Read from the label:", never the label's own word. An answered line says "Change".
- **The printed row shows as words.** A bottle's scan keeps no picture to cut it from. **Never ask the running scanner for a still of a bottle or a device** (`capturePhoto`): 2 of 12 hung on an iPhone, and the scanner started after one read nothing, though it was a fresh one.

## The iPhone's camera, for every live scan

- **A rest doesn't stop the scanner:** `hold` only stops what is sent, and the page dims the picture; `resume` sends what is in view. Starting it again cost seconds of silence, and put its light out.
- **The light** (`ScanLight`, `scanLight.ts`) is on once the camera runs, never before, until the person turns it off; their choice is kept on the device (the user, 2026-12-27). It is asked of the scanner's own camera: another's stops the picture. It comes back with every fresh scanner. `DisplayCamera` has none, nor has Android.
- **A scanner can die without a word,** so one is watched (`watch`): silent for 4 s with things in view, 8 s with none, or with no camera running, it is replaced once; words must come before the next time. Still no camera: the page says it stopped. Never while a photo is taken or the scan rests.
- **A photo by our own camera changes cameras twice;** the scanner's last picture lies still over it (`holdFrame`) and always goes by itself (`PictureHold`, whose check, `scripts/scan-check/checkPictureHold.swift`, is run by hand).

## The check and the form

- `MedicationLabelCheck` asks the name, the strength, the prescriber and the pharmacy. An open name or strength holds Save; an open contact is left unlinked. What was read stands first, the open questions under it. "Add as a new one" beside a refill's match saves at once where no contact is open; else the check becomes a plain add and asks for them first. A refill keeps the pharmacy it has where the match is that shop entered twice. An answer carries the contact's id (`picked`), which stands over a match by name; a new one is saved, and undone, with the medicine.
- **Directions are never in the scan or the check,** and Add from the check saves none, with the schedule unknown: nobody saw them. Where the label printed any, a line says they aren't added from here; "Directions and schedule" opens the form with them filled, always marked "This is probably wrong" with why (`DirectionsNote`).
