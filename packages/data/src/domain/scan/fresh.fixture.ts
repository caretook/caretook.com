import type { CorpusPage, CorpusRow } from "./corpus.fixture";
import type { ScanLine } from "./scanText";

import { at, typed } from "./pages.fixture";

// The reviewer's second held-out set (review 28): 20 made-up pages of kinds unlike the others (a hospice kit,
// a dialysis list, a transplant grid, a blister-pack schedule, a letter, a wallet card), their right rows
// written before the rules first read them. Held out they scored 444 of 572 with the app's names: what to
// expect of a page of a kind nobody wrote down. Since then the rules are fitted to them as to the rest.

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
      line.split("|").flatMap((cell, i) => (cell.trim() ? [at(columns[i] ?? 0, y, cell.trim())] : [])),
    );
const S = "stopped" as const;

export const FRESH: readonly CorpusPage[] = [
  {
    id: "F01HospiceKit",
    paper: "doctor",
    lines: pasted(`
WILLOWMERE EXAMPLE HOSPICE
Comfort Kit - keep in refrigerator
For: Ines Harrowgate
Call the nurse before using: (555) 014-2290
Morphine sulfate 20 mg/mL oral solution
For pain or shortness of breath: 0.25 mL under the tongue every 2 hours as needed
Lorazepam 2 mg/mL oral concentrate
For anxiety: 0.25 mL under the tongue every 4 hours as needed
Haloperidol 2 mg/mL solution
For nausea or agitation: 0.5 mL by mouth every 6 hours as needed
Atropine 1% eye drops
For wet breathing: 2 drops under the tongue every 4 hours as needed
Acetaminophen 650 mg suppository
For fever: 1 suppository rectally every 6 hours as needed
Bisacodyl 10 mg suppository
For constipation: 1 suppository rectally daily as needed
Prochlorperazine 10 mg tablet
For nausea: 1 tablet every 6 hours as needed
`),
    rows: [
      row(
        "Morphine sulfate",
        "20 mg/mL",
        "For pain or shortness of breath: 0.25 mL under the tongue every 2 hours as needed||0.25 mL under the tongue every 2 hours as needed",
      ),
      row(
        "Lorazepam",
        "2 mg/mL",
        "For anxiety: 0.25 mL under the tongue every 4 hours as needed||0.25 mL under the tongue every 4 hours as needed",
      ),
      row(
        "Haloperidol",
        "2 mg/mL",
        "For nausea or agitation: 0.5 mL by mouth every 6 hours as needed||0.5 mL by mouth every 6 hours as needed",
      ),
      row(
        "Atropine",
        "1%",
        "For wet breathing: 2 drops under the tongue every 4 hours as needed||2 drops under the tongue every 4 hours as needed",
      ),
      row(
        "Acetaminophen",
        "650 mg",
        "For fever: 1 suppository rectally every 6 hours as needed||1 suppository rectally every 6 hours as needed",
      ),
      row(
        "Bisacodyl",
        "10 mg",
        "For constipation: 1 suppository rectally daily as needed||1 suppository rectally daily as needed",
      ),
      row(
        "Prochlorperazine",
        "10 mg",
        "For nausea: 1 tablet every 6 hours as needed||1 tablet every 6 hours as needed",
      ),
    ],
  },
  {
    id: "F02VaList",
    paper: "pharmacy",
    lines: pasted(`
DEPARTMENT OF VETERANS AFFAIRS (EXAMPLE CLINIC)
Active Outpatient Medications
Name: HOLLOWAY, BERNARD
Outpatient Medications                                Status
1) AMLODIPINE BESYLATE 10MG TAB   Qty: 90 for 90 days   ACTIVE
   Sig: TAKE ONE TABLET BY MOUTH EVERY DAY FOR BLOOD PRESSURE
2) PRAZOSIN HCL 2MG CAP   Qty: 90 for 90 days   ACTIVE
   Sig: TAKE ONE CAPSULE BY MOUTH AT BEDTIME FOR NIGHTMARES
3) SERTRALINE HCL 100MG TAB   Qty: 45 for 90 days   ACTIVE
   Sig: TAKE ONE-HALF TABLET BY MOUTH EVERY DAY
4) GABAPENTIN 400MG CAP   Qty: 270 for 90 days   SUSPENDED
   Sig: TAKE ONE CAPSULE BY MOUTH THREE TIMES A DAY
5) ATORVASTATIN CALCIUM 80MG TAB   Qty: 45 for 90 days   ACTIVE
   Sig: TAKE ONE-HALF TABLET BY MOUTH AT BEDTIME FOR CHOLESTEROL
6) CYCLOBENZAPRINE HCL 10MG TAB   Qty: 30 for 30 days   EXPIRED
   Sig: TAKE ONE TABLET BY MOUTH THREE TIMES A DAY AS NEEDED
Non-VA Medications
Non-VA FISH OIL 1000MG CAP
   TAKE ONE CAPSULE BY MOUTH DAILY
`),
    rows: [
      row("Amlodipine besylate|Amlodipine", "10MG", "TAKE ONE TABLET BY MOUTH EVERY DAY FOR BLOOD PRESSURE"),
      row("Prazosin HCl|Prazosin", "2MG", "TAKE ONE CAPSULE BY MOUTH AT BEDTIME FOR NIGHTMARES"),
      row("Sertraline HCl|Sertraline", "100MG", "TAKE ONE-HALF TABLET BY MOUTH EVERY DAY"),
      row("Gabapentin", "400MG", "TAKE ONE CAPSULE BY MOUTH THREE TIMES A DAY"),
      row(
        "Atorvastatin calcium|Atorvastatin",
        "80MG",
        "TAKE ONE-HALF TABLET BY MOUTH AT BEDTIME FOR CHOLESTEROL",
      ),
      row(
        "Cyclobenzaprine HCl|Cyclobenzaprine",
        "10MG",
        "TAKE ONE TABLET BY MOUTH THREE TIMES A DAY AS NEEDED",
        S,
      ),
      row("Fish oil", "1000MG", "TAKE ONE CAPSULE BY MOUTH DAILY"),
    ],
  },
  {
    id: "F03Dialysis",
    paper: "doctor",
    lines: printed(
      [0, 320, 440, 800],
      `
Harbor Point Example Dialysis - Home Medication Review
Patient: R. Okonjo | Schedule: Mon Wed Fri
Drug | Dose | How taken | Why
Sevelamer carbonate | 800 mg | 2 tablets with each meal | phosphorus
Cinacalcet | 30 mg | 1 tablet daily with supper | PTH
Calcitriol | 0.25 mcg | 1 capsule three times a week | bone
Midodrine | 10 mg | 1 tablet before dialysis | low BP
B complex with vitamin C | | 1 tablet daily after dialysis | vitamin
Lanthanum | 500 mg | chew 1 tablet with snacks | phosphorus
Carvedilol | 12.5 mg | 1 tablet twice daily, skip morning of dialysis | heart
Epoetin alfa | 4,000 units | given at dialysis | anemia
`,
    ),
    rows: [
      row("Sevelamer carbonate|Sevelamer", "800 mg", "2 tablets with each meal"),
      row("Cinacalcet", "30 mg", "1 tablet daily with supper"),
      row("Calcitriol", "0.25 mcg", "1 capsule three times a week"),
      row("Midodrine", "10 mg", "1 tablet before dialysis"),
      row("?B complex with vitamin C", "", "1 tablet daily after dialysis"),
      row("?Lanthanum", "500 mg", "chew 1 tablet with snacks"),
      row("Carvedilol", "12.5 mg", "1 tablet twice daily, skip morning of dialysis"),
      row("Epoetin alfa", "4,000 units", "given at dialysis"),
    ],
  },
  {
    id: "F04Paediatric",
    paper: "doctor",
    lines: pasted(`
Little Lantern Example Pediatrics
Medicine plan for Juniper (age 4)  Weight: 16.2 kg
Amoxicillin 400 mg/5 mL suspension
Give 9 mL by mouth two times a day for 10 days
(90 mg/kg/day)
Cetirizine 1 mg/mL syrup
Give 2.5 mL by mouth once a day
Ibuprofen 100 mg/5 mL suspension
Give 8 mL every 6 hours if needed for fever
Acetaminophen 160 mg/5 mL liquid
Give 7.5 mL every 4 hours if needed. No more than 5 doses a day.
Prednisolone 15 mg/5 mL solution
Give 5.4 mL once a day for 5 days
Albuterol 2.5 mg/3 mL nebulizer solution
Use 1 vial in nebulizer every 4 hours as needed for wheeze
`),
    rows: [
      row(
        "Amoxicillin",
        "400 mg/5 mL",
        "Give 9 mL by mouth two times a day for 10 days (90 mg/kg/day)||Give 9 mL by mouth two times a day for 10 days",
      ),
      row("Cetirizine", "1 mg/mL", "Give 2.5 mL by mouth once a day"),
      row("Ibuprofen", "100 mg/5 mL", "Give 8 mL every 6 hours if needed for fever"),
      row(
        "Acetaminophen",
        "160 mg/5 mL",
        "Give 7.5 mL every 4 hours if needed. No more than 5 doses a day.||Give 7.5 mL every 4 hours if needed.",
      ),
      row("Prednisolone", "15 mg/5 mL", "Give 5.4 mL once a day for 5 days"),
      row("Albuterol", "2.5 mg/3 mL", "Use 1 vial in nebulizer every 4 hours as needed for wheeze"),
    ],
  },
  {
    id: "F05Transplant",
    paper: "doctor",
    lines: printed(
      [0, 360, 500, 620, 900],
      `
STONEBRIDGE EXAMPLE TRANSPLANT CLINIC
Kidney transplant medicine schedule | | | | Updated 12/15/2026
Medicine | Strength | 9 AM | 9 PM | Notes
Tacrolimus | 1 mg | 3 caps | 3 caps | level Mondays
Mycophenolate mofetil | 500 mg | 2 tabs | 2 tabs |
Prednisone | 5 mg | 1 tab | | with food
Valganciclovir | 450 mg | 1 tab | |
Sulfamethoxazole-trimethoprim | 400-80 mg | 1 tab | |
Magnesium oxide | 400 mg | 1 tab | 1 tab |
Famotidine | 20 mg | | 1 tab |
`,
    ),
    rows: [
      row("Tacrolimus", "1 mg", "9 AM 3 caps, 9 PM 3 caps||3 caps 9 AM, 3 caps 9 PM||3 caps 3 caps"),
      row(
        "Mycophenolate mofetil|Mycophenolate",
        "500 mg",
        "9 AM 2 tabs, 9 PM 2 tabs||2 tabs 9 AM, 2 tabs 9 PM||2 tabs 2 tabs",
      ),
      row("Prednisone", "5 mg", "9 AM 1 tab||1 tab 9 AM||1 tab||9 AM 1 tab with food||1 tab with food"),
      row("Valganciclovir", "450 mg", "9 AM 1 tab||1 tab 9 AM||1 tab"),
      row("Sulfamethoxazole-trimethoprim", "400-80 mg", "9 AM 1 tab||1 tab 9 AM||1 tab"),
      row("Magnesium oxide", "400 mg", "9 AM 1 tab, 9 PM 1 tab||1 tab 9 AM, 1 tab 9 PM||1 tab 1 tab"),
      row("Famotidine", "20 mg", "9 PM 1 tab||1 tab 9 PM||1 tab"),
    ],
  },
  {
    id: "F06OncologyCycle",
    paper: "doctor",
    lines: pasted(`
Juniper Ridge Example Cancer Center
Treatment plan - Cycle 3 of 6 (21-day cycle)
Oral chemotherapy
Capecitabine 500 mg tablet
Take 3 tablets twice daily on days 1-14, then 7 days off.
Supportive medicines
Dexamethasone 4 mg tablet
Take 2 tablets daily on days 2, 3 and 4 of each cycle.
Ondansetron 8 mg tablet
Take 1 tablet every 8 hours as needed for nausea.
Olanzapine 5 mg tablet
Take 1 tablet at bedtime on days 1-4.
Loperamide 2 mg tablet
Take as directed for diarrhea.
Urea 10% cream
Apply to hands and feet twice daily.
Next infusion: 01/04/2027 at 10:15 AM
`),
    rows: [
      row("Capecitabine", "500 mg", "Take 3 tablets twice daily on days 1-14, then 7 days off."),
      row("Dexamethasone", "4 mg", "Take 2 tablets daily on days 2, 3 and 4 of each cycle."),
      row("Ondansetron", "8 mg", "Take 1 tablet every 8 hours as needed for nausea."),
      row("Olanzapine", "5 mg", "Take 1 tablet at bedtime on days 1-4."),
      row("Loperamide", "2 mg", "Take as directed for diarrhea."),
      row("Urea", "10%", "Apply to hands and feet twice daily."),
    ],
  },
  {
    id: "F07BlisterGrid",
    paper: "pharmacy",
    lines: printed(
      [0, 340, 470, 580, 690, 810],
      `
MARIGOLD EXAMPLE PHARMACY - Weekly blister pack
Prepared for: Edwin Castellane | Week of 12/21/2026
Medication | Strength | Morning | Noon | Evening | Bedtime
Metformin | 850 mg | 1 | | 1 |
Gliclazide MR | 30 mg | 1 | | |
Ramipril | 5 mg | 1 | | |
Bisoprolol | 2.5 mg | 1 | | |
Pravastatin | 40 mg | | | | 1
Quetiapine | 25 mg | | | | 2
Carbidopa-Levodopa | 25-100 mg | 1 | 1 | 1 |
Vitamin D3 | 1000 IU | | 1 | |
`,
    ),
    rows: [
      row("Metformin", "850 mg", "Morning 1, Evening 1||1 morning, 1 evening||1 1"),
      row("?Gliclazide MR|?Gliclazide", "30 mg", "Morning 1||1 morning||1"),
      row("Ramipril", "5 mg", "Morning 1||1 morning||1"),
      row("Bisoprolol", "2.5 mg", "Morning 1||1 morning||1"),
      row("Pravastatin", "40 mg", "Bedtime 1||1 bedtime||1 at bedtime||1"),
      row("Quetiapine", "25 mg", "Bedtime 2||2 bedtime||2 at bedtime||2"),
      row(
        "Carbidopa-Levodopa",
        "25-100 mg",
        "Morning 1, Noon 1, Evening 1||1 morning, 1 noon, 1 evening||1 1 1",
      ),
      row("Vitamin D3", "1000 IU", "Noon 1||1 noon||1"),
    ],
  },
  {
    id: "F08MailOrder",
    paper: "pharmacy",
    lines: pasted(`
PineCrate Example Mail Pharmacy
Your refill summary
Member: Lottie Vance   Member ID: XJ0000555
Order #88-2210 shipped 12/18/2026
TELMISARTAN 40 MG TABLET
90 tablets / 90 day supply
Refills remaining: 3   Copay: $0.00
EZETIMIBE 10 MG TABLET
90 tablets / 90 day supply
Refills remaining: 1   Copay: $10.00
LEVOTHYROXINE SODIUM 112 MCG TABLET
90 tablets / 90 day supply
Refills remaining: 0 - we will contact your doctor
DULOXETINE HCL DR 60 MG CAPSULE
90 capsules / 90 day supply
Refills remaining: 2   Copay: $12.50
CLOPIDOGREL 75 MG TABLET
Not shipped - refill too soon. Next fill date 01/09/2027
Questions? Call 1-800-555-0144
`),
    rows: [
      row("Telmisartan", "40 MG"),
      row("Ezetimibe", "10 MG"),
      row("Levothyroxine sodium|Levothyroxine", "112 MCG"),
      row("Duloxetine HCl DR|Duloxetine DR|Duloxetine", "60 MG"),
      row("Clopidogrel", "75 MG"),
    ],
  },
  {
    id: "F09HomeHealthVisit",
    paper: "note",
    lines: pasted(`
Home Health Visit Note 12/19/26 - RN T. Abernathy
Client: Mr. P. Quillfeather
BP 132/78  HR 68  Temp 98.1
Meds reconciled with bottles in home:
- Warfarin 3 mg PO q evening (INR 2.4 today)
- Metoprolol succinate 50 mg PO daily
- Furosemide 40 mg PO BID
- Potassium chloride 20 mEq PO daily
- Finasteride 5 mg PO daily
- Tamsulosin 0.4 mg PO qhs
- Senna-docusate 8.6-50 mg 2 tabs PO qhs PRN
- Nitroglycerin 0.4 mg SL q5min PRN chest pain, max 3
Skin intact. Next visit Tuesday.
`),
    rows: [
      row("Warfarin", "3 mg", "PO q evening"),
      row("Metoprolol succinate|Metoprolol", "50 mg", "PO daily"),
      row("Furosemide", "40 mg", "PO BID"),
      row("Potassium chloride", "20 mEq", "PO daily"),
      row("Finasteride", "5 mg", "PO daily"),
      row("Tamsulosin", "0.4 mg", "PO qhs"),
      row("Senna-docusate", "8.6-50 mg", "2 tabs PO qhs PRN"),
      row("Nitroglycerin", "0.4 mg", "SL q5min PRN chest pain, max 3"),
    ],
  },
  {
    id: "F10EmergencyRx",
    paper: "discharge",
    lines: pasted(`
NORTHGATE EXAMPLE EMERGENCY DEPARTMENT
You were seen for: Cellulitis of left leg
Your new prescriptions
Cephalexin (KEFLEX) 500 mg capsule
  Sig: Take 1 capsule (500 mg total) by mouth 4 (four) times a day for 7 days.
  Quantity: 28 capsule   Refills: 0
Sulfamethoxazole-trimethoprim (BACTRIM DS) 800-160 mg tablet
  Sig: Take 1 tablet by mouth 2 (two) times a day for 7 days.
  Quantity: 14 tablet   Refills: 0
Oxycodone (ROXICODONE) 5 mg immediate release tablet
  Sig: Take 1 tablet by mouth every 6 (six) hours as needed for severe pain for up to 3 days.
  Quantity: 8 tablet   Refills: 0
Naloxone (NARCAN) 4 mg/actuation nasal spray
  Sig: 1 spray in one nostril as needed for opioid overdose.
  Quantity: 2 each   Refills: 0
Return to the emergency department if you have fever or spreading redness.
`),
    rows: [
      row(
        "Cephalexin|Keflex",
        "500 mg",
        "Take 1 capsule (500 mg total) by mouth 4 (four) times a day for 7 days.",
      ),
      row(
        "Sulfamethoxazole-trimethoprim|Bactrim DS|Bactrim",
        "800-160 mg",
        "Take 1 tablet by mouth 2 (two) times a day for 7 days.",
      ),
      row(
        "Oxycodone immediate-release|Oxycodone|Roxicodone",
        "5 mg",
        "Take 1 tablet by mouth every 6 (six) hours as needed for severe pain for up to 3 days.",
      ),
      row("Naloxone|Narcan", "4 mg/actuation", "1 spray in one nostril as needed for opioid overdose."),
    ],
  },
  {
    id: "F11SpecialistLetter",
    paper: "doctor",
    lines: pasted(`
Fernbrook Example Cardiology
December 10, 2026
Dear Dr. Marlowe,
I saw Mrs. Adaeze Thornquist in clinic today for follow up of her atrial
fibrillation and heart failure. She is feeling well.
Her current medications are:
apixaban 2.5 mg twice daily, digoxin 0.125 mg every other day,
torsemide 10 mg each morning, and dapagliflozin 10 mg daily.
I have stopped her amiodarone because of thyroid changes.
I have started spironolactone 12.5 mg daily.
Please check a potassium level in two weeks.
Sincerely,
Ruben Ashgrove, MD
`),
    rows: [
      row("apixaban", "2.5 mg", "twice daily"),
      row("digoxin", "0.125 mg", "every other day"),
      row("torsemide", "10 mg", "each morning"),
      row("dapagliflozin", "10 mg", "daily"),
      row("amiodarone", "", "", S),
      row("spironolactone", "12.5 mg", "daily"),
    ],
  },
  {
    id: "F12WalletCard",
    paper: "note",
    lines: pasted(`
EMERGENCY CARD - Hazel Brindlecombe  DOB 3/8/39
ICE: daughter June 555-0187
Allergic: latex, morphine
MY MEDS
Xarelto 20mg w/ supper
Synthroid 0.1mg AM
Toprol XL 25mg AM
Zocor 20mg HS
Protonix 40mg before bkfst
Fosamax 70mg Sundays
Tylenol PM 1 at night if needed
Dr. Sato 555-0123
`),
    rows: [
      row("Xarelto", "20mg", "w/ supper"),
      row("Synthroid", "0.1mg", "AM"),
      row("Toprol XL|Toprol-XL", "25mg", "AM"),
      row("Zocor", "20mg", "HS"),
      row("Protonix", "40mg", "before bkfst"),
      row("Fosamax", "70mg", "Sundays"),
      row("Tylenol PM", "", "1 at night if needed"),
    ],
  },
  {
    id: "F13Spreadsheet",
    paper: "note",
    lines: pasted(`
Drug name\tHow much\tWhen she takes it\tWhat for\tPharmacy\tStill taking?
Irbesartan\t150 mg\t1 in the morning\tblood pressure\tCorner Drug\tyes
Nifedipine ER\t30 mg\t1 in the morning\tblood pressure\tCorner Drug\tyes
Rosuvastatin\t5 mg\t1 at night\tcholesterol\tMail order\tyes
Escitalopram\t5 mg\t1 with lunch\tmood\tCorner Drug\tyes
Hydrocodone-acetaminophen\t5-325 mg\t1 if bad pain\tback\tCorner Drug\tno
Mirabegron\t25 mg\t1 in the evening\tbladder\tMail order\tyes
Trazodone\t50 mg\thalf at bedtime\tsleep\tCorner Drug\tno
`),
    rows: [
      row("Irbesartan", "150 mg", "1 in the morning"),
      row("Nifedipine ER", "30 mg", "1 in the morning"),
      row("Rosuvastatin", "5 mg", "1 at night"),
      row("Escitalopram", "5 mg", "1 with lunch"),
      row("Hydrocodone-acetaminophen", "5-325 mg", "1 if bad pain", S),
      row("Mirabegron", "25 mg", "1 in the evening"),
      row("Trazodone", "50 mg", "half at bedtime", S),
    ],
  },
  {
    id: "F14SpanglishList",
    paper: "spanish",
    lines: pasted(`
Medicinas de Abuelita Consuelo
Metformina 850 mg - 1 con el desayuno y 1 con la cena
Losartán 100 mg - 1 cada mañana (for la presión)
Atorvastatina 20 mg - 1 en la noche
Insulin NPH 100 units/mL - 14 units in the morning
Vitamina D 2000 IU - 1 daily
Aspirina 81 mg - 1 al día
Ya no toma:
Glyburide 5 mg
`),
    rows: [
      row("?Metformina|Metformin", "850 mg", "1 con el desayuno y 1 con la cena"),
      row("Losartán|Losartan", "100 mg", "1 cada mañana (for la presión)||1 cada mañana"),
      row("?Atorvastatina|Atorvastatin", "20 mg", "1 en la noche"),
      row("?Insulin NPH", "100 units/mL", "14 units in the morning"),
      row("?Vitamina D|?Vitamin D", "2000 IU", "1 daily"),
      row("?Aspirina|Aspirin", "81 mg", "1 al día"),
      row("Glyburide", "5 mg", "", S),
    ],
  },
  {
    id: "F15SupplementsShots",
    paper: "note",
    lines: pasted(`
Grandma Wren - everything she takes
SHOTS
Semaglutide (Ozempic) 0.5 mg pen - inject once a week on Fridays
Denosumab (Prolia) 60 mg injection - every 6 months at the clinic
Cyanocobalamin 1,000 mcg injection - once a month
Methotrexate 15 mg subcutaneous - weekly on Monday
VITAMINS & SUPPLEMENTS
Folic acid 1 mg daily except Monday
Calcium citrate with vitamin D 2 tablets daily
Glucosamine-chondroitin 1500-1200 mg daily
CoQ10 100 mg with breakfast
Turmeric 500 mg twice a day
Multivitamin Women 50+ one daily
`),
    rows: [
      row("Semaglutide|Ozempic", "0.5 mg", "inject once a week on Fridays"),
      row("Denosumab|Prolia", "60 mg", "every 6 months at the clinic"),
      row("Cyanocobalamin", "1,000 mcg", "once a month"),
      row("Methotrexate", "15 mg", "weekly on Monday"),
      row("Folic acid", "1 mg", "daily except Monday"),
      row("?Calcium citrate with vitamin D|Calcium citrate", "", "2 tablets daily"),
      row("?Glucosamine-chondroitin", "1500-1200 mg", "daily"),
      row("?CoQ10", "100 mg", "with breakfast"),
      row("?Turmeric", "500 mg", "twice a day"),
      row("?Multivitamin Women 50+|Multivitamin", "", "one daily"),
    ],
  },
  {
    id: "F16InhalersCreams",
    paper: "portal",
    lines: pasted(`
MyChart-style Example Portal
Medications (6)
fluticasone-salmeterol 250-50 mcg/dose diskus
Instructions: Inhale 1 puff 2 times a day.
Prescriber: Priya Vellore, MD
Refill
albuterol HFA 90 mcg/actuation inhaler
Instructions: Inhale 2 puffs every 4 hours as needed for wheezing.
Prescriber: Priya Vellore, MD
Refill
triamcinolone 0.1% ointment
Instructions: Apply thin layer to affected area 2 times daily for up to 2 weeks.
Prescriber: Jon Petrakis, PA
Refill
ketoconazole 2% shampoo
Instructions: Wash scalp twice a week.
Prescriber: Jon Petrakis, PA
Refill
diclofenac 1% gel
Instructions: Apply 2 g to both knees 4 times daily.
Prescriber: Priya Vellore, MD
Refill
mupirocin 2% ointment
Instructions: Apply to wound 3 times daily.
Prescriber: Jon Petrakis, PA
Refill
`),
    rows: [
      row("fluticasone-salmeterol", "250-50 mcg/dose", "Inhale 1 puff 2 times a day."),
      row("albuterol HFA", "90 mcg/actuation", "Inhale 2 puffs every 4 hours as needed for wheezing."),
      row("triamcinolone", "0.1%", "Apply thin layer to affected area 2 times daily for up to 2 weeks."),
      row("ketoconazole", "2%", "Wash scalp twice a week."),
      row("diclofenac", "1%", "Apply 2 g to both knees 4 times daily."),
      row("mupirocin", "2%", "Apply to wound 3 times daily."),
    ],
  },
  {
    id: "F17TwoPeople",
    paper: "note",
    lines: pasted(`
Medicine list for the fridge
MOM (Rosalind)
Amlodipine 2.5 mg - 1 daily
Alendronate 70 mg - 1 every Saturday
Sertraline 25 mg - 1 daily
Donepezil 10 mg - 1 at bedtime
DAD (Walter)
Amlodipine 10 mg - 1 daily
Tamsulosin 0.4 mg - 1 after dinner
Allopurinol 300 mg - 1 daily
Colchicine 0.6 mg - 1 daily for gout flare
Latanoprost 0.005% drops - 1 drop each eye at night
`),
    rows: [
      row("Amlodipine", "2.5 mg", "1 daily"),
      row("Alendronate", "70 mg", "1 every Saturday"),
      row("Sertraline", "25 mg", "1 daily"),
      row("Donepezil", "10 mg", "1 at bedtime"),
      row("Amlodipine", "10 mg", "1 daily"),
      row("Tamsulosin", "0.4 mg", "1 after dinner"),
      row("Allopurinol", "300 mg", "1 daily"),
      row("Colchicine", "0.6 mg", "1 daily for gout flare"),
      row("Latanoprost", "0.005%", "1 drop each eye at night"),
    ],
  },
  {
    id: "F18HeldAndStopped",
    paper: "discharge",
    lines: pasted(`
Copperfield Example Rehab - Medications at transfer
Carvedilol 3.125 mg tablet
1 tablet two times daily with meals
Lisinopril 5 mg tablet
ON HOLD until seen by your doctor
Metformin 500 mg tablet
HELD - kidney test pending
Pantoprazole 20 mg tablet
1 tablet daily before breakfast
Enoxaparin 40 mg/0.4 mL syringe
Inject 40 mg under the skin once daily
Melatonin 3 mg tablet
1 tablet nightly
Glimepiride 2 mg tablet
Discontinued 12/14/2026
Ibuprofen 400 mg tablet
Discontinued 12/11/2026 - bleeding risk
`),
    rows: [
      row("Carvedilol", "3.125 mg", "1 tablet two times daily with meals"),
      row("Lisinopril", "5 mg", "", S),
      row("Metformin", "500 mg", "", S),
      row("Pantoprazole", "20 mg", "1 tablet daily before breakfast"),
      row("Enoxaparin", "40 mg/0.4 mL", "Inject 40 mg under the skin once daily"),
      row("Melatonin", "3 mg", "1 tablet nightly"),
      row("Glimepiride", "2 mg", "", S),
      row("Ibuprofen", "400 mg", "", S),
    ],
  },
  {
    id: "F19FaultsTable",
    paper: "portal",
    lines: printed(
      [0, 320, 430, 800],
      `
Medication List | | | Page 1 of 2
Medication | Dose | Directions | Status
Am1odipine | 5 mg | Take 1 tablet dai1y | Active
Metopro1ol tartrate | 25 mg | Take 1 tablet twice daily | Active
Furosernide | 2O mg | Take 1 tablet every morning | Active
Potassium chloride | 10 mEq | Take 1 tablet daily with | Active
 | | food |
Medication List | | | Page 2 of 2
Medication | Dose | Directions | Status
Pravastatin | 4O mg | Take 1 tablet at bedtirne | Active
Sertra1ine | 50 mg | Take 1 tablet daily | Active
Warfar1n | 4 mg | Take 1 tablet every evening | Discontinued
`,
    ),
    rows: [
      row("Amlodipine|?Am1odipine", "5 mg", "Take 1 tablet dai1y||Take 1 tablet daily"),
      row("Metoprolol tartrate|?Metopro1ol tartrate", "25 mg", "Take 1 tablet twice daily"),
      row("Furosemide|?Furosernide", "20 mg", "Take 1 tablet every morning"),
      row("Potassium chloride", "10 mEq", "Take 1 tablet daily with food"),
      row("Pravastatin", "40 mg", "Take 1 tablet at bedtirne||Take 1 tablet at bedtime"),
      row("Sertraline|?Sertra1ine", "50 mg", "Take 1 tablet daily"),
      row("Warfarin|?Warfar1n", "4 mg", "Take 1 tablet every evening", S),
    ],
  },
  {
    id: "F20FaultsPasted",
    paper: "pharmacy",
    lines: pasted(`
OAKHOLLOW EXAMPLE PHARMACY
Current prescriptions
L0SARTAN 25 MG TABLET
TAKE 1 TABLET BY M0UTH DAILY
HYDROCHL0ROTHIAZIDE 12.5 MG CAPSULE
TAKE 1 CAPSULE BY MOUTH EVERY M0RNING
MONTELUKAST SODIUM
l0 MG TABLET
TAKE 1 TABLET AT BEDTIME
OAKHOLLOW EXAMPLE PHARMACY
Current prescriptions
TIZANIDINE 4 MG TAB LET
TAKE 1 TABLET EVERY 8 HOURS AS NEEDED
CITAL0PRAM 2O MG TABLET
TAKE 1 TABLET DAILY
BUSPIRONE HCL l5 MG TABLET
TAKE 1 TABLET TWICE DAI
LY
`),
    rows: [
      row("Losartan|?L0sartan", "25 MG", "TAKE 1 TABLET BY M0UTH DAILY||TAKE 1 TABLET BY MOUTH DAILY"),
      row(
        "Hydrochlorothiazide|?Hydrochl0rothiazide",
        "12.5 MG",
        "TAKE 1 CAPSULE BY MOUTH EVERY M0RNING||TAKE 1 CAPSULE BY MOUTH EVERY MORNING",
      ),
      row("Montelukast sodium|Montelukast", "10 MG", "TAKE 1 TABLET AT BEDTIME"),
      row("Tizanidine", "4 MG", "TAKE 1 TABLET EVERY 8 HOURS AS NEEDED"),
      row("Citalopram|?Cital0pram", "20 MG", "TAKE 1 TABLET DAILY"),
      row("Buspirone HCl|Buspirone", "15 MG", "TAKE 1 TABLET TWICE DAILY||TAKE 1 TABLET TWICE DAI LY"),
    ],
  },
];
