import type { CorpusPage, CorpusRow } from "./corpus.fixture";
import type { ScanLine } from "./scanText";

import { at, typed } from "./pages.fixture";

// Twenty more made-up pages for the corpus (corpus.fixture.ts), written by a reviewer's helper without reading
// the rules, their right rows before the first run: held out once, and since then pages the rules are fitted
// to like the others. They name medicines the fixtures' short list lacks, so they are read with the app's own
// (apps/web `listCorpus.test.ts`). No real person, clinic, pharmacy, portal or prescription.

const row = (name: string, strength = "", directions = "", stopped?: "stopped"): CorpusRow => ({
  name,
  strength,
  directions,
  ...(stopped && { stopped: true as const }),
});
const pasted = (text: string) => typed(...text.trim().split("\n"));
const printed = (columns: readonly number[], text: string): ScanLine[] =>
  text
    .trim()
    .split("\n")
    .flatMap((line, y) =>
      line.split(" | ").flatMap((cell, i) => (cell.trim() ? [at(columns[i] ?? 0, y, cell.trim())] : [])),
    );
const S = "stopped" as const;

export const HELDOUT: readonly CorpusPage[] = [
  {
    id: "H01DischargeSections",
    paper: "discharge",
    lines: pasted(`
RIVERBEND EXAMPLE MEDICAL CENTER
Discharge Medication Reconciliation
Patient: Orla Fennimore    DOB 05/02/1941
NEW medications - start these
Apixaban 5 mg tablet
Take 1 tablet by mouth 2 times a day.
Pantoprazole 40 mg EC tablet
Take 1 tablet by mouth every morning before breakfast.
CHANGED medications
Metoprolol tartrate 50 mg tablet
Take 1 tablet by mouth 2 times a day. Dose increased from 25 mg.
CONTINUE these medications
Atorvastatin 80 mg tablet
Take 1 tablet by mouth at bedtime.
Tamsulosin 0.4 mg capsule
Take 1 capsule by mouth daily after supper.
STOP taking these medications
Aspirin 81 mg chewable tablet
Ibuprofen 600 mg tablet
Page 2 of 4
`),
    rows: [
      row("Apixaban", "5 mg", "Take 1 tablet by mouth 2 times a day."),
      // "EC" after the strength is a part of the name, as on a label: the builder's second answer.
      row("Pantoprazole EC|Pantoprazole", "40 mg", "Take 1 tablet by mouth every morning before breakfast."),
      row(
        "Metoprolol tartrate",
        "50 mg",
        "Take 1 tablet by mouth 2 times a day. Dose increased from 25 mg.||Take 1 tablet by mouth 2 times a day.",
      ),
      row("Atorvastatin", "80 mg", "Take 1 tablet by mouth at bedtime."),
      row("Tamsulosin", "0.4 mg", "Take 1 capsule by mouth daily after supper."),
      row("Aspirin", "81 mg", "", S),
      row("Ibuprofen", "600 mg", "", S),
    ],
  },
  {
    id: "H02VisitSummary",
    paper: "doctor",
    lines: pasted(`
After Visit Summary - Cedar Hollow Family Practice
Visit date: 11/30/2026
Your Medication List as of today
acetaminophen 500 mg tablet
Commonly known as: TYLENOL
Take 2 tablets (1,000 mg total) by mouth every 8 hours as needed for pain.
amlodipine 10 mg tablet
Commonly known as: NORVASC
Take 1 tablet (10 mg total) by mouth daily.
What changed: how much to take
donepezil 10 mg tablet
Commonly known as: ARICEPT
Take 1 tablet by mouth nightly.
memantine 10 mg tablet
Commonly known as: NAMENDA
Take 1 tablet by mouth 2 (two) times daily.
sennosides 8.6 mg tablet
Commonly known as: SENOKOT
Take 2 tablets by mouth at bedtime as needed for constipation.
Where to pick up your medications
Cedar Hollow Pharmacy, 4 Example Way
`),
    rows: [
      row(
        "acetaminophen",
        "500 mg",
        "Take 2 tablets (1,000 mg total) by mouth every 8 hours as needed for pain.",
      ),
      row("amlodipine", "10 mg", "Take 1 tablet (10 mg total) by mouth daily."),
      row("donepezil", "10 mg", "Take 1 tablet by mouth nightly."),
      row("memantine", "10 mg", "Take 1 tablet by mouth 2 (two) times daily."),
      row("sennosides", "8.6 mg", "Take 2 tablets by mouth at bedtime as needed for constipation."),
    ],
  },
  {
    id: "H03PortalPrintout",
    paper: "portal",
    lines: printed(
      [0, 340, 780, 960],
      `
12/22/2026, 9:14 AM | Example Patient Portal - Medications
Name | How to take | Prescribed | Refills
escitalopram 10 mg tablet | Take 1 tablet by mouth daily | 08/14/2026 | 3
levothyroxine 88 mcg tablet | Take 1 tablet by mouth every morning | 05/01/2026 | 1
rosuvastatin 20 mg tablet | Take 1 tablet by mouth nightly | 03/22/2026 | 2
trazodone 50 mg tablet | Take 0.5 tablets by mouth at bedtime | 10/09/2026 | 0
famotidine 20 mg tablet | Take 1 tablet by mouth 2 times daily | 07/19/2026 | 5
cholecalciferol 25 mcg capsule | Take 1 capsule by mouth daily | 01/11/2026 |
https://portal.example.com/meds | 1/2
`,
    ),
    rows: [
      row("escitalopram", "10 mg", "Take 1 tablet by mouth daily"),
      row("levothyroxine", "88 mcg", "Take 1 tablet by mouth every morning"),
      row("rosuvastatin", "20 mg", "Take 1 tablet by mouth nightly"),
      row("trazodone", "50 mg", "Take 0.5 tablets by mouth at bedtime"),
      row("famotidine", "20 mg", "Take 1 tablet by mouth 2 times daily"),
      row("cholecalciferol", "25 mcg", "Take 1 capsule by mouth daily"),
    ],
  },
  {
    id: "H04PharmacyProfile",
    paper: "pharmacy",
    lines: pasted(`
BLUE HERON EXAMPLE DRUG
PATIENT MEDICATION PROFILE 01/01/2026 - 12/22/2026
FENNIMORE, ORLA
RX 4410021   12/02/2026
CLOPIDOGREL 75MG TABLETS
QTY: 30  DAYS: 30  DR. ABARA
SIG: TAKE ONE TABLET BY MOUTH EVERY DAY
RX 4410022   12/02/2026
LOSARTAN POTASSIUM 100MG TABLETS
QTY: 30  DAYS: 30  DR. ABARA
SIG: TAKE ONE TABLET BY MOUTH EVERY DAY
RX 4398810   11/18/2026
GLIPIZIDE ER 5MG TABLETS
QTY: 90  DAYS: 90  DR. QUILL
SIG: TAKE 1 TABLET BY MOUTH WITH BREAKFAST
RX 4387755   11/02/2026
OXYBUTYNIN CHLORIDE 5MG TABLETS
QTY: 60  DAYS: 30  DR. QUILL
SIG: TAKE 1 TABLET BY MOUTH TWICE DAILY
RX 4371200   10/15/2026
MIRTAZAPINE 15MG TABLETS
QTY: 30  DAYS: 30  DR. ABARA
SIG: TAKE 1 TABLET BY MOUTH AT BEDTIME
TOTAL PRESCRIPTIONS: 5
`),
    rows: [
      row("Clopidogrel", "75MG", "TAKE ONE TABLET BY MOUTH EVERY DAY"),
      row("Losartan potassium", "100MG", "TAKE ONE TABLET BY MOUTH EVERY DAY"),
      row("Glipizide ER", "5MG", "TAKE 1 TABLET BY MOUTH WITH BREAKFAST"),
      row("Oxybutynin chloride", "5MG", "TAKE 1 TABLET BY MOUTH TWICE DAILY"),
      row("Mirtazapine", "15MG", "TAKE 1 TABLET BY MOUTH AT BEDTIME"),
    ],
  },
  {
    id: "H05FamilyTyped",
    paper: "note",
    lines: pasted(`
Grandpa's pills (updated after Thanksgiving)
Morning:
Lisinopril 20mg - 1 pill
Metformin 1000mg - 1 pill with breakfast
Vitamin B12 1000mcg - 1
Finasteride 5mg - 1 pill
Night:
Simvastatin 40mg - 1 pill
Melatonin 3mg - 1 if he can't sleep
Latanoprost eye drops - 1 drop both eyes
`),
    rows: [
      // The time that heads each part is when its medicines are taken, where the line says none.
      row("Lisinopril", "20mg", "1 pill Morning"),
      row("Metformin", "1000mg", "1 pill with breakfast"),
      row("Vitamin B12", "1000mcg", "1 Morning"),
      row("Finasteride", "5mg", "1 pill Morning"),
      row("Simvastatin", "40mg", "1 pill Night"),
      row("Melatonin", "3mg", "1 if he can't sleep Night"),
      row("Latanoprost", "", "1 drop both eyes Night"),
    ],
  },
  {
    id: "H06NursingMar",
    paper: "doctor",
    lines: printed(
      [0, 330, 620, 760],
      `
SUNNY MEADOW EXAMPLE CARE HOME - MAR December 2026
Resident: T. Brackwater | Room 12B
Medication | Directions | Time | Initials
Carbidopa-Levodopa 25-100 mg tab | 1 tab PO three times daily | 0800 1400 2000
Docusate sodium 100 mg cap | 1 cap PO twice daily | 0800 2000
Quetiapine 25 mg tab | 1 tab PO at bedtime | 2000
Sertraline 100 mg tab | 1 tab PO daily | 0800
Polyethylene glycol 3350 17 g powder | Mix 17 g in 8 oz water daily | 0800
Lorazepam 0.5 mg tab | 1 tab PO q6h PRN agitation | PRN
`,
    ),
    rows: [
      row("Carbidopa-Levodopa", "25-100 mg", "1 tab PO three times daily"),
      row("Docusate sodium", "100 mg", "1 cap PO twice daily"),
      row("Quetiapine", "25 mg", "1 tab PO at bedtime"),
      row("Sertraline", "100 mg", "1 tab PO daily"),
      row("Polyethylene glycol 3350|Polyethylene glycol", "17 g", "Mix 17 g in 8 oz water daily"),
      row("Lorazepam", "0.5 mg", "1 tab PO q6h PRN agitation"),
    ],
  },
  {
    id: "H07TwoColumns",
    paper: "doctor",
    lines: [
      at(0, 0, "CURRENT MEDICATIONS"),
      at(0, 2, "Buspirone 10 mg tablet"),
      at(450, 2, "Hydralazine 25 mg tablet"),
      at(0, 3, "1 tablet twice a day"),
      at(450, 3, "1 tablet three times a day"),
      at(0, 5, "Allopurinol 100 mg tablet"),
      at(450, 5, "Isosorbide mononitrate ER 30 mg"),
      at(0, 6, "1 tablet once daily"),
      at(450, 6, "1 tablet every morning"),
      at(0, 8, "Torsemide 20 mg tablet"),
      at(450, 8, "Spironolactone 25 mg tablet"),
      at(0, 9, "2 tablets every morning"),
      at(450, 9, "1 tablet once daily"),
    ],
    rows: [
      row("Buspirone", "10 mg", "1 tablet twice a day"),
      row("Allopurinol", "100 mg", "1 tablet once daily"),
      row("Torsemide", "20 mg", "2 tablets every morning"),
      row("Hydralazine", "25 mg", "1 tablet three times a day"),
      row("Isosorbide mononitrate ER", "30 mg", "1 tablet every morning"),
      row("Spironolactone", "25 mg", "1 tablet once daily"),
    ],
  },
  {
    id: "H08PrnAndAllergies",
    paper: "doctor",
    lines: pasted(`
ALLERGIES
Sulfa (hives), Codeine (nausea)
SCHEDULED MEDICATIONS
Lamotrigine 100 mg tablet - 1 tablet twice daily
Levetiracetam 500 mg tablet - 1 tablet every 12 hours
Baclofen 10 mg tablet - 1 tablet three times daily
AS NEEDED MEDICATIONS
Ondansetron ODT 4 mg - dissolve 1 tablet on tongue every 8 hours as needed for nausea
Tramadol 50 mg tablet - 1 tablet every 6 hours as needed for severe pain
Meclizine 25 mg tablet - 1 tablet up to three times daily if dizzy
Loperamide 2 mg capsule - 2 capsules after first loose stool, then 1 after each, max 8 a day
`),
    rows: [
      row("Lamotrigine", "100 mg", "1 tablet twice daily"),
      row("Levetiracetam", "500 mg", "1 tablet every 12 hours"),
      row("Baclofen", "10 mg", "1 tablet three times daily"),
      row("Ondansetron ODT", "4 mg", "dissolve 1 tablet on tongue every 8 hours as needed for nausea"),
      row("Tramadol", "50 mg", "1 tablet every 6 hours as needed for severe pain"),
      row("Meclizine", "25 mg", "1 tablet up to three times daily if dizzy"),
      row("Loperamide", "2 mg", "2 capsules after first loose stool, then 1 after each, max 8 a day"),
    ],
  },
  {
    id: "H09Taper",
    paper: "discharge",
    lines: pasted(`
Medicines after your COPD flare
Prednisone 10 mg tablet
Take 4 tablets daily for 3 days, then 3 tablets
daily for 3 days, then 2 tablets daily for 3 days,
then 1 tablet daily for 3 days, then stop.
Azithromycin 250 mg tablet
Take 2 tablets on day 1, then 1 tablet daily on days 2-5.
Guaifenesin ER 600 mg tablet
Take 1 tablet every 12 hours for 7 days.
Tiotropium 18 mcg inhalation capsule
Inhale the contents of 1 capsule once daily.
Budesonide-formoterol 160-4.5 mcg inhaler
Inhale 2 puffs twice a day. Rinse mouth after use.
`),
    rows: [
      row(
        "Prednisone",
        "10 mg",
        "Take 4 tablets daily for 3 days, then 3 tablets daily for 3 days, then 2 tablets daily for 3 days, then 1 tablet daily for 3 days, then stop.",
      ),
      row("Azithromycin", "250 mg", "Take 2 tablets on day 1, then 1 tablet daily on days 2-5."),
      row("Guaifenesin ER", "600 mg", "Take 1 tablet every 12 hours for 7 days."),
      row("Tiotropium", "18 mcg", "Inhale the contents of 1 capsule once daily."),
      row(
        "Budesonide-formoterol",
        "160-4.5 mcg",
        "Inhale 2 puffs twice a day. Rinse mouth after use.||Inhale 2 puffs twice a day.",
      ),
    ],
  },
  {
    id: "H10Insulin",
    paper: "note",
    lines: pasted(`
Diabetes medicines
Insulin glargine 100 units/mL pen
Inject 22 units under the skin at bedtime.
Insulin lispro 100 units/mL pen
Inject before meals per sliding scale:
BG 150-200: 2 units
BG 201-250: 4 units
BG 251-300: 6 units
Over 300: call the nurse
Metformin ER 500 mg tablet
Take 2 tablets with supper.
Empagliflozin 10 mg tablet
Take 1 tablet every morning.
Glucose 4 g chewable tablet
Chew 4 tablets for blood sugar under 70.
`),
    rows: [
      row("Insulin glargine", "100 units/mL", "Inject 22 units under the skin at bedtime."),
      row(
        "Insulin lispro",
        "100 units/mL",
        "Inject before meals per sliding scale: BG 150-200: 2 units BG 201-250: 4 units BG 251-300: 6 units Over 300: call the nurse||Inject before meals per sliding scale:",
      ),
      row("Metformin ER", "500 mg", "Take 2 tablets with supper."),
      row("Empagliflozin", "10 mg", "Take 1 tablet every morning."),
      row("Glucose", "4 g", "Chew 4 tablets for blood sugar under 70."),
    ],
  },
  {
    id: "H11DropsPatches",
    paper: "doctor",
    lines: pasted(`
Eye drops, patches and creams
1) Timolol 0.5% eye drops
   Instill 1 drop in left eye twice daily
2) Brimonidine 0.2% eye drops
   Instill 1 drop in left eye three times daily
3) Fentanyl 12 mcg/hr patch
   Apply 1 patch every 72 hours
4) Lidocaine 5% patch
   Apply to lower back for up to 12 hours a day
5) Rivastigmine 4.6 mg/24 hr patch
   Apply 1 patch daily, remove the old one
6) Nystatin 100,000 units/g cream
   Apply to rash twice daily
`),
    rows: [
      row("Timolol", "0.5%", "Instill 1 drop in left eye twice daily"),
      row("Brimonidine", "0.2%", "Instill 1 drop in left eye three times daily"),
      row("Fentanyl", "12 mcg/hr", "Apply 1 patch every 72 hours"),
      row("Lidocaine", "5%", "Apply to lower back for up to 12 hours a day"),
      row("Rivastigmine", "4.6 mg/24 hr", "Apply 1 patch daily, remove the old one"),
      row("Nystatin", "100,000 units/g", "Apply to rash twice daily"),
    ],
  },
  {
    id: "H12BrandBrackets",
    paper: "portal",
    lines: pasted(`
My medicine list
Eliquis (apixaban) 2.5 mg tablet
Take 1 tablet twice a day
Entresto (sacubitril-valsartan) 24-26 mg tablet
Take 1 tablet twice a day
Coreg (carvedilol) 6.25 mg tablet
Take 1 tablet twice a day with food
Lasix (furosemide) 40 mg tablet
Take 1 tablet every morning
Farxiga (dapagliflozin) 10 mg tablet
Take 1 tablet every day
Percocet (oxycodone-acetaminophen) 5-325 mg tablet
Take 1 tablet every 6 hours as needed
`),
    rows: [
      row("Eliquis|Apixaban", "2.5 mg", "Take 1 tablet twice a day"),
      row("Entresto|Sacubitril-valsartan", "24-26 mg", "Take 1 tablet twice a day"),
      row("Coreg|Carvedilol", "6.25 mg", "Take 1 tablet twice a day with food"),
      row("Lasix|Furosemide", "40 mg", "Take 1 tablet every morning"),
      row("Farxiga|Dapagliflozin", "10 mg", "Take 1 tablet every day"),
      row("Percocet|Oxycodone-acetaminophen", "5-325 mg", "Take 1 tablet every 6 hours as needed"),
    ],
  },
  {
    id: "H13DiscontinuedReasons",
    paper: "doctor",
    lines: pasted(`
Active Medications
Citalopram 20 mg tablet - take 1 tablet daily
Alendronate 70 mg tablet - take 1 tablet weekly on Sunday
Calcium carbonate 600 mg tablet - take 1 tablet twice daily
Discontinued Medications
Amitriptyline 25 mg tablet - stopped 9/12/2026, falls
Naproxen 500 mg tablet - stopped 10/03/2026, kidney function
Zolpidem 5 mg tablet - stopped 6/30/2026, confusion
Nitrofurantoin 100 mg capsule - course finished 11/02/2026
`),
    rows: [
      row("Citalopram", "20 mg", "take 1 tablet daily"),
      row("Alendronate", "70 mg", "take 1 tablet weekly on Sunday"),
      row("Calcium carbonate", "600 mg", "take 1 tablet twice daily"),
      row("Amitriptyline", "25 mg", "", S),
      row("Naproxen", "500 mg", "", S),
      row("Zolpidem", "5 mg", "", S),
      row("Nitrofurantoin", "100 mg", "", S),
    ],
  },
  {
    id: "H14Misreads",
    paper: "pharmacy",
    lines: pasted(`
Medicati0n List
Lisinopri1 10 mg tablet
Take 1 tab1et by mouth daily
Atorvastatln 20 mg tablet
Take 1 tablet at bedtime
Metf0rmin 500 mg tablet
Take 1 tablet twice daily
Omeprazole 2O mg capsule
Take 1 capsule daily
Gabapentin
100 mg capsule
Take 1 capsule at bedtime
Warfarin 2.5 mg tab1et
Take 1 tablet every evening
`),
    rows: [
      row("Lisinopril|?Lisinopri1", "10 mg", "Take 1 tab1et by mouth daily||Take 1 tablet by mouth daily"),
      row("Atorvastatin|?Atorvastatln", "20 mg", "Take 1 tablet at bedtime"),
      row("Metformin|?Metf0rmin", "500 mg", "Take 1 tablet twice daily"),
      row("Omeprazole", "20 mg", "Take 1 capsule daily"),
      row("Gabapentin", "100 mg", "Take 1 capsule at bedtime"),
      row("Warfarin", "2.5 mg", "Take 1 tablet every evening"),
    ],
  },
  {
    id: "H15SplitRowsTable",
    paper: "portal",
    lines: printed(
      [0, 300, 420, 760],
      `
Medication | Dose | Instructions | Status
Hydroxyzine HCl | 25 mg | Take 1 tablet every 8 hours as | Active
 | | needed for itching |
Cetirizine | 10 mg | Take 1 tablet daily | Active
Montelukast | 10 mg | Take 1 tablet every evening | Active
Cephalexin | 500 mg | Take 1 capsule 4 times daily | Completed
Fluticasone | 50 mcg | 2 sprays in each nostril daily | Active
Meloxicam | 15 mg | Take 1 tablet daily | Discontinued
`,
    ),
    rows: [
      row("Hydroxyzine HCl", "25 mg", "Take 1 tablet every 8 hours as needed for itching"),
      row("Cetirizine", "10 mg", "Take 1 tablet daily"),
      row("Montelukast", "10 mg", "Take 1 tablet every evening"),
      row("Cephalexin", "500 mg", "Take 1 capsule 4 times daily", S),
      row("Fluticasone", "50 mcg", "2 sprays in each nostril daily"),
      row("Meloxicam", "15 mg", "Take 1 tablet daily", S),
    ],
  },
  {
    id: "H16NoMedsSections",
    paper: "discharge",
    lines: pasted(`
Discharge Summary
New Medications
None
Medications to Stop
No medications to stop.
Medications to Continue
Levothyroxine 50 mcg tablet
1 tablet daily before breakfast
Ferrous sulfate 325 mg tablet
1 tablet every other day
Folic acid 1 mg tablet
1 tablet daily
Thiamine 100 mg tablet
1 tablet daily
Magnesium oxide 400 mg tablet
1 tablet twice daily
Diet: regular. Activity: as tolerated.
`),
    rows: [
      row("Levothyroxine", "50 mcg", "1 tablet daily before breakfast"),
      row("Ferrous sulfate", "325 mg", "1 tablet every other day"),
      row("Folic acid", "1 mg", "1 tablet daily"),
      row("Thiamine", "100 mg", "1 tablet daily"),
      row("Magnesium oxide", "400 mg", "1 tablet twice daily"),
    ],
  },
  {
    id: "H17FamilySentences",
    paper: "note",
    lines: pasted(`
Hi Dana, here is what Mom is on right now:
1. Eliquis 5mg, twice a day
2. Digoxin 125 mcg, one in the morning
3. Lasix 20 mg, mornings only
4. Klor-Con 10 mEq, with the Lasix
5. Tylenol 650 mg, when her knees hurt
6. Ambien - the doctor stopped this in October
Call me if you have questions!
`),
    rows: [
      row("Eliquis", "5mg", "twice a day"),
      row("Digoxin", "125 mcg", "one in the morning"),
      row("Lasix", "20 mg", "mornings only"),
      row("Klor-Con", "10 mEq", "with the Lasix"),
      row("Tylenol", "650 mg", "when her knees hurt"),
      row("Ambien", "", "", S),
    ],
  },
  {
    id: "H18NumberedSigColon",
    paper: "doctor",
    lines: pasted(`
MEDICATION SUMMARY                                   Page 1
1. Name: Venlafaxine XR 75 mg capsule
   Directions: Take 1 capsule daily with food
   Reason: mood
2. Name: Pregabalin 75 mg capsule
   Directions: Take 1 capsule twice daily
   Reason: nerve pain
3. Name: Solifenacin 5 mg tablet
   Directions: Take 1 tablet daily
   Reason: bladder
4. Name: Ropinirole 0.25 mg tablet
   Directions: Take 1 tablet 2 hours before bed
   Reason: restless legs
5. Name: Lactulose 10 g/15 mL solution
   Directions: Take 30 mL by mouth twice daily
   Reason: liver
`),
    rows: [
      row("Venlafaxine XR", "75 mg", "Take 1 capsule daily with food"),
      row("Pregabalin", "75 mg", "Take 1 capsule twice daily"),
      row("Solifenacin", "5 mg", "Take 1 tablet daily"),
      row("Ropinirole", "0.25 mg", "Take 1 tablet 2 hours before bed"),
      row("Lactulose", "10 g/15 mL", "Take 30 mL by mouth twice daily"),
    ],
  },
  {
    id: "H19AvsStatusColumns",
    paper: "discharge",
    lines: printed(
      [0, 420],
      `
Medication | What to do
Amiodarone 200 mg tablet | CONTINUE
Take 1 tablet daily
Diltiazem CD 120 mg capsule | STOP
Take 1 capsule daily
Sacubitril-valsartan 49-51 mg tablet | NEW
Take 1 tablet twice daily
Potassium chloride ER 20 mEq tablet | CHANGE
Take 1 tablet twice daily
Albuterol 90 mcg inhaler | CONTINUE
Inhale 2 puffs every 4 hours as needed
`,
    ),
    rows: [
      row("Amiodarone", "200 mg", "Take 1 tablet daily"),
      row("Diltiazem CD", "120 mg", "Take 1 capsule daily", S),
      row("Sacubitril-valsartan", "49-51 mg", "Take 1 tablet twice daily"),
      row("Potassium chloride ER", "20 mEq", "Take 1 tablet twice daily"),
      row("Albuterol", "90 mcg", "Inhale 2 puffs every 4 hours as needed"),
    ],
  },
  {
    id: "H20ClinicTable",
    paper: "doctor",
    lines: pasted(`
Lakeside Example Neurology
Medication\tStrength\tSig\tLast reviewed
Donepezil\t5 mg\t1 po qhs\t12/01/2026
Sinemet (carbidopa-levodopa)\t10-100 mg\t1.5 tabs po tid\t12/01/2026
Melatonin\t5 mg\t1 po qhs prn\t12/01/2026
Clonazepam\t0.5 mg\t0.5 tab po qhs\t12/01/2026
Midodrine\t2.5 mg\t1 po bid, hold if SBP > 160\t12/01/2026
Atenolol-chlorthalidone\t50-25 mg\t1 po daily\t12/01/2026
Aspirin EC\t81 mg\t1 po daily\t12/01/2026
Electronically signed by N. Placeholder, MD
`),
    rows: [
      row("Donepezil", "5 mg", "1 po qhs"),
      row("Sinemet|Carbidopa-levodopa", "10-100 mg", "1.5 tabs po tid"),
      row("Melatonin", "5 mg", "1 po qhs prn"),
      row("Clonazepam", "0.5 mg", "0.5 tab po qhs"),
      row("Midodrine", "2.5 mg", "1 po bid, hold if SBP > 160"),
      row("Atenolol-chlorthalidone", "50-25 mg", "1 po daily"),
      row("Aspirin EC|Aspirin", "81 mg", "1 po daily"),
    ],
  },
];
