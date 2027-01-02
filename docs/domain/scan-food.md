# Scanning a food or drink

A package's Nutrition Facts panel and front into one Nutrition entry, from Jot. 🟡 Behind `nutritionScan`: off in production, left out of the store apps ([flags](feature-flags.md)). iPhone first. The rest: [scan-pages](scan-pages.md), [scan-check](scan-check.md).

**Not done, on purpose:** barcodes, percent daily values and servings per container are not stored; no panel of two columns is read; nothing is sent, and no photo is kept.

## Which reader has it

- **Only the panel's heading proves a food** (`isNutritionFacts`; up to two letters misread). A Supplement Facts or Drug Facts heading always wins: a protein powder prints calories and protein too, so rows alone prove nothing.
- Proved, the food reader outweighs every other (`weighNutrition`), and the medicine's own reading is unchanged: it still weighs something, so "Read it another way" saves a shake or a formula as a medicine or supplement in one tap.
- **The camera follows the first one-record reader until what is in view proves another's** (`proven` in `useScan`): once a scan, and what the first had filled goes with it ("Total Fat 8g" reads as a strength). A photo taken for a step keeps the reader it was taken for.

## The camera's steps

The camera names it "Food label". One behavior with a [long box panel](scan-bottle.md) (the user, 2027-01-02): read live first, else the panel's photo, then one turn to the front.

- **Read live, no photo** (`isAllRead` in `nutritionSeen.ts`): the heading read, one column, and the serving, the calories and all fourteen nutrients each read alike in two looks with their own unit, no doubt and no rival, or named as what the panel has no significant source of. One never seen is missing, not absent. Once whole it is settled: no later look undoes it. Nothing of it is asked.
- **Anything less: the photo**, at once for a whole panel that stands still, else after 3 s in view, and no way back to live. Skipped, what was sure stands and the rest is asked over its words.
- **The front is read live, never photographed by itself.** Its step ends 4 s after its first words are in view, sooner once a name has stood 2 s and no size is owed (`owes`). A front shown before the panel counts: the medicine reader's last views go on to the food's (`recent`). While it is asked for, a photo that isn't the panel is the front; a photo of the panel whose heading was lost to glare is still the panel (`isNutritionPanel`).
- **The name is one we know, or none** (`foodNamer`): the group's own foods, then our list (`foodList.ts`, English and Spanish, no numbers; the form's What suggests it too). A name inside a longer one is none ("butter" in "peanut butter"), and a food goes before a flavor ("yogurt", not "strawberry"). A brand is never filled in, only offered: the front's large rows together, then each (`printedNames`), written as a name is, a word mended only to the one listed word that looks like it. What a package claims ("Since 1932", "good source of"), what is left of such a row and what sweetens it ("cane sugar") are no guess.
- **A can's size** (`packageVolume`): where the panel is one serving that says no volume and no weight ("1 can"), the front's net contents in mL are its amount and make it a drink. Never where a weight is printed ("1 cup (90g)"): a tub of ice cream says fluid ounces on its front too. Two lines that disagree, a claim ("per 8 fl oz") or a multipack's count give none, and the check asks. Where neither panel nor size says, the name does: each on the list is a food or a drink. A serving by the spoon ("2 tsp (10mL)") is a food's, whatever its mL (`isDrunk`).

## What is read (`nutritionFacts.ts`)

One serving's numbers as printed: the serving, servings per container, calories and the fourteen of `NUTRIENTS`. A name and its amount are paired as a medicine's panel pairs them (`nameNear`, `amountIn`). A unit that isn't the nutrient's own is a doubt. A small package prints its facts as one text over several lines ("Sodium 190mg (8% DV), Total" and "Carb. 1g"): read by its commas and brackets (`runningIn`), a name never paired with an amount over a line that wasn't read. Two columns ("as prepared", "per container"): none of it (`unread: "columns"`), said in the check. An ingredients list or a footnote beside the panel, not under it, ends none of its rows (`isBesidePanel`).

## The check (`NutritionLabelCheck`, rules in `nutritionCheck.ts`)

`ScanReview` with `one`, as a medicine's label.

- **Always asked:** what it is (three guesses at most: the name its front's words gave, the group's own foods that share a whole word, then the printed rows, which always have a place; may stay empty) and how much they had (a serving, the whole package where its servings were read, half, two; each says its calories). Only the second holds the save, and it has four answers where others have three (app-ux-review): what people eat varies, and a tap beats typing.
- **Asked in doubt or unread:** the serving, the calories, a nutrient whose row has no sure amount. A number nobody confirmed is not saved. Pick first, type last: its answers are every reading of it, three at most (`rivals`: other looks', the camera's where the photo's is in doubt, a misread unit mended, "89" as 8 g). Never one made up; with none, it is typed.
- **A drink whose serving says no volume** ("1 can") and whose front gave no size is asked its mL, as soon as it is a drink: its kitchen measure or its share of the front's size to pick (`volumeGuesses`).
- **The table** is the medicines' `IngredientTable` with its own headings: one serving's amounts, never multiplied there. It has a line for what was read or is asked; the rest of the fourteen are named in one quiet line under it, which opens theirs to add one, less those a small panel says it leaves out (`insignificant`).
- `nutritionAsHad` (`domain/timeline`) is the one place that multiplies. A total past what an entry holds was misread: it is asked again.
