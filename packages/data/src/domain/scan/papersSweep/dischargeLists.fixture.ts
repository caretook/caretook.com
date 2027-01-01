import type { SweepPaper } from "./sweep";

import { h, p, t } from "../papers.fixture";
import { base } from "./sheetsOf";

// Ordinary papers: lists and tables for home, and what was given.
export const papers = (): SweepPaper[] => {
  const { D, D2, V, E, none } = base();
  return [
    D(
      "b1",
      "Discharge Instructions",
      [
        h("Medicines to take at home"),
        p(
          "Furosemide 20 mg - take 1 tablet by mouth every morning",
          "Lisinopril 5 mg - take 1 tablet by mouth every day",
          "Simvastatin 40 mg - take 1 tablet by mouth at bedtime",
        ),
        h("Medicines to stop taking"),
        p("Naproxen 500 mg", "Potassium chloride 10 mEq"),
      ],
      {
        h: {
          Furosemide: "20 mg|take 1 tablet by mouth every morning",
          Lisinopril: "5 mg|take 1 tablet by mouth every day",
          Simvastatin: "40 mg|take 1 tablet by mouth at bedtime",
        },
        g: {},
      },
    ),
    D(
      "b2",
      "Discharge Medication List",
      [
        t(
          ["Medicine", "Dose", "When to take it"],
          ["Amiodarone", "200 mg", "Once a day"],
          ["Rivaroxaban", "20 mg", "Once a day with supper"],
          ["Metoprolol succinate", "100 mg", "Once a day"],
          ["Levothyroxine", "50 mcg", "Once a day before breakfast"],
        ),
      ],
      {
        h: {
          Amiodarone: "200 mg|Once a day",
          Rivaroxaban: "20 mg|Once a day with supper",
          "Metoprolol succinate": "100 mg|Once a day",
          Levothyroxine: "50 mcg|Once a day before breakfast",
        },
        g: {},
      },
    ),
    D(
      "b3",
      "Hospital Stay Summary",
      [
        h("Medicines you got in the hospital"),
        t(
          ["Medicine", "Dose", "Given"],
          ["Cefazolin", "2 g IV", "12/15/2026 7:30 AM"],
          ["Hydromorphone", "0.5 mg IV", "12/15/2026 11:45 AM"],
          ["Ondansetron", "4 mg IV", "12/15/2026 12:10 PM"],
        ),
        h("Medicines for home"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["Tramadol", "50 mg", "1 tablet every 6 hours as needed for pain"],
          ["Docusate", "100 mg", "1 capsule twice a day"],
        ),
      ],
      {
        h: {
          Tramadol: "50 mg|1 tablet every 6 hours as needed for pain",
          Docusate: "100 mg|1 capsule twice a day",
        },
        g: {
          Cefazolin: "2 g|2026-12-15T07:30",
          Hydromorphone: "0.5 mg|2026-12-15T11:45",
          Ondansetron: "4 mg|2026-12-15T12:10",
        },
      },
    ),
    D(
      "b4",
      "Discharge Instructions",
      [
        h("Your medicines"),
        p(
          "Take these medicines as directed.",
          "Apixaban 2.5 mg: 1 tablet two times a day",
          "Diltiazem 180 mg: 1 capsule once a day",
          "Furosemide 40 mg: 1 tablet once a day, skip if dizzy",
          "Bring this list to every visit.",
        ),
      ],
      { h: { Apixaban: "2.5 mg|1 tablet two times a day", Diltiazem: "180 mg|1 capsule once a day" }, g: {} },
    ),
    D(
      "b5",
      "Physician Discharge Summary",
      [
        h("Brief Hospital Course"),
        p(
          "81 year old female admitted with a urinary tract infection and confusion.",
          "She received ceftriaxone 1 g IV daily for three days and was changed to cephalexin.",
        ),
        h("Condition at Discharge"),
        p("Stable"),
        h("Discharge Medications"),
        p(
          "Cephalexin 500 mg PO QID x 5 days (new)",
          "Donepezil 10 mg PO QHS",
          "Amlodipine 5 mg PO daily",
          "Memantine 10 mg PO BID",
        ),
        h("Medications Stopped"),
        p("Oxybutynin 5 mg PO BID, caused confusion"),
      ],
      {
        h: {
          Cephalexin: ["500 mg|PO QID x 5 days (new)", "500 mg|PO QID x 5 days"],
          Donepezil: "10 mg|PO QHS",
          Amlodipine: "5 mg|PO daily",
          Memantine: "10 mg|PO BID",
        },
        g: {},
      },
    ),
    D(
      "b6",
      "Discharge Medications",
      [
        t(
          ["Medication", "Before you came in", "Now take", "What changed"],
          ["Lisinopril", "10 mg once a day", "20 mg once a day", "Dose increased"],
          ["Metformin", "500 mg twice a day", "500 mg twice a day", "No change"],
          ["Glipizide", "5 mg once a day", "Do not take", "Stopped"],
          ["Insulin glargine", "Not taking", "10 units at bedtime", "New"],
        ),
      ],
      {
        h: {
          Lisinopril: "20 mg|once a day",
          Metformin: "500 mg|twice a day",
          "Insulin glargine": ["10 units|at bedtime", "|10 units at bedtime"],
        },
        g: {},
      },
    ),
    D(
      "b7",
      "Discharge Instructions",
      [
        h("Hold these medicines"),
        p("Warfarin 5 mg - do not take until you see Dr. Pretend on 12/23/2026"),
        h("Keep taking these medicines"),
        p(
          "Carbidopa-levodopa 25-100 mg - 1 tablet three times a day",
          "Escitalopram 10 mg - 1 tablet every morning",
        ),
      ],
      {
        h: {
          "Carbidopa-levodopa": "25-100 mg|1 tablet three times a day",
          Escitalopram: "10 mg|1 tablet every morning",
        },
        g: {},
      },
    ),
    D2(
      "b8",
      "Discharge Packet",
      [
        h("Medication list"),
        t(
          ["Name", "Strength", "How to take", "Next due"],
          ["Aspirin", "81 mg", "1 tablet daily", "12/20 AM"],
          ["Clopidogrel", "75 mg", "1 tablet daily", "12/20 AM"],
          ["Rosuvastatin", "20 mg", "1 tablet at bedtime", "12/19 PM"],
        ),
      ],
      [
        h("Medicine safety"),
        p(
          "Do not stop clopidogrel without talking to your heart doctor.",
          "Keep medicines away from children.",
        ),
      ],
      {
        h: {
          Aspirin: "81 mg|1 tablet daily",
          Clopidogrel: "75 mg|1 tablet daily",
          Rosuvastatin: "20 mg|1 tablet at bedtime",
        },
        g: {},
      },
    ),
    V(
      "b9",
      "Primary Care Visit",
      [
        h("Assessment and Plan"),
        p(
          "1. Hypertension: controlled. Continue losartan 50 mg daily.",
          "2. Diabetes: A1c 7.9. Start empagliflozin 10 mg every morning.",
          "3. Knee pain: stop naproxen. Use acetaminophen 500 mg as needed.",
        ),
        h("Return visit"),
        p("3 months"),
      ],
      {
        h: { Losartan: "50 mg|daily", Empagliflozin: "10 mg|every morning", Acetaminophen: "500 mg|*" },
        g: {},
      },
    ),
    V(
      "b10",
      "Urgent Care Discharge",
      [
        h("Your diagnosis"),
        p("Bronchitis with wheezing"),
        h("Given in clinic"),
        p("Ipratropium-albuterol nebulizer 3 mL at 5:10 PM", "Prednisone 40 mg by mouth at 5:25 PM"),
        h("Your new medicines"),
        p(
          "Prednisone 20 mg, 2 tablets by mouth once a day for 4 days",
          "Albuterol inhaler 90 mcg, 2 puffs every 4 to 6 hours as needed",
        ),
      ],
      {
        h: {
          Prednisone: "20 mg|2 tablets by mouth once a day for 4 days",
          Albuterol: "90 mcg|2 puffs every 4 to 6 hours as needed",
        },
        g: { "Ipratropium and albuterol": "3 mL|2026-12-18T17:10", Prednisone: "40 mg|2026-12-18T17:25" },
      },
    ),
    V(
      "b11",
      "ED Visit Summary",
      [
        p("Arrival: 12/18/2026 1:05 PM", "Departure: 12/18/2026 6:20 PM"),
        h("Medications you received"),
        p(
          "acetaminophen 1,000 mg by mouth, 1:40 PM",
          "lidocaine 1% injection, 2:15 PM",
          "tetanus and diphtheria toxoids 0.5 mL injection, 2:30 PM",
        ),
        h("What to do at home"),
        p("Keep the cut dry for 24 hours.", "Stitches out in 10 days."),
      ],
      {
        h: {},
        g: {
          Acetaminophen: "1,000 mg|2026-12-18T13:40",
          Lidocaine: "*",
          "Tetanus and diphtheria toxoids": "0.5 mL|2026-12-18T14:30",
        },
      },
    ),
    D(
      "b12",
      "Medication Reconciliation at Discharge",
      [
        t(
          ["Home Medication", "Dose", "Frequency", "Continue", "Stop", "Change"],
          ["Losartan", "50 mg", "daily", "X", "", ""],
          ["Hydrochlorothiazide", "12.5 mg", "daily", "", "X", ""],
          ["Atorvastatin", "20 mg", "nightly", "X", "", ""],
        ),
        h("New medications"),
        t(["Medication", "Dose", "Frequency"], ["Nitrofurantoin", "100 mg", "twice a day for 5 days"]),
      ],
      {
        h: {
          Losartan: "50 mg|daily",
          Atorvastatin: "20 mg|nightly",
          Nitrofurantoin: "100 mg|twice a day for 5 days",
        },
        g: {},
      },
    ),
    D(
      "b13",
      "Discharge Instructions - Heart Failure",
      [
        h("Your heart failure medicines"),
        p(
          "Water pill: torsemide 20 mg every morning",
          "Beta blocker: metoprolol succinate 25 mg every evening",
          "Spironolactone 12.5 mg every morning",
        ),
        h("Weigh yourself"),
        p("Call if you gain 3 pounds in a day or 5 pounds in a week."),
      ],
      {
        h: {
          Torsemide: "20 mg|every morning",
          "Metoprolol succinate": "25 mg|every evening",
          Spironolactone: "12.5 mg|every morning",
        },
        g: {},
      },
    ),
    D(
      "b14",
      "Discharge Summary",
      [
        h("Medications Administered in Last 24 Hours"),
        t(
          ["Medication", "Dose", "Route", "Admin Time"],
          ["Piperacillin-tazobactam", "3.375 g", "IV", "12/18/2026 22:00"],
          ["Piperacillin-tazobactam", "3.375 g", "IV", "12/19/2026 04:00"],
          ["Pantoprazole", "40 mg", "PO", "12/19/2026 06:30"],
          ["Heparin", "5,000 units", "SUBQ", "12/19/2026 06:30"],
        ),
        h("Discharge Medications"),
        p("Ciprofloxacin 500 mg PO BID for 7 days", "Metronidazole 500 mg PO TID for 7 days"),
      ],
      {
        h: { Ciprofloxacin: "500 mg|PO BID for 7 days", Metronidazole: "500 mg|PO TID for 7 days" },
        g: {
          "Piperacillin and tazobactam": "3.375 g|2026-12-18T22:00 2026-12-19T04:00",
          Pantoprazole: "40 mg|2026-12-19T06:30",
          Heparin: "5,000 units|2026-12-19T06:30",
        },
      },
    ),
    D(
      "b15",
      "Rehab Discharge Form",
      [
        h("Medicines sent home with resident"),
        t(
          ["Medicine", "Strength", "Directions", "Amount sent"],
          ["Gabapentin", "100 mg", "1 capsule three times a day", "42"],
          ["Trazodone", "50 mg", "1 tablet at bedtime", "14"],
          ["Oxycodone", "5 mg", "1 tablet every 6 hours as needed", "12"],
        ),
      ],
      {
        h: {
          Gabapentin: "100 mg|1 capsule three times a day",
          Trazodone: "50 mg|1 tablet at bedtime",
          Oxycodone: "5 mg|1 tablet every 6 hours as needed",
        },
        g: {},
      },
    ),
    V(
      "b16",
      "Neurology Clinic - After Visit",
      [
        h("Changes made today"),
        p("Increase levetiracetam to 750 mg twice a day", "Stop bupropion"),
        h("Medication list as of today"),
        p("Levetiracetam 750 mg twice a day", "Aspirin 81 mg daily", "Atorvastatin 40 mg nightly"),
      ],
      {
        h: { Levetiracetam: "750 mg|twice a day", Aspirin: "81 mg|daily", Atorvastatin: "40 mg|nightly" },
        g: {},
      },
    ),
    D(
      "b17",
      "Hospice Medication List",
      [
        h("Comfort medicines"),
        t(
          ["Medicine", "Dose", "How often", "For"],
          ["Morphine", "5 mg", "every 4 hours as needed", "pain or trouble breathing"],
          ["Lorazepam", "0.5 mg", "every 6 hours as needed", "anxiety"],
          ["Haloperidol", "1 mg", "every 6 hours as needed", "nausea or restlessness"],
          ["Senna", "8.6 mg", "twice a day", "constipation"],
        ),
      ],
      {
        h: {
          Morphine: "5 mg|every 4 hours as needed",
          Lorazepam: "0.5 mg|every 6 hours as needed",
          Haloperidol: "1 mg|every 6 hours as needed",
          Senna: "8.6 mg|twice a day",
        },
        g: {},
      },
    ),
    D(
      "b18",
      "Discharge Instructions",
      [
        h("Antibiotic"),
        p(
          "You are going home on levofloxacin 750 mg by mouth once a day.",
          "Your last dose is on 12/24/2026.",
        ),
        h("Other medicines"),
        p("Continue your other home medicines."),
      ],
      { h: { Levofloxacin: "750 mg|by mouth once a day" }, g: {} },
    ),
    D(
      "b19",
      "Same Day Surgery Discharge",
      [
        h("Medicines given today"),
        p(
          "Acetaminophen 1000 mg by mouth at 6:45 AM",
          "Cefazolin 2 g IV at 7:30 AM",
          "Ketorolac 15 mg IV at 9:10 AM",
        ),
        h("At home"),
        p(
          "Your next acetaminophen can be taken after 12:45 PM.",
          "Do not take ibuprofen until after 3:10 PM.",
        ),
        h("Prescriptions"),
        p("Oxycodone 5 mg: 1 tablet by mouth every 4 to 6 hours as needed for pain"),
      ],
      { h: { Oxycodone: "5 mg|1 tablet by mouth every 4 to 6 hours as needed for pain" }, g: {} },
    ),
    V(
      "b20",
      "Pre-Operative Instructions",
      [
        h("Your surgery"),
        p("Date: 12/29/2026   Arrive: 6:00 AM"),
        h("Medicines before surgery"),
        p(
          "Stop aspirin 7 days before surgery.",
          "Do not take metformin the morning of surgery.",
          "Take your metoprolol with a sip of water the morning of surgery.",
        ),
        h("Food and drink"),
        p("Nothing to eat after midnight."),
      ],
      none,
    ),
    // Spanish
    E(
      "b21",
      "Instrucciones al Alta",
      [
        h("Tome estos medicamentos"),
        t(
          ["Medicamento", "Cantidad", "Cómo tomarlo"],
          ["Lisinopril", "20 mg", "1 tableta por la boca una vez al día"],
          ["Furosemida", "20 mg", "1 tableta por la boca cada mañana"],
          ["Prednisona", "10 mg", "1 tableta por la boca al día por 5 días"],
        ),
        h("No tome estos medicamentos"),
        p("Ibuprofeno", "Naproxeno"),
      ],
      {
        h: {
          Lisinopril: "20 mg|1 tableta por la boca una vez al día",
          Furosemide: "20 mg|1 tableta por la boca cada mañana",
          Prednisone: "10 mg|1 tableta por la boca al día por 5 días",
        },
        g: {},
      },
    ),
    E(
      "b22",
      "Resumen de la Visita",
      [
        h("Medicamentos que recibió hoy"),
        p("Ondansetrón 4 mg IV a las 3:15 PM", "Ketorolaco 30 mg IV a las 3:20 PM"),
        h("Recetas nuevas"),
        p("Ciprofloxacino 500 mg: tome 1 tableta por la boca cada 12 horas por 7 días"),
      ],
      { h: { Ciprofloxacin: "500 mg|tome 1 tableta por la boca cada 12 horas por 7 días" }, g: {} },
    ),
    E(
      "b23",
      "Instrucciones de Alta",
      [
        h("Sus medicinas"),
        p(
          "Metformina 500 mg - 1 tableta dos veces al día con las comidas",
          "Glipizida 5 mg - 1 tableta antes del desayuno",
          "Aspirina 81 mg - 1 tableta al día",
          "Simvastatina 20 mg - 1 tableta al acostarse",
        ),
      ],
      {
        h: {
          Metformin: "500 mg|1 tableta dos veces al día con las comidas",
          Glipizide: "5 mg|1 tableta antes del desayuno",
          Aspirin: "81 mg|1 tableta al día",
          Simvastatin: "20 mg|1 tableta al acostarse",
        },
        g: {},
      },
    ),
    E(
      "b24",
      "Informe de Alta de Enfermería",
      [
        h("Medicación administrada"),
        t(
          ["Fármaco", "Dosis", "Vía", "Fecha y hora"],
          ["Vancomicina", "1 g", "IV", "12/16/2026 09:00"],
          ["Famotidina", "20 mg", "IV", "12/16/2026 06:00"],
        ),
        h("Tratamiento al alta"),
        t(
          ["Fármaco", "Dosis", "Pauta"],
          ["Famotidina", "20 mg", "cada 24 horas"],
          ["Amoxicilina", "500 mg", "cada 8 horas durante 7 días"],
        ),
      ],
      {
        h: { Famotidine: "20 mg|cada 24 horas", Amoxicillin: "500 mg|cada 8 horas durante 7 días" },
        g: { Vancomycin: "1 g|2026-12-16T09:00", Famotidine: "20 mg|2026-12-16T06:00" },
      },
    ),
    E(
      "b25",
      "Instrucciones de Alta",
      [
        h("Medicamentos con cambios"),
        p("Carvedilol: antes 6.25 mg, ahora 12.5 mg dos veces al día"),
        h("Medicamentos sin cambios"),
        p("Losartan 100 mg una vez al día", "Espironolactona 25 mg una vez al día"),
        h("Medicamentos suspendidos"),
        p("Diltiazem 120 mg"),
      ],
      {
        h: {
          Carvedilol: "12.5 mg|dos veces al día",
          Losartan: "100 mg|una vez al día",
          Spironolactone: "25 mg|una vez al día",
        },
        g: {},
      },
    ),
    // more english layouts
    D(
      "b26",
      "Discharge Instructions",
      [
        h("Medications to START"),
        p("doxycycline 100 mg - Take 1 tablet by mouth twice daily until gone"),
        h("Medications to CHANGE"),
        p("furosemide 40 mg - Take 1 tablet by mouth twice daily", "What changed: how often to take this"),
        h("Medications to KEEP TAKING"),
        p("tamsulosin 0.4 mg - Take 1 capsule by mouth at bedtime"),
        h("Medications to STOP"),
        p("lisinopril 10 mg"),
      ],
      {
        h: {
          Doxycycline: "100 mg|Take 1 tablet by mouth twice daily until gone",
          Furosemide: "40 mg|Take 1 tablet by mouth twice daily",
          Tamsulosin: "0.4 mg|Take 1 capsule by mouth at bedtime",
        },
        g: {},
      },
    ),
    D(
      "b27",
      "Discharge Instructions",
      [
        h("Medicine list"),
        t(
          ["Medicine", "Dose", "Directions", "Last dose given"],
          ["Levothyroxine", "100 mcg", "1 tablet every morning", "12/19/2026 6:00 AM"],
          ["Sertraline", "25 mg", "1 tablet every morning", "12/19/2026 9:00 AM"],
          ["Melatonin", "5 mg", "1 tablet at bedtime", "12/18/2026 9:00 PM"],
        ),
      ],
      {
        h: {
          Levothyroxine: "100 mcg|1 tablet every morning",
          Sertraline: "25 mg|1 tablet every morning",
          Melatonin: "5 mg|1 tablet at bedtime",
        },
        g: { Levothyroxine: "*", Sertraline: "*", Melatonin: "*" },
      },
    ),
    D(
      "b28",
      "Clinical Summary",
      [
        h("Immunizations given"),
        p("Influenza vaccine, 12/18/2026"),
        h("Medications ordered this encounter"),
        t(
          ["Medication", "Sig"],
          ["predniSONE 10 mg tablet", "Take 1 tablet by mouth daily"],
          ["azithromycin 250 mg tablet", "Take 2 tablets today, then 1 tablet daily for 4 days"],
        ),
      ],
      {
        h: {
          Prednisone: "10 mg|Take 1 tablet by mouth daily",
          Azithromycin: "250 mg|Take 2 tablets today, then 1 tablet daily for 4 days",
        },
        g: {},
      },
    ),
    D(
      "b29",
      "Assisted Living Medication Record",
      [
        p("Month: December 2026"),
        t(
          ["Medication and directions", "Times"],
          ["Donepezil 5 mg, 1 tablet at bedtime", "8 PM"],
          ["Lisinopril 10 mg, 1 tablet daily", "8 AM"],
          ["Metformin 500 mg, 1 tablet twice daily", "8 AM, 5 PM"],
        ),
      ],
      {
        h: {
          Donepezil: "5 mg|1 tablet at bedtime",
          Lisinopril: "10 mg|1 tablet daily",
          Metformin: "500 mg|1 tablet twice daily",
        },
        g: {},
      },
    ),
    D(
      "b30",
      "Discharge Instructions",
      [
        h("MEDICATIONS"),
        p(
          "NEW: Rivaroxaban 15 mg twice a day with food for 21 days, then 20 mg once a day",
          "CONTINUE: Losartan 25 mg once a day",
          "CONTINUE: Allopurinol 300 mg once a day",
          "STOP: Aspirin 325 mg",
        ),
      ],
      {
        h: {
          Rivaroxaban: "15 mg|twice a day with food for 21 days, then 20 mg once a day",
          Losartan: "25 mg|once a day",
          Allopurinol: "300 mg|once a day",
        },
        g: {},
      },
    ),
    D(
      "b31",
      "Continuity of Care",
      [
        h("Active Medications"),
        p(
          "aspirin 81 MG Oral Tablet; 1 tablet daily; Status: Active",
          "simvastatin 10 MG Oral Tablet; 1 tablet at bedtime; Status: Active",
          "naproxen 250 MG Oral Tablet; 1 tablet twice daily; Status: Discontinued",
        ),
      ],
      { h: { Aspirin: "*", Simvastatin: "*" }, g: {} },
    ),
    D(
      "b32",
      "Discharge Instructions",
      [
        h("How to take your medicines"),
        p(
          "Hydralazine 25 mg",
          "1 tablet by mouth three times a day",
          "Isosorbide mononitrate 30 mg",
          "1 tablet by mouth every morning",
          "Torsemide 10 mg",
          "1 tablet by mouth every morning",
        ),
      ],
      {
        h: {
          Hydralazine: "25 mg|1 tablet by mouth three times a day",
          "Isosorbide mononitrate": "30 mg|1 tablet by mouth every morning",
          Torsemide: "10 mg|1 tablet by mouth every morning",
        },
        g: {},
      },
    ),
    D(
      "b33",
      "Discharge Instructions",
      [
        h("What happened in the hospital"),
        p("You were given vancomycin and cefepime through your IV."),
        h("Medicines"),
        t(
          ["Medicine", "How to take it", "Status"],
          ["Linezolid 600 mg", "1 tablet twice a day", "New"],
          ["Atorvastatin 10 mg", "1 tablet at bedtime", "Same"],
          ["Sertraline 50 mg", "", "Stop while on linezolid"],
        ),
      ],
      { h: { Linezolid: "600 mg|1 tablet twice a day", Atorvastatin: "10 mg|1 tablet at bedtime" }, g: {} },
    ),
    D(
      "b34",
      "Outpatient Dialysis Treatment Summary",
      [
        p("Treatment date: 12/18/2026"),
        h("Medications given during treatment"),
        t(
          ["Medication", "Dose", "Route", "Time"],
          ["Heparin", "2,000 units", "IV", "06:40"],
          ["Vancomycin", "500 mg", "IV", "09:50"],
        ),
        h("Weights"),
        p("Pre 72.4 kg   Post 70.1 kg"),
      ],
      { h: {}, g: { Heparin: "2,000 units|2026-12-18T06:40", Vancomycin: "500 mg|2026-12-18T09:50" } },
    ),
    D(
      "b35",
      "Discharge Instructions",
      [
        h("Stop taking"),
        p("Glipizide"),
        h("Start taking"),
        p("Semaglutide 0.25 mg injection once a week", "Empagliflozin 10 mg tablet once a day"),
        h("Keep taking"),
        p("Metformin 1000 mg tablet twice a day", "Lisinopril 40 mg tablet once a day"),
      ],
      {
        h: {
          Semaglutide: "0.25 mg|once a week",
          Empagliflozin: "10 mg|once a day",
          Metformin: "1000 mg|twice a day",
          Lisinopril: "40 mg|once a day",
        },
        g: {},
      },
    ),
    D(
      "b36",
      "Nurse Discharge Checklist",
      [
        h("Medications given this shift"),
        p("0800 Lisinopril 10 mg PO", "0800 Aspirin 81 mg PO", "0930 Oxycodone 5 mg PO"),
        h("Teaching done"),
        p("Wound care reviewed with daughter."),
      ],
      { h: {}, g: {} },
    ),
  ];
};
