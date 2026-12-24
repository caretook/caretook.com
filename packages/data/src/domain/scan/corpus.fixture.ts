import type { ScanLine } from "./scanText";

import { at, typed } from "./pages.fixture";

// The yardstick for the medication list rules: made-up pages of the kinds
// people really have, each with the rows that are right, written by reading
// the page and never from what the rules give. No real person, clinic,
// pharmacy, portal or prescription. A change to the rules is judged by the
// score over all of them (`corpusScore.ts`): up, and no page down.

export type CorpusRow = {
  /** The medicine, as a listed name; `?` before a name no list has (it is only read). `|` between names that are each right. */
  name: string;
  /** Its strength; `*` where any one printed for it is right; empty where the page gives none. */
  strength: string;
  /**
   * How it is taken, as printed; empty where the page gives none. `||` between two that are each right: with a
   * caution after them ("Do not stop taking…") or without it, since a label's rules end directions at one.
   */
  directions: string;
  stopped?: true;
};
export type CorpusPage = {
  id: string;
  /** The kind of paper it is. */
  paper: "portal" | "discharge" | "pharmacy" | "note" | "spanish" | "doctor";
  lines: readonly ScanLine[];
  rows: readonly CorpusRow[];
};

const row = (name: string, strength = "", directions = "", stopped?: "stopped"): CorpusRow => ({
  name,
  strength,
  directions,
  ...(stopped && { stopped: true as const }),
});
/** Pasted text: a line each, a tab between a table's cells. */
const pasted = (text: string) => typed(...text.trim().split("\n"));
/** A printed table: each line's cells (parted by " | ") at its column's place; an empty cell prints nothing. */
const printed = (columns: readonly number[], text: string): ScanLine[] =>
  text
    .trim()
    .split("\n")
    .flatMap((line, y) =>
      line.split(" | ").flatMap((cell, i) => (cell.trim() ? [at(columns[i] ?? 0, y, cell.trim())] : [])),
    );

export const CORPUS: readonly CorpusPage[] = [
  {
    id: "PortalTablePasted",
    paper: "portal",
    lines: pasted(`
My Medications
Medication\tDose\tInstructions\tStatus
Lisinopril\t10 mg\tTake 1 tablet by mouth daily\tActive
Metformin\t500 mg\tTake 1 tablet twice daily with meals\tActive
Warfarin\t5 mg\tTake 1 tablet every evening\tDiscontinued
Atorvastatin\t40 mg\tTake 1 tablet at bedtime\tActive
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily with meals"),
      row("Warfarin", "5 mg", "Take 1 tablet every evening", "stopped"),
      row("Atorvastatin", "40 mg", "Take 1 tablet at bedtime"),
    ],
  },
  {
    id: "PortalTablePrinted",
    paper: "portal",
    lines: printed(
      [0, 240, 340, 700],
      `
Example Health Portal | | | Printed 12/20/2026
Medication | Strength | Directions | Prescriber
Amlodipine | 5 mg | Take 1 tablet by mouth daily | Lark, M
Furosemide | 20 mg | Take 1 tablet every morning | Okafor, D
Sertraline | 50 mg | Take 1 tablet by mouth daily | Lark, M
Omeprazole | 20 mg | Take 1 capsule before breakfast | Lark, M
Page 1 of 1
`,
    ),
    rows: [
      row("Amlodipine", "5 mg", "Take 1 tablet by mouth daily"),
      row("Furosemide", "20 mg", "Take 1 tablet every morning"),
      row("Sertraline", "50 mg", "Take 1 tablet by mouth daily"),
      row("Omeprazole", "20 mg", "Take 1 capsule before breakfast"),
    ],
  },
  {
    id: "PortalCards",
    paper: "portal",
    lines: pasted(`
Current Medications
Lisinopril 10 mg tablet
Take 1 tablet by mouth daily
Prescribed by: Mira Lark, MD
Started: 01/05/2026
Metoprolol succinate ER 25 mg tablet
Take 1 tablet by mouth every morning
Prescribed by: Dev Okafor, NP
Started: 02/11/2026
Gabapentin 300 mg capsule
Take 1 capsule by mouth three times daily
Prescribed by: Mira Lark, MD
Started: 06/30/2025
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily"),
      row("Metoprolol succinate ER", "25 mg", "Take 1 tablet by mouth every morning"),
      row("Gabapentin", "300 mg", "Take 1 capsule by mouth three times daily"),
    ],
  },
  {
    id: "PortalCardsStopped",
    paper: "portal",
    lines: pasted(`
Medications
Losartan 50 mg tablet
Take 1 tablet by mouth daily
Discontinued 03/02/2026
Lisinopril 10 mg tablet
Take 1 tablet by mouth daily
Discontinued due to cough
Amlodipine 5 mg tablet
Take 1 tablet by mouth daily
Sertraline 50 mg tablet
Take 1 tablet by mouth daily
No longer taking this
Omeprazole 20 mg capsule
Take 1 capsule before breakfast
`),
    rows: [
      row("Losartan", "50 mg", "Take 1 tablet by mouth daily", "stopped"),
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily", "stopped"),
      row("Amlodipine", "5 mg", "Take 1 tablet by mouth daily"),
      row("Sertraline", "50 mg", "Take 1 tablet by mouth daily", "stopped"),
      row("Omeprazole", "20 mg", "Take 1 capsule before breakfast"),
    ],
  },
  {
    id: "PortalStatusLabel",
    paper: "portal",
    lines: pasted(`
Medication list
Furosemide 20 mg tablet
Take 1 tablet every morning
Status: Active
Warfarin 5 mg tablet
Take 1 tablet every evening
Status: Stopped (cough)
Levothyroxine 75 mcg tablet
Take 1 tablet on an empty stomach
Status: Active
Hydrochlorothiazide 25 mg tablet
Take 1 tablet daily
Status: Discontinued - side effects
`),
    rows: [
      row("Furosemide", "20 mg", "Take 1 tablet every morning"),
      row("Warfarin", "5 mg", "Take 1 tablet every evening", "stopped"),
      row("Levothyroxine", "75 mcg", "Take 1 tablet on an empty stomach"),
      row("Hydrochlorothiazide", "25 mg", "Take 1 tablet daily", "stopped"),
    ],
  },
  {
    id: "PortalStopField",
    paper: "portal",
    lines: pasted(`
Medications
Lisinopril 10 mg tablet
Started: 01/05/2026
Discontinued:
Warfarin 5 mg tablet
Started: 02/01/2025
Discontinued: 03/02/2026
Metformin 500 mg tablet
Started: 06/30/2025
Discontinued:
`),
    rows: [row("Lisinopril", "10 mg"), row("Warfarin", "5 mg", "", "stopped"), row("Metformin", "500 mg")],
  },
  {
    id: "PortalStopDateBelow",
    paper: "portal",
    lines: pasted(`
Losartan 50 mg tablet
Take 1 tablet by mouth daily
Stopped:
3/2/2026
Metformin 500 mg tablet
Take 1 tablet twice daily
`),
    rows: [
      row("Losartan", "50 mg", "Take 1 tablet by mouth daily", "stopped"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
    ],
  },
  {
    id: "PortalBrackets",
    paper: "portal",
    lines: pasted(`
Medication History
Lisinopril 10 mg tablet (stopped due to cough)
Losartan 50 mg tablet - Take 1 tablet daily
Metformin 500 mg tablet (discontinued)
Aspirin 81 mg tablet (not expired) - Take 1 tablet daily
Atorvastatin 40 mg tablet (stopped 3/2026)
`),
    rows: [
      row("Lisinopril", "10 mg", "", "stopped"),
      row("Losartan", "50 mg", "Take 1 tablet daily"),
      row("Metformin", "500 mg", "", "stopped"),
      row("Aspirin", "81 mg", "Take 1 tablet daily"),
      row("Atorvastatin", "40 mg", "", "stopped"),
    ],
  },
  {
    id: "DischargeSections",
    paper: "discharge",
    lines: pasted(`
EXAMPLE GENERAL HOSPITAL
Discharge Instructions
Patient: AVERY SAMPLEWOOD   DOB: 03/14/1948   MRN: 00123456
CONTINUE taking these medications
Lisinopril 10 mg tablet
Take 1 tablet by mouth daily
Atorvastatin 40 mg tablet
Take 1 tablet by mouth at bedtime
START taking these medications
Furosemide 20 mg tablet
Take 1 tablet by mouth every morning
STOP taking these medications
Hydrochlorothiazide 25 mg tablet
Warfarin 5 mg tablet
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily"),
      row("Atorvastatin", "40 mg", "Take 1 tablet by mouth at bedtime"),
      row("Furosemide", "20 mg", "Take 1 tablet by mouth every morning"),
      row("Hydrochlorothiazide", "25 mg", "", "stopped"),
      row("Warfarin", "5 mg", "", "stopped"),
    ],
  },
  {
    id: "DischargeNumbered",
    paper: "discharge",
    lines: pasted(`
Your medication list at discharge
1. Furosemide (Lasix) 20 mg tablet
Take 1 tablet by mouth every morning
2. Potassium chloride ER 10 mEq tablet
Take 1 tablet by mouth daily with food
3. Metoprolol tartrate 25 mg tablet
Take 1 tablet by mouth twice daily
4. Aspirin 81 mg tablet
Take 1 tablet by mouth daily
Follow up with your doctor in 7 days.
`),
    rows: [
      row("Furosemide", "20 mg", "Take 1 tablet by mouth every morning"),
      row("Potassium chloride ER", "10 mEq", "Take 1 tablet by mouth daily with food"),
      row("Metoprolol tartrate", "25 mg", "Take 1 tablet by mouth twice daily"),
      row("Aspirin", "81 mg", "Take 1 tablet by mouth daily"),
    ],
  },
  {
    id: "DischargeWrapped",
    paper: "discharge",
    lines: pasted(`
Medications to take at home
Sertraline 50 mg tablet
Take 1 tablet by mouth daily. Do not
stop taking without talking to your doctor.
Penicillin 500 mg tablet
Take 1 tablet four times daily until
completed
Omeprazole 20 mg capsule
Take 1 capsule before breakfast
`),
    rows: [
      row(
        "Sertraline",
        "50 mg",
        "Take 1 tablet by mouth daily. Do not stop taking without talking to your doctor.||Take 1 tablet by mouth daily.",
      ),
      row("Penicillin", "500 mg", "Take 1 tablet four times daily until completed"),
      row("Omeprazole", "20 mg", "Take 1 capsule before breakfast"),
    ],
  },
  {
    id: "DischargeStopWords",
    paper: "discharge",
    lines: pasted(`
Home medications
Metoprolol tartrate 25 mg tablet take 1 tablet twice daily, do not stop taking
Penicillin 500 mg tablet take until course completed
Losartan 50 mg tablet take 1 daily until all completed
Gabapentin 300 mg capsule (ended up doubled) take 1 capsule three times daily
`),
    rows: [
      row(
        "Metoprolol tartrate",
        "25 mg",
        "take 1 tablet twice daily, do not stop taking||take 1 tablet twice daily",
      ),
      row("Penicillin", "500 mg", "take until course completed"),
      row("Losartan", "50 mg", "take 1 daily until all completed"),
      row("Gabapentin", "300 mg", "take 1 capsule three times daily"),
    ],
  },
  {
    id: "DischargeOtherParts",
    paper: "discharge",
    lines: pasted(`
After Visit Summary
Allergies
Penicillin - rash
Problems
Hypertension
Type 2 diabetes
Medications
Lisinopril 10 mg tablet
Take 1 tablet by mouth daily
Metformin 500 mg tablet
Take 1 tablet by mouth twice daily
Recent results
Potassium 4.1 mEq/L
Glucose 95 mg/dL
Upcoming appointments
Dev Okafor, NP 01/12/2027 9:30 AM
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily"),
      row("Metformin", "500 mg", "Take 1 tablet by mouth twice daily"),
    ],
  },
  {
    id: "PharmacyPrinted",
    paper: "pharmacy",
    lines: printed(
      [0, 250, 350, 660, 740],
      `
EXAMPLE CORNER PHARMACY
Prescription profile for AVERY SAMPLEWOOD
DRUG NAME | STRENGTH | SIG | QTY | LAST FILL
LEVOTHYROXINE TAB | 75 MCG | TAKE 1 TABLET EVERY MORNING | 30 | 12/01/2026
AMLODIPINE TAB | 5 MG | TAKE 1 TABLET DAILY | 30 | 12/01/2026
OMEPRAZOLE CAP | 20 MG | TAKE 1 CAPSULE BEFORE BREAKFAST | 30 | 11/15/2026
SERTRALINE TAB | 50 MG | TAKE 1 TABLET DAILY | 30 | 11/15/2026
`,
    ),
    rows: [
      row("Levothyroxine", "75 mcg", "TAKE 1 TABLET EVERY MORNING"),
      row("Amlodipine", "5 mg", "TAKE 1 TABLET DAILY"),
      row("Omeprazole", "20 mg", "TAKE 1 CAPSULE BEFORE BREAKFAST"),
      row("Sertraline", "50 mg", "TAKE 1 TABLET DAILY"),
    ],
  },
  {
    id: "PharmacyLines",
    paper: "pharmacy",
    lines: pasted(`
EXAMPLE CORNER PHARMACY
Medication record
LISINOPRIL 10 MG TABLET
TAKE 1 TABLET BY MOUTH DAILY
RX# 7001234 QTY 30 REFILLS 2
METFORMIN HCL 500 MG TABLET
TAKE 1 TABLET BY MOUTH TWICE DAILY
RX# 7001235 QTY 60 REFILLS 5
ATORVASTATIN 40 MG TABLET
TAKE 1 TABLET AT BEDTIME
RX# 7001236 QTY 30 REFILLS 0
`),
    rows: [
      row("Lisinopril", "10 mg", "TAKE 1 TABLET BY MOUTH DAILY"),
      row("Metformin HCl", "500 mg", "TAKE 1 TABLET BY MOUTH TWICE DAILY"),
      row("Atorvastatin", "40 mg", "TAKE 1 TABLET AT BEDTIME"),
    ],
  },
  {
    id: "PharmacyDiscontinued",
    paper: "pharmacy",
    lines: pasted(`
Medication record
LOSARTAN 50 MG TABLET DISCONTINUED 03/02/2026
WARFARIN 5 MG TABLET DISCONTINUED BY PRESCRIBER
LISINOPRIL 10 MG TABLET
TAKE 1 TABLET BY MOUTH DAILY
FUROSEMIDE 20 MG TABLET DISCONTINUED
AMLODIPINE 5 MG TABLET
TAKE 1 TABLET DAILY
`),
    rows: [
      row("Losartan", "50 mg", "", "stopped"),
      row("Warfarin", "5 mg", "", "stopped"),
      row("Lisinopril", "10 mg", "TAKE 1 TABLET BY MOUTH DAILY"),
      row("Furosemide", "20 mg", "", "stopped"),
      row("Amlodipine", "5 mg", "TAKE 1 TABLET DAILY"),
    ],
  },
  {
    id: "PharmacyOneLine",
    paper: "pharmacy",
    lines: pasted(`
ACETAMINOPHEN 500 MG TABLET TAKE 1 TABLET EVERY 4-6 HOURS AS NEEDED
ALBUTEROL HFA 90 MCG INHALER INHALE 2 PUFFS EVERY 4 HOURS AS NEEDED
GABAPENTIN 300 MG CAPSULE TAKE 1 CAPSULE THREE TIMES DAILY
`),
    rows: [
      row("Acetaminophen", "500 mg", "TAKE 1 TABLET EVERY 4-6 HOURS AS NEEDED"),
      row("Albuterol HFA", "90 mcg", "INHALE 2 PUFFS EVERY 4 HOURS AS NEEDED"),
      row("Gabapentin", "300 mg", "TAKE 1 CAPSULE THREE TIMES DAILY"),
    ],
  },
  {
    id: "NoteNames",
    paper: "note",
    lines: pasted(`
Lisinopril
Metformin
Atorvastatin
Aspirin
Gabapentin
`),
    rows: [row("Lisinopril"), row("Metformin"), row("Atorvastatin"), row("Aspirin"), row("Gabapentin")],
  },
  {
    id: "NoteNamesUnlisted",
    paper: "note",
    lines: pasted(`
Meds
Lisinopril
Zorvatrx
Metformin
Furosemide
`),
    rows: [row("Lisinopril"), row("?Zorvatrx"), row("Metformin"), row("Furosemide")],
  },
  {
    id: "NoteStrengths",
    paper: "note",
    lines: pasted(`
- lisinopril 10 mg
- metformin 500 mg
- atorvastatin 40 mg
- aspirin 81 mg
`),
    rows: [
      row("Lisinopril", "10 mg"),
      row("Metformin", "500 mg"),
      row("Atorvastatin", "40 mg"),
      row("Aspirin", "81 mg"),
    ],
  },
  {
    id: "NoteOwnWords",
    paper: "note",
    lines: pasted(`
Mom's medicines
lisinopril 10mg once a day in the morning
metformin 500mg twice a day with food
gabapentin 300mg three times a day
sertraline 50mg once a day
`),
    rows: [
      row("Lisinopril", "10mg", "once a day in the morning"),
      row("Metformin", "500mg", "twice a day with food"),
      row("Gabapentin", "300mg", "three times a day"),
      row("Sertraline", "50mg", "once a day"),
    ],
  },
  {
    id: "NoteStrengthBelow",
    paper: "note",
    lines: pasted(`
Lisinopril
10 mg tablet
Take 1 tablet daily
Zorvatrx
40 mg tablet
Take 1 tablet daily
Metformin
500 mg tablet
Take 1 tablet twice daily
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("?Zorvatrx", "40 mg", "Take 1 tablet daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
    ],
  },
  {
    id: "NoteUnlistedUnderBare",
    paper: "note",
    lines: pasted(`
Lisinopril
Zorvatrx
40 mg tablet
Take 1 tablet daily
`),
    rows: [row("Lisinopril"), row("?Zorvatrx", "40 mg", "Take 1 tablet daily")],
  },
  {
    id: "NoteWrappedSalt",
    paper: "note",
    lines: pasted(`
Metformin
Hydrochloride
500 mg tablet
Take 1 tablet daily
Metoprolol
Succinate ER
25 mg tablet
Take 1 tablet every morning
Losartan
Potassium
50 mg tablet
Take 1 tablet daily
`),
    rows: [
      row("Metformin hydrochloride|Metformin HCl|Metformin", "500 mg", "Take 1 tablet daily"),
      row("Metoprolol succinate ER|Metoprolol", "25 mg", "Take 1 tablet every morning"),
      row("Losartan potassium|Losartan", "50 mg", "Take 1 tablet daily"),
    ],
  },
  {
    id: "NoteOneLine",
    paper: "note",
    lines: pasted(`
Lisinopril 10 mg tablet, Metformin 500 mg tablet, Aspirin 81 mg tablet
Losartan 50 mg tablet Amlodipine 5 mg tablet
`),
    rows: [
      row("Lisinopril", "10 mg"),
      row("Metformin", "500 mg"),
      row("Aspirin", "81 mg"),
      row("Losartan", "50 mg"),
      row("Amlodipine", "5 mg"),
    ],
  },
  {
    id: "Combinations",
    paper: "doctor",
    lines: pasted(`
Medication list
Hydrocodone-Acetaminophen 5-325 mg tablet
Take 1 tablet every 6 hours as needed for pain
Lisinopril-Hydrochlorothiazide 20-12.5 mg tablet
Take 1 tablet daily
Losartan 50 mg Hydrochlorothiazide 12.5 mg tablet
Take 1 tablet daily
`),
    rows: [
      row("Hydrocodone-Acetaminophen", "5-325 mg", "Take 1 tablet every 6 hours as needed for pain"),
      row("Lisinopril-Hydrochlorothiazide", "20-12.5 mg", "Take 1 tablet daily"),
      row("Losartan Hydrochlorothiazide|Losartan-Hydrochlorothiazide|Losartan", "*", "Take 1 tablet daily"),
    ],
  },
  {
    id: "DoctorSummary",
    paper: "doctor",
    lines: pasted(`
Maple Example Clinic
Your medication list
lisinopril 10 mg tablet
Commonly known as: Zestril
Take 1 tablet by mouth daily.
metformin 500 mg tablet
Commonly known as: Glucophage
Take 1 tablet by mouth 2 times daily with meals.
levothyroxine 75 mcg tablet
Commonly known as: Synthroid
Take 1 tablet by mouth every morning on an empty stomach.
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily."),
      row("Metformin", "500 mg", "Take 1 tablet by mouth 2 times daily with meals."),
      row("Levothyroxine", "75 mcg", "Take 1 tablet by mouth every morning on an empty stomach."),
    ],
  },
  {
    id: "DoctorBrandBelow",
    paper: "doctor",
    lines: pasted(`
Medications
Furosemide 20 mg tablet
Lasix
Take 1 tablet every morning
Warfarin 5 mg tablet
Coumadin
Take 1 tablet every evening
`),
    rows: [
      row("Furosemide", "20 mg", "Take 1 tablet every morning"),
      row("Warfarin", "5 mg", "Take 1 tablet every evening"),
    ],
  },
  {
    id: "DoctorTwoColumns",
    paper: "doctor",
    lines: [
      at(0, 0, "Medication list"),
      at(0, 1, "Lisinopril 10 mg tablet"),
      at(420, 1, "Metformin 500 mg tablet"),
      at(0, 2, "Take 1 tablet by mouth daily"),
      at(420, 2, "Take 1 tablet twice daily"),
      at(0, 4, "Amlodipine 5 mg tablet"),
      at(420, 4, "Sertraline 50 mg tablet"),
      at(0, 5, "Take 1 tablet by mouth daily"),
      at(420, 5, "Take 1 tablet every morning"),
    ],
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily"),
      row("Amlodipine", "5 mg", "Take 1 tablet by mouth daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
      row("Sertraline", "50 mg", "Take 1 tablet every morning"),
    ],
  },
  {
    id: "DoctorStoppedHeading",
    paper: "doctor",
    lines: pasted(`
Current medications
Amlodipine 5 mg tablet
Take 1 tablet daily
Omeprazole 20 mg capsule
Take 1 capsule before breakfast
Stopped:
Warfarin 5 mg tablet
Hydrochlorothiazide 25 mg tablet
`),
    rows: [
      row("Amlodipine", "5 mg", "Take 1 tablet daily"),
      row("Omeprazole", "20 mg", "Take 1 capsule before breakfast"),
      row("Warfarin", "5 mg", "", "stopped"),
      row("Hydrochlorothiazide", "25 mg", "", "stopped"),
    ],
  },
  {
    id: "SpanishCards",
    paper: "spanish",
    lines: pasted(`
Lista de medicamentos
Lisinopril 10 mg tableta
Tomar 1 tableta por vía oral una vez al día
Metformina 500 mg tableta
Tomar 1 tableta dos veces al día con las comidas
Metformin 500 mg tableta
Tomar 1 tableta dos veces al día
Omeprazole 20 mg cápsula
Tomar 1 cápsula antes del desayuno
`),
    rows: [
      row("Lisinopril", "10 mg", "Tomar 1 tableta por vía oral una vez al día"),
      row("?Metformina|Metformin", "500 mg", "Tomar 1 tableta dos veces al día con las comidas"),
      row("Metformin", "500 mg", "Tomar 1 tableta dos veces al día"),
      row("Omeprazole", "20 mg", "Tomar 1 cápsula antes del desayuno"),
    ],
  },
  {
    id: "SpanishTable",
    paper: "spanish",
    lines: pasted(`
Medicamento\tDosis\tIndicaciones\tEstado
Losartan\t50 mg\tTomar 1 tableta al día\tActivo
Warfarin\t5 mg\tTomar 1 tableta por la noche\tSuspendido
Furosemide\t20 mg\tTomar 1 tableta por la mañana\tActivo
`),
    rows: [
      row("Losartan", "50 mg", "Tomar 1 tableta al día"),
      row("Warfarin", "5 mg", "Tomar 1 tableta por la noche", "stopped"),
      row("Furosemide", "20 mg", "Tomar 1 tableta por la mañana"),
    ],
  },
  {
    id: "SpanishStopped",
    paper: "spanish",
    lines: pasted(`
Medicamentos actuales
Amlodipine 5 mg tableta
Tomar 1 tableta al día
Metformin
Clorhidrato
500 mg tableta
Tomar 1 tableta dos veces al día
Medicamentos suspendidos
Warfarin 5 mg tableta
Hydrochlorothiazide 25 mg tableta
`),
    rows: [
      row("Amlodipine", "5 mg", "Tomar 1 tableta al día"),
      row("Metformin clorhidrato|Metformin", "500 mg", "Tomar 1 tableta dos veces al día"),
      row("Warfarin", "5 mg", "", "stopped"),
      row("Hydrochlorothiazide", "25 mg", "", "stopped"),
    ],
  },
  {
    id: "PortalDoseFrequency",
    paper: "portal",
    lines: pasted(`
Medications
Lisinopril 10 mg tablet
Dose: 1 tablet
Frequency: once daily
Route: oral
Metformin 500 mg tablet
Dose: 1 tablet
Frequency: twice daily with meals
Route: oral
Furosemide 20 mg tablet
Dose: 2 tablets
Frequency: every morning
Route: oral
`),
    rows: [
      row("Lisinopril", "10 mg", "1 tablet once daily"),
      row("Metformin", "500 mg", "1 tablet twice daily with meals"),
      row("Furosemide", "20 mg", "2 tablets every morning"),
    ],
  },
  {
    id: "PortalFrequencyTable",
    paper: "portal",
    lines: pasted(`
Medication\tStrength\tDose\tFrequency\tRoute
Amlodipine\t5 mg\t1 tablet\tdaily\tPO
Sertraline\t50 mg\t1 tablet\tevery morning\tPO
Gabapentin\t300 mg\t1 capsule\tthree times daily\tPO
`),
    rows: [
      row("Amlodipine", "5 mg", "1 tablet daily"),
      row("Sertraline", "50 mg", "1 tablet every morning"),
      row("Gabapentin", "300 mg", "1 capsule three times daily"),
    ],
  },
  {
    id: "NoteDashes",
    paper: "note",
    lines: pasted(`
Dad's meds
Lisinopril - 10 mg - once daily
Metformin - 500 mg - twice a day
Atorvastatin - 40 mg - at bedtime
Aspirin - 81 mg - daily
`),
    rows: [
      row("Lisinopril", "10 mg", "once daily"),
      row("Metformin", "500 mg", "twice a day"),
      row("Atorvastatin", "40 mg", "at bedtime"),
      row("Aspirin", "81 mg", "daily"),
    ],
  },
  {
    id: "NoteShort",
    paper: "note",
    lines: pasted(`
Lisinopril 10 mg daily
Metformin 500 mg BID
Atorvastatin 40 mg nightly
Gabapentin 300 mg tablet: take 1 three times a day
Omeprazole 20 mg (1 capsule before breakfast)
Sertraline 50 mg 1 tablet daily
`),
    rows: [
      row("Lisinopril", "10 mg", "daily"),
      row("Metformin", "500 mg", "BID"),
      row("Atorvastatin", "40 mg", "nightly"),
      row("Gabapentin", "300 mg", "take 1 three times a day"),
      row("Omeprazole", "20 mg", "1 capsule before breakfast"),
      row("Sertraline", "50 mg", "1 tablet daily"),
    ],
  },
  {
    id: "DoctorHeld",
    paper: "doctor",
    lines: pasted(`
Medication list
Amlodipine 5 mg tablet - 1 tablet daily
Warfarin 5 mg tablet - D/C 3/2/2026
Losartan 50 mg tablet - 1 tablet daily
Hydrochlorothiazide 25 mg tablet - d/c'd, low sodium
Supplements
Aspirin 81 mg tablet - 1 tablet daily
`),
    rows: [
      row("Amlodipine", "5 mg", "1 tablet daily"),
      row("Warfarin", "5 mg", "", "stopped"),
      row("Losartan", "50 mg", "1 tablet daily"),
      row("Hydrochlorothiazide", "25 mg", "", "stopped"),
      row("Aspirin", "81 mg", "1 tablet daily"),
    ],
  },
  {
    id: "DischargeHoldOrders",
    paper: "discharge",
    lines: pasted(`
Medications to continue
Metformin 500 mg tablet
Take 1 tablet twice daily with meals
Hold morning dose the day of surgery
Albuterol 90 mcg inhaler
Inhale 2 puffs every 4 hours as needed
Hold 2 puffs in the mouth for 10 seconds
Warfarin 5 mg tablet
On hold until your next blood test
Lisinopril 10 mg tablet
Held - low blood pressure
`),
    rows: [
      row(
        "Metformin",
        "500 mg",
        "Take 1 tablet twice daily with meals Hold morning dose the day of surgery||Take 1 tablet twice daily with meals",
      ),
      row(
        "Albuterol",
        "90 mcg",
        "Inhale 2 puffs every 4 hours as needed Hold 2 puffs in the mouth for 10 seconds||Inhale 2 puffs every 4 hours as needed",
      ),
      row("Warfarin", "5 mg", "", "stopped"),
      row("Lisinopril", "10 mg", "", "stopped"),
    ],
  },
  {
    id: "NoteNoStrengths",
    paper: "note",
    lines: pasted(`
Mom's daily pills
Lisinopril 10 mg 1 in the morning
Joint Support Complex 2 tablets daily
Metformin 500 mg 2 with supper
Probiotic Daily Blend 1 capsule with breakfast
Atorvastatin 40 mg 1 at bedtime
Call Dr. Example before the refill runs out
`),
    rows: [
      row("Lisinopril", "10 mg", "1 in the morning"),
      row("?Joint Support Complex", "", "2 tablets daily"),
      row("Metformin", "500 mg", "2 with supper"),
      row("?Probiotic Daily Blend", "", "1 capsule with breakfast"),
      row("Atorvastatin", "40 mg", "1 at bedtime"),
    ],
  },
  {
    id: "NoteNotAllMedicines",
    paper: "note",
    lines: pasted(`
Things for the visit
Lisinopril 10 mg 1 in the morning
Bring 2 forms of ID
Metformin 500 mg 2 with supper
Blood pressure log 2 weeks
Parking pass 1 day
`),
    rows: [row("Lisinopril", "10 mg", "1 in the morning"), row("Metformin", "500 mg", "2 with supper")],
  },
  {
    id: "PharmacyWrappedWords",
    paper: "pharmacy",
    lines: pasted(`
Your medicines
Amlodipine 5 mg tablet
Take 1 tablet by mouth every morn
ing
Zyxoprane 25 mg with lunch
Sertraline 50 mg tablet
Take 1 tablet by mouth daily with breakf
ast
Gabapentin 300 mg capsule
Take 1 capsule three times daily
`),
    rows: [
      row(
        "Amlodipine",
        "5 mg",
        "Take 1 tablet by mouth every morn ing||Take 1 tablet by mouth every morning",
      ),
      row("?Zyxoprane", "25 mg", "with lunch"),
      row(
        "Sertraline",
        "50 mg",
        "Take 1 tablet by mouth daily with breakf ast||Take 1 tablet by mouth daily with breakfast",
      ),
      row("Gabapentin", "300 mg", "Take 1 capsule three times daily"),
    ],
  },
  {
    id: "CaregiverOwnTable",
    paper: "note",
    lines: pasted(`
Pill\tSize\tBreakfast\tWith dinner\tWho gives it\tLast bought
Lisinopril\t10 mg\t1\t\tme\tNov
Metformin\t500 mg\t1\t1\tme\tNov
Atorvastatin\t40 mg\t\t1\tAlex\tOct
Sertraline\t50 mg\t1\t\tme\tDec
`),
    rows: [
      row("Lisinopril", "10 mg", "Breakfast 1"),
      row("Metformin", "500 mg", "Breakfast 1, With dinner 1"),
      row("Atorvastatin", "40 mg", "With dinner 1"),
      row("Sertraline", "50 mg", "Breakfast 1"),
    ],
  },
  {
    id: "CaregiverNoHeaderWords",
    paper: "note",
    lines: pasted(`
What\tHow strong\tHer routine\tBottle color
Amlodipine\t5 mg\tone after breakfast\twhite
Gabapentin\t300 mg\tone at night, two if pain is bad\torange
Furosemide\t20 mg\tone in the morning\twhite
`),
    rows: [
      row("Amlodipine", "5 mg", "one after breakfast"),
      row("Gabapentin", "300 mg", "one at night, two if pain is bad"),
      row("Furosemide", "20 mg", "one in the morning"),
    ],
  },
];
