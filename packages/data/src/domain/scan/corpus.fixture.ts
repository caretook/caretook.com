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
      row("Amlodipine", "5 mg", "1 tablet daily PO"),
      row("Sertraline", "50 mg", "1 tablet every morning PO"),
      row("Gabapentin", "300 mg", "1 capsule three times daily PO"),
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
  // The kinds a reviewer's third unseen set found short (2026-12-24), a page of each shape.
  {
    id: "TableRouteFrequency",
    paper: "doctor",
    lines: printed(
      [0, 200, 300, 420, 720],
      `
Medication | Dose | Route | Frequency | Reason
Lisinopril | 10 mg | Oral | Once daily | Blood pressure
Metformin | 500 mg | Oral | Twice daily with meals | Diabetes
Albuterol | 90 mcg | Inhaled | Every 4 hours as needed | Wheezing
Furosemide | 20 mg | Oral | Every morning | Swelling
`,
    ),
    rows: [
      row("Lisinopril", "10 mg", "Oral Once daily"),
      row("Metformin", "500 mg", "Oral Twice daily with meals"),
      row("Albuterol", "90 mcg", "Inhaled Every 4 hours as needed"),
      row("Furosemide", "20 mg", "Oral Every morning"),
    ],
  },
  {
    id: "TableShortHeads",
    paper: "doctor",
    lines: pasted(`
Drug\tStrength\tRte\tFreq\tIndication\tMD
Amlodipine\t5 mg\tPO\tDaily\tHTN\tLark
Gabapentin\t300 mg\tPO\tTID\tneuropathy\tOkafor
Atorvastatin\t40 mg\tPO\tQHS\tcholesterol\tLark
Warfarin\t5 mg\tPO\tDaily at 5 PM\tAFib\tOkafor
`),
    rows: [
      row("Amlodipine", "5 mg", "PO Daily"),
      row("Gabapentin", "300 mg", "PO TID"),
      row("Atorvastatin", "40 mg", "PO QHS"),
      row("Warfarin", "5 mg", "PO Daily at 5 PM"),
    ],
  },
  {
    id: "NoteSlashes",
    paper: "note",
    lines: pasted(`
Med list Dec 2026
Lisinopril / 10 mg / by mouth / once a day / blood pressure
Metoprolol / 25 mg / 1 tablet / twice a day
Sertraline / 50 mg / 1 in the morning / mood
Omeprazole 20 mg / 1 capsule / before breakfast
Levothyroxine 75 mcg / 1 / every morning on an empty stomach
`),
    rows: [
      row("Lisinopril", "10 mg", "once a day||by mouth once a day"),
      row("Metoprolol", "25 mg", "1 tablet twice a day"),
      row("Sertraline", "50 mg", "1 in the morning"),
      row("Omeprazole", "20 mg", "1 capsule before breakfast"),
      row("Levothyroxine", "75 mcg", "1 every morning on an empty stomach"),
    ],
  },
  {
    id: "DischargeBeforeSurgery",
    paper: "discharge",
    lines: pasted(`
Your medications
Lisinopril 10 mg tablet - take 1 daily
Metformin 500 mg tablet - take 1 twice daily
Stop these medications 7 days before surgery
Aspirin 81 mg tablet - take 1 daily
Warfarin 5 mg tablet - take 1 every evening
Keep taking
Amlodipine 5 mg tablet - take 1 daily
Omeprazole 20 mg capsule - take 1 before breakfast
`),
    rows: [
      row("Lisinopril", "10 mg", "take 1 daily"),
      row("Metformin", "500 mg", "take 1 twice daily"),
      row("Aspirin", "81 mg", "take 1 daily", "stopped"),
      row("Warfarin", "5 mg", "take 1 every evening", "stopped"),
      row("Amlodipine", "5 mg", "take 1 daily"),
      row("Omeprazole", "20 mg", "take 1 before breakfast"),
    ],
  },
  {
    id: "NoteNoLongerTaking",
    paper: "note",
    lines: pasted(`
Dad's medicines
Lisinopril 10 mg daily
Metformin 500 mg twice a day
Amlodipine 5 mg daily
No longer taking
Warfarin 5 mg
Gabapentin 300 mg
`),
    rows: [
      row("Lisinopril", "10 mg", "daily"),
      row("Metformin", "500 mg", "twice a day"),
      row("Amlodipine", "5 mg", "daily"),
      row("Warfarin", "5 mg", "", "stopped"),
      row("Gabapentin", "300 mg", "", "stopped"),
    ],
  },
  {
    id: "NoteStoppedSentence",
    paper: "note",
    lines: pasted(`
Mom's pills as of December
Lisinopril 10 mg every morning
Gabapentin 300 mg at night
Sertraline 50 mg every morning
Stopped the gabapentin in October
Furosemide 20 mg every morning
Atorvastatin 40 mg at bedtime
Dr. Lark stopped the furosemide last week
`),
    rows: [
      row("Lisinopril", "10 mg", "every morning"),
      row("Gabapentin", "300 mg", "at night", "stopped"),
      row("Sertraline", "50 mg", "every morning"),
      row("Furosemide", "20 mg", "every morning", "stopped"),
      row("Atorvastatin", "40 mg", "at bedtime"),
    ],
  },
  {
    id: "NoteNoCounts",
    paper: "note",
    lines: pasted(`
What Mom takes
Lisinopril 10 mg in the morning
Fish oil with dinner
Metformin 500 mg twice a day
Zentrafol at bedtime
Atorvastatin 40 mg at bedtime
Joint Ease after lunch
Remind her to drink water
`),
    rows: [
      row("Lisinopril", "10 mg", "in the morning"),
      row("?Fish oil|Fish oil", "", "with dinner"),
      row("Metformin", "500 mg", "twice a day"),
      row("?Zentrafol", "", "at bedtime"),
      row("Atorvastatin", "40 mg", "at bedtime"),
      row("?Joint Ease", "", "after lunch"),
    ],
  },
  {
    id: "NoteTextThread",
    paper: "note",
    lines: pasted(`
Dana
ok here is what dad takes now
metformin 500 mg with breakfast and dinner
lisinopril 10 mg in the morning
Alex
what about the supplements
Dana
zentrafol at night
fish oil with lunch
aspirin 81 mg in the morning
Alex
thanks!!
`),
    rows: [
      row("Metformin", "500 mg", "with breakfast and dinner"),
      row("Lisinopril", "10 mg", "in the morning"),
      row("?zentrafol", "", "at night"),
      row("?fish oil|Fish oil", "", "with lunch"),
      row("Aspirin", "81 mg", "in the morning"),
    ],
  },
  {
    id: "PharmacyHyphenWrapped",
    paper: "pharmacy",
    lines: pasted(`
Medication profile
Hydrochloro-
thiazide 25 mg tablet
Take 1 tablet by mouth every morning
Levothy-
roxine 75 mcg tablet
Take 1 tablet by mouth every morning before breakfast
Potassium chlo-
ride 10 mEq tablet
Take 1 tablet by mouth daily
Atorvastatin 40 mg tablet
Take 1 tablet by mouth at bed-
time
`),
    rows: [
      row("Hydrochlorothiazide", "25 mg", "Take 1 tablet by mouth every morning"),
      row("Levothyroxine", "75 mcg", "Take 1 tablet by mouth every morning before breakfast"),
      row("Potassium chloride", "10 mEq", "Take 1 tablet by mouth daily"),
      row("Atorvastatin", "40 mg", "Take 1 tablet by mouth at bedtime||Take 1 tablet by mouth at bed- time"),
    ],
  },
  {
    id: "TableNarrowNames",
    paper: "pharmacy",
    lines: printed(
      [0, 160, 260],
      `
Medication | Strength | Directions
Hydrochloro- | 25 mg | Take 1 tablet every morning
thiazide | |
Metoprolol | 50 mg | Take 1 tablet twice daily
Levothyrox- | 75 mcg | Take 1 tablet every morning
ine | |
Gabapentin | 300 mg | Take 1 capsule at bedtime
`,
    ),
    rows: [
      row("Hydrochlorothiazide", "25 mg", "Take 1 tablet every morning"),
      row("Metoprolol", "50 mg", "Take 1 tablet twice daily"),
      row("Levothyroxine", "75 mcg", "Take 1 tablet every morning"),
      row("Gabapentin", "300 mg", "Take 1 capsule at bedtime"),
    ],
  },
  {
    id: "SpanishNames",
    paper: "spanish",
    lines: pasted(`
Medicamentos de mi mamá
Aspirina 81 mg - 1 al día
Levotiroxina 75 mcg - 1 en ayunas
Paracetamol 500 mg - 1 cada 8 horas si hay dolor
Metformina 850 mg - 1 con el desayuno - DEJAR de tomar
Losartán 50 mg - 1 cada mañana
`),
    rows: [
      row("Aspirin", "81 mg", "1 al día"),
      row("Levothyroxine", "75 mcg", "1 en ayunas"),
      row("?Paracetamol", "500 mg", "1 cada 8 horas si hay dolor"),
      row("Metformin", "850 mg", "1 con el desayuno", "stopped"),
      row("Losartán|Losartan", "50 mg", "1 cada mañana"),
    ],
  },
  {
    id: "NoteRoutesAndHolds",
    paper: "doctor",
    lines: pasted(`
Medication list
Metformin 500 mg PO BID
Gabapentin 300 mg PO QID
Zentramab 40 mg SubQ every 2 weeks
Furosemide 40 mg IV twice daily
Warfarin 5 mg daily - ON HOLD
Lisinopril 10 mg daily - HOLD
Losartan 50 mg daily (on hold until seen by Dr. Lark)
Amlodipine 5 mg ON HOLD
`),
    rows: [
      row("Metformin", "500 mg", "PO BID"),
      row("Gabapentin", "300 mg", "PO QID"),
      row("?Zentramab", "40 mg", "SubQ every 2 weeks"),
      row("Furosemide", "40 mg", "IV twice daily"),
      row("Warfarin", "5 mg", "daily", "stopped"),
      row("Lisinopril", "10 mg", "daily", "stopped"),
      row("Losartan", "50 mg", "daily", "stopped"),
      row("Amlodipine", "5 mg", "", "stopped"),
    ],
  },
  {
    id: "NoteBareNumbers",
    paper: "note",
    lines: pasted(`
moms meds
warfarin 5 twice a day
metformin 500 with breakfast
atorvastatin 40 at bedtime
aspirin 81 daily
omeprazole 20 mg 1 before breakfast
acetaminophen 2 at night if needed
`),
    rows: [
      row("Warfarin", "5", "twice a day"),
      row("Metformin", "500", "with breakfast"),
      row("Atorvastatin", "40", "at bedtime"),
      row("Aspirin", "81", "daily"),
      row("Omeprazole", "20 mg", "1 before breakfast"),
      row("Acetaminophen", "", "2 at night if needed"),
    ],
  },
  {
    id: "NoteSentences",
    paper: "note",
    lines: pasted(`
Mom's medicines
Lisinopril 10 mg every morning
Metformin 500 mg twice a day
tylenol if her knee hurts
I have started furosemide 20 mg daily
she quit the atorvastatin in May
We are not starting warfarin yet
`),
    rows: [
      row("Lisinopril", "10 mg", "every morning"),
      row("Metformin", "500 mg", "twice a day"),
      row("Tylenol|Acetaminophen", "", "if her knee hurts"),
      row("Furosemide", "20 mg", "daily"),
      row("Atorvastatin", "", "", "stopped"),
    ],
  },
  // The kinds a reviewer's fourth unseen set found short (2026-12-24).
  {
    id: "FormLabelsOneLine",
    paper: "doctor",
    lines: pasted(`
Medicine: Lisinopril Dose: 10 mg When: every morning
Medicine: Metformin Dose: 500 mg When: twice a day with meals
Medicine: Atorvastatin Dose: 40 mg When: at bedtime
`),
    rows: [
      row("Lisinopril", "10 mg", "every morning"),
      row("Metformin", "500 mg", "twice a day with meals"),
      row("Atorvastatin", "40 mg", "at bedtime"),
    ],
  },
  {
    id: "FormLabelsBlocks",
    paper: "portal",
    lines: pasted(`
Medication name: Lisinopril
Strength: 10 mg
Directions: Take 1 tablet daily
Medication name: Metformin
Strength: 500 mg
Directions: Take 1 tablet twice daily
Medication name: Sertraline
Strength: 50 mg
Directions: Take 1 tablet every morning
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
      row("Sertraline", "50 mg", "Take 1 tablet every morning"),
    ],
  },
  {
    id: "NoteTimesFirst",
    paper: "note",
    lines: pasted(`
Dad's pill schedule
Breakfast: lisinopril 10 mg
Breakfast: metformin 500 mg
Lunch: gabapentin 300 mg
Bedtime: atorvastatin 40 mg
Con el desayuno: omeprazole 20 mg
`),
    rows: [
      row("Lisinopril", "10 mg", "Breakfast"),
      row("Metformin", "500 mg", "Breakfast"),
      row("Gabapentin", "300 mg", "Lunch"),
      row("Atorvastatin", "40 mg", "Bedtime"),
      row("Omeprazole", "20 mg", "Con el desayuno"),
    ],
  },
  {
    id: "PharmacyQuantityDays",
    paper: "pharmacy",
    lines: pasted(`
Drug\tSig\tQty\tDays\tStop date
LISINOPRIL 10 MG TAB\tTAKE 1 TABLET DAILY\t90\t90\t
METFORMIN 500 MG TAB\tTAKE 1 TABLET TWICE DAILY\t180\t90\t
WARFARIN 5 MG TAB\tTAKE 1 TABLET EVERY EVENING\t30\t30\t11/02/2026
`),
    rows: [
      row("Lisinopril", "10 MG", "TAKE 1 TABLET DAILY"),
      row("Metformin", "500 MG", "TAKE 1 TABLET TWICE DAILY"),
      row("Warfarin", "5 MG", "TAKE 1 TABLET EVERY EVENING", "stopped"),
    ],
  },
  {
    id: "PharmacyNumbersAfter",
    paper: "pharmacy",
    lines: pasted(`
Prescription history
Lisinopril 10 mg tablet take 1 tablet daily 90 90
Metformin 500 mg tablet take 1 tablet twice daily 180 90
Sertraline 1OO mg tablet take 1 tablet daily 30 30
Amlodipine 5 rng tablet take 1 tablet daily 30 30
`),
    rows: [
      row("Lisinopril", "10 mg", "take 1 tablet daily"),
      row("Metformin", "500 mg", "take 1 tablet twice daily"),
      row("Sertraline", "100 mg", "take 1 tablet daily"),
      row("Amlodipine", "5 mg", "take 1 tablet daily"),
    ],
  },
  {
    id: "AppExportCommas",
    paper: "portal",
    lines: pasted(`
Name,Strength,Directions,Status
Lisinopril,10 mg,Take 1 tablet daily,Active
Metformin,500 mg,"Take 1 tablet twice daily, with meals",Active
Warfarin,5 mg,Take 1 tablet every evening,Stopped
Zentrafol,20 mg,Take 1 capsule at bedtime,Active
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily, with meals"),
      row("Warfarin", "5 mg", "Take 1 tablet every evening", "stopped"),
      row("?Zentrafol", "20 mg", "Take 1 capsule at bedtime"),
    ],
  },
  {
    id: "NoteDashWords",
    paper: "note",
    lines: pasted(`
Medicines
Lisinopril 10 mg - daily in the morning
Albuterol 90 mcg - into the lungs every 4 hours
Aspirin 81 mg - by mouth daily
Furosemide 20 mg - under the tongue daily
Ginkgo biloba - stop 2 weeks before surgery
Metformin 500 mg - twice a day
`),
    rows: [
      row("Lisinopril", "10 mg", "daily in the morning"),
      row("Albuterol", "90 mcg", "into the lungs every 4 hours"),
      row("Aspirin", "81 mg", "by mouth daily"),
      row("Furosemide", "20 mg", "under the tongue daily"),
      row("?Ginkgo biloba|Ginkgo biloba|Ginkgo", "", "stop 2 weeks before surgery"),
      row("Metformin", "500 mg", "twice a day"),
    ],
  },
  // Shapes a code review traced through the rules (2026-12-24): words taken out of a line or a column must
  // leave their mark.
  {
    id: "NoteSlashStates",
    paper: "note",
    lines: pasted(`
Warfarin / 5 mg / 1 tablet daily / stopped
Lisinopril / 10 mg / 1 daily / on hold
Metoprolol / 25 mg / 1 twice a day / hold if pulse below 60
Metformin / 500 mg / 1 twice a day
`),
    rows: [
      row("Warfarin", "5 mg", "1 tablet daily", "stopped"),
      row("Lisinopril", "10 mg", "1 daily", "stopped"),
      row("Metoprolol", "25 mg", "1 twice a day hold if pulse below 60"),
      row("Metformin", "500 mg", "1 twice a day"),
    ],
  },
  {
    id: "CardsNameAnother",
    paper: "pharmacy",
    lines: pasted(`
Omeprazole 20 mg capsule
Take 1 capsule daily while taking aspirin
Lisinopril 10 mg tablet
Take 1 tablet daily
Metformin 500 mg tablet
Take 1 tablet twice daily if not taking warfarin
`),
    rows: [
      row("Omeprazole", "20 mg", "Take 1 capsule daily while taking aspirin"),
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily if not taking warfarin"),
    ],
  },
  {
    id: "NoteTimesAndCounts",
    paper: "note",
    lines: pasted(`
Breakfast: metformin 500 mg 2 tablets
Bedtime: atorvastatin 40 mg 1 tablet
Lunch: gabapentin 300 mg
`),
    rows: [
      row("Metformin", "500 mg", "Breakfast 2 tablets"),
      row("Atorvastatin", "40 mg", "Bedtime 1 tablet"),
      row("Gabapentin", "300 mg", "Lunch"),
    ],
  },
  {
    id: "CaregiverTableNow",
    paper: "note",
    lines: pasted(`
Pill\tSize\tBreakfast\tNow
Lisinopril\t10 mg\t1\tyes
Metformin\t500 mg\t1\tyes
Warfarin\t5 mg\t1\tstopped
`),
    rows: [
      row("Lisinopril", "10 mg", "Breakfast 1"),
      row("Metformin", "500 mg", "Breakfast 1"),
      row("Warfarin", "5 mg", "Breakfast 1", "stopped"),
    ],
  },
  {
    id: "TableStoppedColumn",
    paper: "portal",
    lines: pasted(`
Medication\tStrength\tDirections\tStopped
Lisinopril\t10 mg\tTake 1 tablet daily\t
Warfarin\t5 mg\tTake 1 tablet daily\tYes
Gabapentin\t300 mg\tTake 1 capsule at bedtime\tin October
Metformin\t500 mg\tTake 1 tablet twice daily\tNo
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Warfarin", "5 mg", "Take 1 tablet daily", "stopped"),
      row("Gabapentin", "300 mg", "Take 1 capsule at bedtime", "stopped"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
    ],
  },
  {
    id: "AppExportEmptyCells",
    paper: "portal",
    lines: pasted(`
Name,Strength,Directions,Status,Notes
Lisinopril,10 mg,Take 1 tablet daily,Active,
Sertraline,50 mg,Take 1 tablet daily, with breakfast,Active,
Warfarin,5 mg,Take 1 tablet every evening,Stopped,bleeding
Metformin,500 mg,Take 1 tablet twice daily,Active,
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Sertraline", "50 mg", "Take 1 tablet daily, with breakfast"),
      row("Warfarin", "5 mg", "Take 1 tablet every evening", "stopped"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
    ],
  },
  // The code review's later lines (2026-12-24): what is printed beside a medicine and read into no value.
  {
    id: "NoteSlashLeftOver",
    paper: "note",
    lines: pasted(`
Warfarin / 5 mg / 1 daily / except Sundays
Lisinopril / 10 mg / 1 daily / skip Mondays
Sertraline / 50 mg / 1 daily / alternate days
Losartan / 50 mg / 1 daily / replaced by valsartan
Atorvastatin / 40 mg / 1 at bedtime / off for now
Metformin / 500 mg / 1 twice a day / discontinued 3/4
Amlodipine / 5 mg / 1 daily
`),
    rows: [
      row("Warfarin", "5 mg", "1 daily"),
      row("Lisinopril", "10 mg", "1 daily"),
      row("Sertraline", "50 mg", "1 daily"),
      row("Losartan", "50 mg", "1 daily"),
      row("Atorvastatin", "40 mg", "1 at bedtime"),
      row("Metformin", "500 mg", "1 twice a day", "stopped"),
      row("Amlodipine", "5 mg", "1 daily"),
    ],
  },
  {
    id: "TableNotesColumn",
    paper: "portal",
    lines: pasted(`
Medication\tStrength\tDirections\tNotes
Lisinopril\t10 mg\tTake 1 tablet daily\t
Warfarin\t5 mg\tTake 1 tablet daily\tstopped 3/4
Metformin\t500 mg\tTake 1 tablet twice daily\twith meals
Gabapentin\t300 mg\tTake 1 capsule at bedtime\tdiscontinued
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Warfarin", "5 mg", "Take 1 tablet daily", "stopped"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
      row("Gabapentin", "300 mg", "Take 1 capsule at bedtime", "stopped"),
    ],
  },
  {
    id: "CardsNotesAndEnd",
    paper: "pharmacy",
    lines: pasted(`
Warfarin 5 mg tablet
Take 1 tablet daily
Notes: stopped 3/4
Sertraline 50 mg tablet
Take 1 tablet daily
Ended: 3/4/2026
Lisinopril 10 mg tablet
Take 1 tablet daily
Metformin 500 mg tablet
Take 1 tablet twice daily
Comments: hold before scan
`),
    rows: [
      row("Warfarin", "5 mg", "Take 1 tablet daily", "stopped"),
      row("Sertraline", "50 mg", "Take 1 tablet daily", "stopped"),
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
    ],
  },
  // An independent read's lines and a reviewer's older set's kinds (2026-12-24).
  {
    id: "CardsSlotTails",
    paper: "pharmacy",
    lines: pasted(`
Warfarin 5 mg tablet
Take 1 tablet daily
Prescribed by: Dr. Lark - stopped 3/4
Sertraline 50 mg tablet
Take 1 tablet daily
Started: 1/5/2026, stopped 3/4/2026
Metformin 500 mg tablet
Take 1 tablet twice daily
Refills: 0 - discontinued by Dr. Lark
Lisinopril 10 mg tablet
Take 1 tablet daily
Start: 1/5/2026 End: 3/4/2026
Amlodipine 5 mg tablet
Take 1 tablet daily
Prescribed by: Dr. Lark
`),
    rows: [
      row("Warfarin", "5 mg", "Take 1 tablet daily", "stopped"),
      row("Sertraline", "50 mg", "Take 1 tablet daily", "stopped"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily", "stopped"),
      row("Lisinopril", "10 mg", "Take 1 tablet daily", "stopped"),
      row("Amlodipine", "5 mg", "Take 1 tablet daily"),
    ],
  },
  {
    id: "FacilityOrdersStopped",
    paper: "doctor",
    lines: pasted(`
Active Orders
Sertraline Tablet 50 MG Give 1 tablet by mouth one time a day
Metformin Tablet 500 MG Give 1 tablet by mouth two times a day
Discontinued Orders
Lisinopril Tablet 10 MG Give 1 tablet by mouth at bedtime
Warfarin Tablet 5 MG Give 1 tablet by mouth one time a day
`),
    rows: [
      row("Sertraline", "50 mg", "Give 1 tablet by mouth one time a day"),
      row("Metformin", "500 mg", "Give 1 tablet by mouth two times a day"),
      row("Lisinopril", "10 mg", "Give 1 tablet by mouth at bedtime", "stopped"),
      row("Warfarin", "5 mg", "Give 1 tablet by mouth one time a day", "stopped"),
    ],
  },
  // Words of state the rules read wrongly or not at all (a second independent read, 2026-12-24). Which line a
  // lone state belongs to, a heading or a column nobody wrote down, an end hidden in a slot: on such a page no
  // row is sure (`listState.test.ts`), whatever each row is read as.
  {
    id: "CardsLoneStop",
    paper: "pharmacy",
    lines: pasted(`
Lisinopril 10 mg tablet
Take 1 tablet daily
Discontinued
Metformin 500 mg tablet
Take 1 tablet twice daily
Atorvastatin 40 mg tablet
Take 1 tablet at bedtime
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet daily", "stopped"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
      row("Atorvastatin", "40 mg", "Take 1 tablet at bedtime"),
    ],
  },
  {
    id: "NoteStateHeadings",
    paper: "note",
    lines: pasted(`
Medications on hold
Warfarin 5 mg tablet take 1 tablet daily
Finished medications
Sertraline 50 mg tablet take 1 tablet daily
Current medications
Lisinopril 10 mg tablet take 1 tablet daily
`),
    rows: [
      row("Warfarin", "5 mg", "take 1 tablet daily", "stopped"),
      row("Sertraline", "50 mg", "take 1 tablet daily", "stopped"),
      row("Lisinopril", "10 mg", "take 1 tablet daily"),
    ],
  },
  {
    id: "TableHoldColumn",
    paper: "portal",
    lines: pasted(`
Medication\tStrength\tDirections\tOn hold
Warfarin\t5 mg\tTake 1 tablet daily\tYes
Lisinopril\t10 mg\tTake 1 tablet daily\tNo
Metformin\t500 mg\tTake 1 tablet twice daily\tNo
`),
    rows: [
      row("Warfarin", "5 mg", "Take 1 tablet daily", "stopped"),
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily"),
    ],
  },
  {
    id: "CardsEndInSlot",
    paper: "pharmacy",
    lines: pasted(`
Sertraline 50 mg tablet
Take 1 tablet daily
Started: 1/5/2026-3/4/2026
Metformin 500 mg tablet
Take 1 tablet twice daily
Prescribed by: Dr. Lark COMPLETED
Lisinopril 10 mg tablet
Take 1 tablet daily
Prescribed by: Dr. Lark
`),
    rows: [
      row("Sertraline", "50 mg", "Take 1 tablet daily", "stopped"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily", "stopped"),
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
    ],
  },
  // A heading of state nobody wrote down, straight under a medicine's line (the supervisor's seventh unseen
  // set, 2026-12-24): it is no line of the medicine over it.
  {
    id: "NoteHoldHeading",
    paper: "discharge",
    lines: pasted(`
Keep taking:
Lisinopril 10 mg tablet take 1 tablet daily
Metformin 500 mg tablet take 1 tablet twice daily
On hold until your surgeon says to restart:
Warfarin 5 mg tablet take 1 tablet daily
Aspirin 81 mg tablet take 1 tablet daily
`),
    rows: [
      row("Lisinopril", "10 mg", "take 1 tablet daily"),
      row("Metformin", "500 mg", "take 1 tablet twice daily"),
      row("Warfarin", "5 mg", "take 1 tablet daily", "stopped"),
      row("Aspirin", "81 mg", "take 1 tablet daily", "stopped"),
    ],
  },
  // A pharmacy's line pairs, "Rx:" over "Sig:" (the supervisor's eighth unseen set, 2026-12-24): each medicine
  // got the one before's directions.
  {
    id: "NoteRxSig",
    paper: "pharmacy",
    lines: pasted(`
Rx: Lisinopril 10 mg tablet
Sig: Take 1 tablet daily
Rx: Metformin 500 mg tablet
Sig: Take 1 tablet twice daily with meals
Rx: Sertraline 50 mg tablet
Sig: Take 1 tablet every morning
Rx: Gabapentin 300 mg capsule
Sig: Take 1 capsule at bedtime
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet daily"),
      row("Metformin", "500 mg", "Take 1 tablet twice daily with meals"),
      row("Sertraline", "50 mg", "Take 1 tablet every morning"),
      row("Gabapentin", "300 mg", "Take 1 capsule at bedtime"),
    ],
  },
  // A reason's column close beside the directions (the supervisor's sixth unseen set): where a row's
  // directions reach under "Reason", the two print as one run of words, and a reason that reads as directions
  // goes into them.
  {
    id: "TableReasonBeside",
    paper: "doctor",
    lines: printed(
      [0, 170, 250, 450, 610, 720, 790],
      `
Medication | Strength | Directions | Reason | Prescriber | Qty | Refills
Warfarin | 5 mg | Take 1 tablet every evening | Atrial fibrillation | Dr. Lark | 30 | 2
Furosemide | 20 mg | Take 1 tablet twice daily | Swelling | Dr. Okafor | 60 | 0
Losartan | 50 mg | Take 1 tablet daily | Blood pressure | Dr. Okafor | 90 | 1
Sertraline | 50 mg | Take 1 tablet at bedtime | Sleep and appetite | Dr. Lark | 30 | 3
`,
    ),
    rows: [
      row("Warfarin", "5 mg", "Take 1 tablet every evening"),
      row("Furosemide", "20 mg", "Take 1 tablet twice daily"),
      row("Losartan", "50 mg", "Take 1 tablet daily"),
      row("Sertraline", "50 mg", "Take 1 tablet at bedtime"),
    ],
  },
  // Sections under headings in words no list has (the supervisor's ninth unseen set, 2026-12-24), and a tail
  // of the directions that says a state in words no list has.
  {
    id: "NoteOwnWordSections",
    paper: "note",
    lines: pasted(`
~ Using these ~
Lisinopril 10 mg 1 daily
Metformin 500 mg 1 twice a day
~ Not using anymore ~
Warfarin 5 mg 1 daily
Sertraline 50 mg 1 every morning, ran out and not renewing
`),
    rows: [
      row("Lisinopril", "10 mg", "1 daily"),
      row("Metformin", "500 mg", "1 twice a day"),
      row("Warfarin", "5 mg", "1 daily", "stopped"),
      row("Sertraline", "50 mg", "1 every morning", "stopped"),
    ],
  },
  // A clinic's short words after "Sig:" (the supervisor's eighth unseen set): the line began an entry of its
  // own with no name, and was dropped unseen under a ticked row.
  {
    id: "NoteRxSigShort",
    paper: "doctor",
    lines: pasted(`
Example Neurology Associates
Rx: gabapentin 300 mg cap
Sig: 1 cap PO TID
Rx: sertraline 50 mg tab
Sig: 1 tab PO daily
Rx: furosemide 20 mg tab
Sig: 1 tab PO BID
Rx: losartan 50 mg tab
Sig: 1 tab PO qHS
`),
    rows: [
      row("Gabapentin", "300 mg", "1 cap PO TID"),
      row("Sertraline", "50 mg", "1 tab PO daily"),
      row("Furosemide", "20 mg", "1 tab PO BID"),
      row("Losartan", "50 mg", "1 tab PO qHS"),
    ],
  },
  // What a medicine is for, beside how it is taken (the user on their own list, 2026-12-24: "some things that
  // were 'conditions' came back as 'directions'"). Set off by a mark, in brackets, in a cell, under a label or
  // between the strength and the directions: never a part of the directions.
  {
    id: "NoteReasonSetOff",
    paper: "note",
    lines: pasted(`
Mom's medicines
Lisinopril 10 mg tablet daily - high blood pressure
Metformin 500 mg tablet twice daily - diabetes
Atorvastatin 20 mg tablet at bedtime (cholesterol)
Sertraline 50 mg tablet, 1 every morning, mood
Furosemide 20 mg tablet 1 daily swelling
`),
    rows: [
      row("Lisinopril", "10 mg", "daily"),
      row("Metformin", "500 mg", "twice daily"),
      row("Atorvastatin", "20 mg", "at bedtime"),
      row("Sertraline", "50 mg", "1 every morning"),
      row("Furosemide", "20 mg", "1 daily"),
    ],
  },
  {
    id: "NoteReasonBetween",
    paper: "note",
    lines: pasted(`
Lisinopril 10 mg - hypertension - 1 tablet daily
Metformin 500 mg - diabetes - 1 tablet twice daily
Gabapentin 300 mg - nerve pain - 1 capsule three times daily
`),
    rows: [
      row("Lisinopril", "10 mg", "1 tablet daily"),
      row("Metformin", "500 mg", "1 tablet twice daily"),
      row("Gabapentin", "300 mg", "1 capsule three times daily"),
    ],
  },
  {
    id: "PastedCellsReason",
    paper: "portal",
    lines: pasted(`
Lisinopril 10 mg\tDaily\tHypertension
Metformin 500 mg\tTwice daily\tDiabetes
Sertraline 50 mg\tAt bedtime\tDepression
`),
    rows: [
      row("Lisinopril", "10 mg", "Daily"),
      row("Metformin", "500 mg", "Twice daily"),
      row("Sertraline", "50 mg", "At bedtime"),
    ],
  },
  {
    id: "CardsIndication",
    paper: "doctor",
    lines: pasted(`
Lisinopril 10 mg tablet
Sig: 1 tab PO daily
Indication: HTN
Metformin 500 mg tablet
Sig: 1 tab PO BID
Indication: DM2
Losartan 50 mg tablet
Take 1 tablet daily
For: blood pressure
`),
    rows: [
      row("Lisinopril", "10 mg", "1 tab PO daily"),
      row("Metformin", "500 mg", "1 tab PO BID"),
      row("Losartan", "50 mg", "Take 1 tablet daily"),
    ],
  },
  {
    id: "PortalIndicationSentence",
    paper: "portal",
    lines: pasted(`
Current medications
Lisinopril 10 mg tablet: Take 1 tablet by mouth daily. Indication: hypertension
Metformin 500 mg tablet: Take 1 tablet by mouth twice daily with meals, for diabetes
Atorvastatin 20 mg tablet: Take 1 tablet by mouth at bedtime (for cholesterol)
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily"),
      row("Metformin", "500 mg", "Take 1 tablet by mouth twice daily with meals"),
      row("Atorvastatin", "20 mg", "Take 1 tablet by mouth at bedtime"),
    ],
  },
  {
    id: "TableConditionColumn",
    paper: "portal",
    lines: printed(
      [0, 200, 300, 620],
      `
Medication | Dose | Frequency | Condition
Lisinopril | 10 mg | Daily | Hypertension
Metformin | 500 mg | Twice daily | Type 2 diabetes
Warfarin | 5 mg | Every evening | Atrial fibrillation
`,
    ),
    rows: [
      row("Lisinopril", "10 mg", "Daily"),
      row("Metformin", "500 mg", "Twice daily"),
      row("Warfarin", "5 mg", "Every evening"),
    ],
  },
  // A state said in words no list has, of another row than the one it stands by (B-3561): a note in brackets
  // on the medicine that took its place, and a sentence under the list. No row of such a page is sure.
  {
    id: "NoteUnknownWordsElsewhere",
    paper: "note",
    lines: pasted(`
Dad's pills
Lisinopril 10 mg tablet 1 daily (in place of the losartan)
Losartan 50 mg tablet 1 daily
Metformin 500 mg tablet 1 twice daily
Warfarin 5 mg tablet 1 every evening
The bottom one he gave up in March
`),
    rows: [
      row("Lisinopril", "10 mg", "1 daily"),
      row("Losartan", "50 mg", "1 daily", "stopped"),
      row("Metformin", "500 mg", "1 twice daily"),
      row("Warfarin", "5 mg", "1 every evening", "stopped"),
    ],
  },
  // Ordinary shapes that lost their ticks to words that say nothing of how a medicine is taken (B-3559): a
  // count after a hash, a slot after a slot, a portal's button, a receipt's closing line, and the marks and
  // labels other than a dash and "Sig" that set a medicine off from its directions.
  {
    id: "PharmacyReceiptCounts",
    paper: "pharmacy",
    lines: pasted(`
LISINOPRIL 10MG   #30
1 TAB EVERY MORNING
METFORMIN 500MG   #60
1 TAB TWICE DAILY
SERTRALINE 50MG   #30
1 TAB AT BEDTIME
THANK YOU
`),
    rows: [
      row("Lisinopril", "10 mg", "1 TAB EVERY MORNING"),
      row("Metformin", "500 mg", "1 TAB TWICE DAILY"),
      row("Sertraline", "50 mg", "1 TAB AT BEDTIME"),
    ],
  },
  {
    id: "PharmacyStackTwoSlots",
    paper: "pharmacy",
    lines: pasted(`
AMLODIPINE 5 MG TAB
TAKE ONE TABLET DAILY
QTY 90   PRESCRIBER: T. EXAMPLE MD
ATORVASTATIN 20 MG TAB
TAKE ONE TABLET EVERY EVENING
QTY 90   PRESCRIBER: R. SAMPLE NP
`),
    rows: [
      row("Amlodipine", "5 mg", "TAKE ONE TABLET DAILY"),
      row("Atorvastatin", "20 mg", "TAKE ONE TABLET EVERY EVENING"),
    ],
  },
  {
    id: "PortalCardsButton",
    paper: "portal",
    lines: pasted(`
Lisinopril 10 mg tablet
1 tablet daily
Ordering provider: Dr. Tessa Example
Request refill
Metformin 500 mg tablet
1 tablet twice daily
Ordering provider: Rana Sample, NP
Request refill
`),
    rows: [row("Lisinopril", "10 mg", "1 tablet daily"), row("Metformin", "500 mg", "1 tablet twice daily")],
  },
  {
    id: "NoteEqualsAndArrows",
    paper: "note",
    lines: pasted(`
Lisinopril 10 mg = 1 tab daily
Metformin 500 mg = 1 tab twice a day
Sertraline 50 mg ---> 1 tablet at night
Amlodipine 5 mg -> 1 tablet in the morning
`),
    rows: [
      row("Lisinopril", "10 mg", "1 tab daily"),
      row("Metformin", "500 mg", "1 tab twice a day"),
      row("Sertraline", "50 mg", "1 tablet at night"),
      row("Amlodipine", "5 mg", "1 tablet in the morning"),
    ],
  },
  {
    id: "FormProductLabels",
    paper: "portal",
    lines: pasted(`
Product: Lisinopril 10 mg tablet
Patient directions: one tablet each morning
Product: Metformin 500 mg tablet
Patient directions: one tablet twice a day
item - sertraline 50 mg
how to take - one in the morning
item - amlodipine 5 mg
how to take - one with supper
`),
    rows: [
      row("Lisinopril", "10 mg", "one tablet each morning"),
      row("Metformin", "500 mg", "one tablet twice a day"),
      row("Sertraline", "50 mg", "one in the morning"),
      row("Amlodipine", "5 mg", "one with supper"),
    ],
  },
  // A pharmacy's tables under heads the rules didn't know: "Str", "Days", "Rx no.", "Label instructions".
  {
    id: "PharmacyProfileShortHeads",
    paper: "pharmacy",
    lines: printed(
      [0, 360, 470, 860],
      `
Drug name | Str | Directions | Days
LISINOPRIL | 10 MG | TAKE 1 TABLET DAILY | 30
METFORMIN | 500 MG | TAKE 1 TABLET TWICE DAILY | 90
ATORVASTATIN | 20 MG | TAKE 1 TABLET AT BEDTIME | 90
`,
    ),
    rows: [
      row("Lisinopril", "10 mg", "TAKE 1 TABLET DAILY"),
      row("Metformin", "500 mg", "TAKE 1 TABLET TWICE DAILY"),
      row("Atorvastatin", "20 mg", "TAKE 1 TABLET AT BEDTIME"),
    ],
  },
  {
    id: "PharmacySlipLabelInstructions",
    paper: "pharmacy",
    lines: printed(
      [0, 120, 520],
      `
Rx no. | Item | Label instructions
771201 | Amlodipine 5 mg tablet | Take one tablet every evening
771202 | Sertraline 50 mg tablet | Take one tablet each morning
771203 | Warfarin 5 mg tablet | Take one tablet daily with water
`,
    ),
    rows: [
      row("Amlodipine", "5 mg", "Take one tablet every evening"),
      row("Sertraline", "50 mg", "Take one tablet each morning"),
      row("Warfarin", "5 mg", "Take one tablet daily with water"),
    ],
  },
  // A register with a Dose column and one taken at a time: the dose is the strength. Its Stop date column
  // names no state by standing there: a day in it is its row's, and the rows with none are as read.
  {
    id: "TableDoseOneAtATime",
    paper: "doctor",
    lines: printed(
      [0, 240, 340, 640, 780],
      `
Medication | Dose | Directions | Start date | Stop date
Lisinopril | 10 mg | 1 daily | 04/11/2026 |
Metformin | 500 mg | 1 twice daily | 04/11/2026 |
Warfarin | 5 mg | 1 every evening | 01/06/2026 | 11/02/2026
Sertraline | 100 mg | 2 at bedtime | 07/19/2026 |
`,
    ),
    rows: [
      row("Lisinopril", "10 mg", "1 daily"),
      row("Metformin", "500 mg", "1 twice daily"),
      row("Warfarin", "5 mg", "1 every evening", "stopped"),
      row("Sertraline", "100 mg", "2 at bedtime"),
    ],
  },
  // What a blind set found (meds11, B-3559). What a medicine is for, said before how it is taken, is no part
  // of how: such rows had opened ticked with it in their directions.
  {
    id: "NoteForBeforeDirections",
    paper: "note",
    lines: pasted(`
Lisinopril 10 mg for blood pressure, one in the morning
Metformin 500 mg for sugar, one twice a day
Sertraline 50 mg for mood, one at bedtime
Atorvastatin 20 mg (cholesterol) - one at night
`),
    rows: [
      row("Lisinopril", "10 mg", "one in the morning"),
      row("Metformin", "500 mg", "one twice a day"),
      row("Sertraline", "50 mg", "one at bedtime"),
      row("Atorvastatin", "20 mg", "one at night"),
    ],
  },
  // A portal's printout with each brand in brackets, a prescriber under each medicine and a foot.
  {
    id: "PortalBrandInBrackets",
    paper: "portal",
    lines: pasted(`
lisinopril (Zestril) 10 mg tablet
Instructions: Take 1 tablet by mouth daily
Prescribed by: Dr. Tessa Example
metformin (Glucophage) 500 mg tablet
Instructions: Take 1 tablet by mouth twice daily
Prescribed by: Dr. Tessa Example
sertraline (Zoloft) 50 mg tablet
Instructions: Take 1 tablet by mouth at bedtime
Prescribed by: Rana Sample, NP
Printed by R. Sample 12/20/2026   Initials: ____
Next visit 01/12/2027
`),
    rows: [
      row("Lisinopril", "10 mg", "Take 1 tablet by mouth daily"),
      row("Metformin", "500 mg", "Take 1 tablet by mouth twice daily"),
      row("Sertraline", "50 mg", "Take 1 tablet by mouth at bedtime"),
    ],
  },
  // A Dose beside a Route and a Frequency, and no count anywhere: the dose is all the page says of how much.
  {
    id: "TableDoseRouteFrequency",
    paper: "doctor",
    lines: printed(
      [0, 240, 340, 420],
      `
Medication | Dose | Route | Frequency
Lisinopril | 10 mg | PO | daily
Metformin | 500 mg | PO | twice daily
Sertraline | 50 mg | PO | at bedtime
`,
    ),
    rows: [
      row("Lisinopril", "10 mg", "PO daily"),
      row("Metformin", "500 mg", "PO twice daily"),
      row("Sertraline", "50 mg", "PO at bedtime"),
    ],
  },
];
