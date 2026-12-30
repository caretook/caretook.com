# The listed lab tests

The common US lab tests, each with its other and Spanish names and usual units: `packages/data/src/domain/labs/` (client-safe, pure). Beside [lab results](lab-results.md).

- ✅ **The list** (`labTestList.ts`, read only through `labTestLookup.ts`). **Only what public US sources (MedlinePlus, the national labs' own test directories) confirm goes in, checked by a second reader; never LOINC or another licensed list.** A name stands for one test: one that means two ("PCR", "MMA") is left out.
- **It only offers.** A test it doesn't hold is as good, nothing is filled in or ticked by it, no unit is converted, nothing is called normal, and saved results keep their names.
- **As a name is typed** (`labTestPicks`; the by-hand form, and Jot after `labs:`): the group's own spelling where it has the test under any of its names, so its history stays one, with that unit; else the listed name, in the member's language.
- **In the scan's check** (`labQuestions`): a name a letter off a listed one is asked with that name; a doubted unit offers the test's usual ones (`labUnitsOf`).
- **"Urine or blood?"** for a bare name both have ("Glucose"), on a page that speaks of urine (`labSpecimen.ts`): asked **once a group of results**, over its rows, and the answer names them ("Glucose, Urine"; blood's stay as printed). Only what a row itself prints settles it, so a urinalysis with bare numbers asks too; in doubt a new group begins.
  - **Never settled by a heading:** it only puts the likelier answer first. Unasked: a row that tells by itself (`plainSpecimen`: "/hpf", a dipstick's word, a unit or a range only blood's has; both ways is neither), and a page all of one kind. Don't add signs or headings to ask less: a question too many is a small loss, a value under the other's name is the fault.
  - "Other" asks row by row, each with its name box. Past results ask nothing; saved ones keep their names.
- **A lab line in Jot** (`labs:` or `lab:`, colon needed; `labLine.ts`, `readLabLine`): it and all after it on the line is one entry, today all day unless it ends on a day or a time; its numbers are never times. A name is the longest listed one ("CA 125 30" is 30), else the words before the first number. A piece that can't be read whole ("250,000", a name with no value, a test said twice) makes the line a note: half a report is worse than none.
