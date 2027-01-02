# Scanning a food or drink

A package's Nutrition Facts panel and front into one Nutrition entry, from Jot. 🟡 Behind `nutritionScan`: off in production, left out of the store apps ([flags](feature-flags.md)). iPhone first. The rest: [scan-pages](scan-pages.md), [scan-check](scan-check.md).

**Not done, on purpose:** barcodes, percent daily values and servings per container are not stored; no panel of two columns is read; nothing is sent, and no photo is kept.

## Which reader has it

- **Only the panel's heading proves a food** (`isNutritionFacts`; up to two letters misread). A Supplement Facts or Drug Facts heading always wins: a protein powder prints calories and protein too, so rows alone prove nothing.
- Proved, the food reader outweighs every other (`weighNutrition`), and the medicine's own reading is unchanged: it still weighs something, so "Read it another way" saves a shake or a formula as a medicine or supplement in one tap.
- **The camera follows the first one-record reader until what is in view proves another's** (`proven` in `useScan`): once a scan, and what the first had filled goes with it ("Total Fat 8g" reads as a strength). A photo taken for a step keeps the reader it was taken for.

## The camera's steps

The camera names it "Food label". The front, then the panel, a photo each, in either order: the steps of a [long box panel](scan-bottle.md). A food's front is always photographed, never read live: no list knows its name. So while the front is asked for, a photo that isn't the panel is the front, whatever else it looks like; and a photo of the panel whose heading was lost to glare is still the panel asked for (`isNutritionPanel`). The front's photo goes along (`ScanFound.front`), so the name is asked over its own words.

## What is read (`nutritionFacts.ts`)

One serving's numbers as printed: the serving, servings per container, calories and the fourteen of `NUTRIENTS`. A name and its amount are paired as a medicine's panel pairs them (`nameNear`, `amountIn`). A unit that isn't the nutrient's own is a doubt. Two columns ("as prepared", "per container"): none of it (`unread: "columns"`), said in the check. An ingredients list or a footnote beside the panel, not under it, ends none of its rows (`isBesidePanel`).

## The check (`NutritionLabelCheck`, rules in `nutritionCheck.ts`)

`ScanReview` with `one`, as a medicine's label.

- **Always asked:** what it is (the front's words, then up to three of the group's own foods that share a whole word; may stay empty) and how much they had (a serving, the whole package where its servings were read, half, two; each says its calories). Only the second holds the save. Four answers each, where others have three (app-ux-review): what people eat varies, and a tap beats typing.
- **Asked in doubt or unread:** the serving, the calories, a nutrient whose row has no sure amount. A number nobody confirmed is not saved.
- **A drink whose serving says no volume** ("1 can") is asked its mL, as soon as it is a drink.
- **The table** is the medicines' `IngredientTable` with its own headings: one serving's amounts, never multiplied there. Its fold says how many of the fourteen the photo didn't show, less those a small panel says it leaves out (`insignificant`): those are asked by nothing and left out.
- `nutritionAsHad` (`domain/timeline`) is the one place that multiplies. A total past what an entry holds was misread: it is asked again.
