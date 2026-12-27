import type { SweepPaper } from "./sweep";

import { h, more, p, t } from "../papers.fixture";
import { base } from "./sheetsOf";

// Ordinary papers: what to start, change, go on with and stop.
export const papers = (): SweepPaper[] => {
  const { D, D2, V, E } = base();
  return [
    // ---- START / CHANGE / CONTINUE / STOP
    D(
      "a1",
      "After Visit Summary",
      [
        h("Your medications have changed"),
        h("START taking these medications"),
        p(
          "amoxicillin-clavulanate 875-125 mg per tablet",
          "Commonly known as: Augmentin",
          "Take 1 tablet by mouth 2 times daily for 7 days.",
        ),
        h("CONTINUE taking these medications"),
        p(
          "losartan 50 mg tablet",
          "Commonly known as: Cozaar",
          "Take 1 tablet by mouth daily.",
          "atorvastatin 40 mg tablet",
          "Commonly known as: Lipitor",
          "Take 1 tablet by mouth nightly.",
        ),
        h("STOP taking these medications"),
        p("ibuprofen 600 mg tablet", "Commonly known as: Advil"),
      ],
      {
        h: {
          "Amoxicillin and clavulanate": "875-125 mg|Take 1 tablet by mouth 2 times daily for 7 days.",
          Losartan: "50 mg|Take 1 tablet by mouth daily.",
          Atorvastatin: "40 mg|Take 1 tablet by mouth nightly.",
        },
        g: {},
      },
    ),
    D(
      "a2",
      "Discharge Instructions",
      [
        h("New medicines"),
        t(
          ["Medicine", "Dose", "How to take it", "Why"],
          ["furosemide", "40 mg", "1 tablet by mouth every morning", "fluid"],
          ["potassium chloride", "20 mEq", "1 tablet by mouth daily", "low potassium"],
        ),
        h("Medicines to keep taking"),
        t(
          ["Medicine", "Dose", "How to take it", "Why"],
          ["carvedilol", "12.5 mg", "1 tablet by mouth twice a day", "heart"],
          ["metformin", "500 mg", "1 tablet by mouth twice a day with meals", "diabetes"],
        ),
        h("Medicines to stop"),
        t(["Medicine", "Dose", "Why"], ["hydrochlorothiazide", "25 mg", "replaced by furosemide"]),
      ],
      {
        h: {
          Furosemide: "40 mg|1 tablet by mouth every morning",
          "Potassium chloride": "20 mEq|1 tablet by mouth daily",
          Carvedilol: "12.5 mg|1 tablet by mouth twice a day",
          Metformin: "500 mg|1 tablet by mouth twice a day with meals",
        },
        g: {},
      },
    ),
    D(
      "a3",
      "Discharge Summary",
      [
        h("Hospital Course"),
        p(
          "The patient was treated with ceftriaxone and azithromycin and improved.",
          "She was weaned to room air on hospital day 3.",
        ),
        h("Discharge Medications"),
        p(
          "1. Levothyroxine 75 mcg PO daily",
          "2. Lisinopril 10 mg PO daily",
          "3. Prednisone 40 mg PO daily for 3 more days",
          "4. Albuterol inhaler 2 puffs every 4 hours as needed for wheezing",
        ),
        h("Discontinued Medications"),
        p("1. Amlodipine 5 mg PO daily"),
      ],
      {
        h: {
          Levothyroxine: "75 mcg|PO daily",
          Lisinopril: "10 mg|PO daily",
          Prednisone: "40 mg|PO daily for 3 more days",
          Albuterol: "|2 puffs every 4 hours as needed for wheezing",
        },
        g: {},
      },
    ),
    D(
      "a4",
      "Going Home Instructions",
      [
        h("Medicine schedule"),
        t(
          ["Medicine", "Morning", "Noon", "Evening", "Bedtime"],
          ["metoprolol tartrate 25 mg", "1 tablet", "", "1 tablet", ""],
          ["atorvastatin 20 mg", "", "", "", "1 tablet"],
          ["aspirin 81 mg", "1 tablet", "", "", ""],
        ),
      ],
      { h: { "Metoprolol tartrate": "*", Atorvastatin: "*", Aspirin: "*" }, g: {} },
    ),
    D2(
      "a5",
      "Discharge Instructions",
      [
        h("Medications to take at home"),
        t(
          ["Medication", "Dose", "Route", "Frequency", "Next dose due"],
          ["apixaban", "5 mg", "by mouth", "twice a day", "Tonight 9 PM"],
          ["digoxin", "125 mcg", "by mouth", "once a day", "Tomorrow morning"],
        ),
      ],
      [
        more(
          ["Medication", "Dose", "Route", "Frequency", "Next dose due"],
          ["diltiazem", "120 mg", "by mouth", "once a day", "Tomorrow morning"],
        ),
        h("Stop taking"),
        p("warfarin", "naproxen"),
      ],
      {
        h: {
          Apixaban: "5 mg|by mouth twice a day",
          Digoxin: "125 mcg|by mouth once a day",
          Diltiazem: "120 mg|by mouth once a day",
        },
        g: {},
      },
    ),
    D(
      "a6",
      "Patient Discharge Packet",
      [
        h("Medication Changes"),
        p(
          "Changed: lisinopril. You were taking 10 mg daily. Now take 20 mg by mouth daily.",
          "New: amlodipine 5 mg, take 1 tablet by mouth daily.",
          "Stopped: hydrochlorothiazide 25 mg.",
        ),
      ],
      {
        h: { Lisinopril: "20 mg|by mouth daily", Amlodipine: ["5 mg|take 1 tablet by mouth daily", "*"] },
        g: {},
      },
    ),
    D(
      "a7",
      "Discharge Medication Reconciliation",
      [
        t(
          ["Medication", "Dose/Route/Frequency", "Action"],
          ["Sertraline", "50 mg PO daily", "Continue"],
          ["Trazodone", "50 mg PO at bedtime", "Continue"],
          ["Quetiapine", "25 mg PO at bedtime", "Discontinue"],
          ["Donepezil", "10 mg PO daily", "New"],
        ),
      ],
      {
        h: { Sertraline: "50 mg|PO daily", Trazodone: "50 mg|PO at bedtime", Donepezil: "10 mg|PO daily" },
        g: {},
      },
    ),
    D(
      "a8",
      "Discharge Instructions",
      [
        h("Medications given during your stay"),
        t(
          ["Medication", "Dose", "Route", "Date", "Time"],
          ["ceftriaxone", "1 g", "IV", "12/15/2026", "8:00 AM"],
          ["ceftriaxone", "1 g", "IV", "12/16/2026", "8:05 AM"],
          ["acetaminophen", "650 mg", "PO", "12/16/2026", "2:30 PM"],
        ),
        h("Medications for home"),
        p(
          "cefdinir - see prescription",
          "acetaminophen 325 mg: 2 tablets by mouth every 6 hours as needed for pain",
        ),
      ],
      {
        h: { Acetaminophen: "325 mg|2 tablets by mouth every 6 hours as needed for pain" },
        g: { Ceftriaxone: "1 g|2026-12-15T08:00 2026-12-16T08:05", Acetaminophen: "650 mg|2026-12-16T14:30" },
      },
    ),
    D(
      "a9",
      "Interagency Transfer Form",
      [
        h("Current Orders - Medications"),
        t(
          ["Medication", "Dose", "Route", "Frequency", "Last Given"],
          ["Enoxaparin", "40 mg", "SUBQ", "daily", "12/19/2026 0900"],
          ["Oxycodone", "5 mg", "PO", "every 4 hours PRN pain", "12/19/2026 0630"],
          ["Senna", "8.6 mg", "PO", "twice daily", "12/19/2026 0900"],
          ["Gabapentin", "300 mg", "PO", "three times daily", "12/19/2026 0900"],
        ),
      ],
      {
        h: {
          Enoxaparin: "40 mg|SUBQ daily",
          Oxycodone: "5 mg|PO every 4 hours PRN pain",
          Senna: "8.6 mg|PO twice daily",
          Gabapentin: "300 mg|PO three times daily",
        },
        g: {
          Enoxaparin: "40 mg|2026-12-19T09:00",
          Oxycodone: "5 mg|2026-12-19T06:30",
          Senna: "8.6 mg|2026-12-19T09:00",
          Gabapentin: "300 mg|2026-12-19T09:00",
        },
      },
    ),
    V(
      "a10",
      "Urgent Care Visit Summary",
      [
        h("Diagnosis"),
        p("Sinus infection"),
        h("Medications Administered This Visit"),
        p("Ketorolac 30 mg IM at 2:15 PM", "Ondansetron 4 mg ODT at 2:20 PM"),
        h("Prescriptions"),
        p(
          "Doxycycline 100 mg capsule. Take 1 capsule by mouth twice a day for 10 days. Disp: 20. Refills: 0",
        ),
      ],
      {
        h: { Doxycycline: "100 mg|*".replace("*", "Take 1 capsule by mouth twice a day for 10 days") },
        g: { Ketorolac: "30 mg|2026-12-18T14:15", Ondansetron: "4 mg|2026-12-18T14:20" },
      },
    ),
    // ---- clinic lists
    V(
      "a11",
      "Clinical Visit Summary",
      [
        h("Vital signs"),
        p("BP 132/78   Pulse 72   Weight 164 lb"),
        h("Current Outpatient Medications"),
        p(
          "losartan (COZAAR) 100 mg tablet, Take 1 tablet by mouth daily, Disp: 90 tablet, Rfl: 3",
          "rosuvastatin (CRESTOR) 10 mg tablet, Take 1 tablet by mouth nightly, Disp: 90 tablet, Rfl: 3",
          "levothyroxine (SYNTHROID) 88 mcg tablet, Take 1 tablet by mouth every morning, Disp: 90 tablet, Rfl: 1",
        ),
        h("Orders placed today"),
        p("Lipid panel", "Hemoglobin A1c"),
      ],
      {
        h: {
          Losartan: "100 mg|Take 1 tablet by mouth daily",
          Rosuvastatin: "10 mg|Take 1 tablet by mouth nightly",
          Levothyroxine: "88 mcg|Take 1 tablet by mouth every morning",
        },
        g: {},
      },
    ),
    V(
      "a12",
      "Medication List",
      [
        t(
          ["Medication", "Strength", "Directions", "Prescriber"],
          ["Metformin", "1000 mg", "Take 1 tablet twice daily with food", "Dr. Pretend"],
          ["Glipizide", "5 mg", "Take 1 tablet every morning before breakfast", "Dr. Pretend"],
          ["Lisinopril", "20 mg", "Take 1 tablet daily", "Dr. Invented"],
          ["Aspirin", "81 mg", "Take 1 tablet daily", "Over the counter"],
        ),
      ],
      {
        h: {
          Metformin: "1000 mg|Take 1 tablet twice daily with food",
          Glipizide: "5 mg|Take 1 tablet every morning before breakfast",
          Lisinopril: "20 mg|Take 1 tablet daily",
          Aspirin: "81 mg|Take 1 tablet daily",
        },
        g: {},
      },
    ),
    V(
      "a13",
      "Cardiology Clinic Visit",
      [
        h("What we talked about"),
        p("Your blood pressure is still high.", "We are increasing your carvedilol."),
        h("Medication changes today"),
        p("INCREASE carvedilol from 6.25 mg to 12.5 mg twice daily", "STOP diltiazem"),
        h("Your other medicines stay the same"),
        p("Furosemide 20 mg by mouth daily", "Apixaban 5 mg by mouth twice daily"),
      ],
      {
        h: {
          Carvedilol: "12.5 mg|twice daily",
          Furosemide: "20 mg|by mouth daily",
          Apixaban: "5 mg|by mouth twice daily",
        },
        g: {},
      },
    ),
    V(
      "a14",
      "Emergency Department Discharge",
      [
        h("You were seen for"),
        p("Kidney stone"),
        h("Medicines you were given"),
        t(
          ["Medicine", "Amount", "How", "When"],
          ["Morphine", "4 mg", "IV", "12/18/2026 3:10 AM"],
          ["Ondansetron", "4 mg", "IV", "12/18/2026 3:12 AM"],
          ["Ketorolac", "15 mg", "IV", "12/18/2026 4:40 AM"],
        ),
        h("New prescriptions"),
        t(
          ["Medicine", "Directions", "Quantity"],
          ["Tamsulosin 0.4 mg", "Take 1 capsule by mouth daily", "14"],
          ["Oxycodone 5 mg", "Take 1 tablet by mouth every 6 hours as needed for severe pain", "10"],
        ),
      ],
      {
        h: {
          Tamsulosin: "0.4 mg|Take 1 capsule by mouth daily",
          Oxycodone: "5 mg|Take 1 tablet by mouth every 6 hours as needed for severe pain",
        },
        g: {
          Morphine: "4 mg|2026-12-18T03:10",
          Ondansetron: "4 mg|2026-12-18T03:12",
          Ketorolac: "15 mg|2026-12-18T04:40",
        },
      },
    ),
    V(
      "a15",
      "Your Visit Today",
      [
        h("Medicines"),
        p(
          "Keep taking:",
          "- Sertraline 100 mg, 1 tablet by mouth every morning",
          "- Melatonin 3 mg, 1 tablet at bedtime",
          "Stop taking:",
          "- Lorazepam 0.5 mg",
        ),
      ],
      {
        h: { Sertraline: "100 mg|1 tablet by mouth every morning", Melatonin: "3 mg|1 tablet at bedtime" },
        g: {},
      },
    ),
    // ---- Spanish
    E(
      "a16",
      "Instrucciones de Alta",
      [
        h("Medicamentos nuevos"),
        p("amoxicilina 500 mg: tome 1 capsula por la boca cada 8 horas por 7 dias"),
        h("Siga tomando estos medicamentos"),
        p(
          "losartan 50 mg: tome 1 tableta por la boca una vez al dia",
          "metformina 850 mg: tome 1 tableta por la boca dos veces al dia con comida",
        ),
        h("Deje de tomar estos medicamentos"),
        p("ibuprofeno 400 mg"),
      ],
      {
        h: {
          Amoxicillin: "500 mg|tome 1 capsula por la boca cada 8 horas por 7 dias",
          Losartan: "50 mg|tome 1 tableta por la boca una vez al dia",
          Metformin: "850 mg|tome 1 tableta por la boca dos veces al dia con comida",
        },
        g: {},
      },
    ),
    E(
      "a17",
      "Resumen de Alta",
      [
        h("Medicamentos para la casa"),
        t(
          ["Medicamento", "Dosis", "Frecuencia"],
          ["Furosemida", "40 mg", "cada mañana"],
          ["Carvedilol", "6.25 mg", "dos veces al día"],
          ["Atorvastatina", "40 mg", "al acostarse"],
        ),
      ],
      {
        h: {
          Furosemide: "40 mg|cada mañana",
          Carvedilol: "6.25 mg|dos veces al día",
          Atorvastatin: "40 mg|al acostarse",
        },
        g: {},
      },
    ),
    E(
      "a18",
      "Hoja de Alta",
      [
        h("Medicamentos administrados en el hospital"),
        t(
          ["Medicamento", "Dosis", "Vía", "Fecha", "Hora"],
          ["Ceftriaxona", "1 g", "IV", "12/15/2026", "08:00"],
          ["Paracetamol", "1 g", "IV", "12/15/2026", "14:00"],
        ),
        h("Medicamentos en casa"),
        p(
          "Omeprazol 20 mg, 1 cápsula cada mañana antes del desayuno",
          "Enalapril 10 mg, 1 tableta cada 12 horas",
        ),
      ],
      {
        h: {
          Omeprazole: "20 mg|1 cápsula cada mañana antes del desayuno",
          Enalapril: "10 mg|1 tableta cada 12 horas",
        },
        g: { Ceftriaxone: "1 g|2026-12-15T08:00", Acetaminophen: "1 g|2026-12-15T14:00" },
      },
    ),
    E(
      "a19",
      "Instrucciones para el Paciente",
      [
        h("Lista de medicamentos"),
        t(
          ["Medicamento", "Mañana", "Mediodía", "Noche"],
          ["Metoprolol 25 mg", "1 tableta", "", "1 tableta"],
          ["Apixaban 5 mg", "1 tableta", "", "1 tableta"],
          ["Gabapentina 300 mg", "1 cápsula", "1 cápsula", "1 cápsula"],
        ),
      ],
      { h: { "Metoprolol tartrate": [], Apixaban: "*", Gabapentin: "*" }, g: {} },
    ),
    E(
      "a20",
      "Informe de Alta",
      [
        h("Cambios en sus medicamentos"),
        p(
          "NUEVO: prednisona 20 mg, 2 tabletas al dia por 5 dias",
          "CONTINUAR: levotiroxina 50 mcg, 1 tableta en ayunas cada mañana",
          "SUSPENDER: naproxeno 500 mg",
        ),
      ],
      {
        h: {
          Prednisone: "20 mg|2 tabletas al dia por 5 dias",
          Levothyroxine: "50 mcg|1 tableta en ayunas cada mañana",
        },
        g: {},
      },
    ),
    // ---- nursing home / SNF
    D(
      "a21",
      "Skilled Nursing Facility Discharge Plan",
      [
        h("Medication Orders at Discharge"),
        t(
          ["Drug", "Strength", "Directions", "Indication"],
          ["Memantine", "10 mg", "1 tab PO BID", "dementia"],
          ["Mirtazapine", "15 mg", "1 tab PO QHS", "appetite"],
          ["Docusate", "100 mg", "1 cap PO BID", "constipation"],
          ["Acetaminophen", "325 mg", "2 tabs PO Q6H PRN", "pain"],
        ),
        h("Therapy"),
        p("Physical therapy 3 times a week"),
      ],
      {
        h: {
          Memantine: "10 mg|1 tab PO BID",
          Mirtazapine: "15 mg|1 tab PO QHS",
          Docusate: "100 mg|1 cap PO BID",
          Acetaminophen: "325 mg|2 tabs PO Q6H PRN",
        },
        g: {},
      },
    ),
    D(
      "a22",
      "Medication Administration Record",
      [
        p("Report period: 12/18/2026"),
        t(
          ["Medication", "Dose", "Route", "Scheduled", "Given", "By"],
          ["Vancomycin", "1 g", "IV", "0900", "0908", "RN JF"],
          ["Famotidine", "40 mg", "IV", "0600", "0610", "RN JF"],
          ["Enoxaparin", "40 mg", "SUBQ", "2100", "2055", "RN MK"],
        ),
      ],
      {
        h: {},
        g: {
          Vancomycin: "1 g|2026-12-18T09:08",
          Famotidine: "40 mg|2026-12-18T06:10",
          Enoxaparin: "40 mg|2026-12-18T20:55",
        },
      },
    ),
    D(
      "a23",
      "Home Health Medication Profile",
      [
        t(
          ["Medication", "Dose", "Route", "Frequency", "Status"],
          ["Tiotropium", "18 mcg", "inhaled", "daily", "Unchanged"],
          ["Prednisone", "10 mg", "by mouth", "daily", "New"],
          ["Montelukast", "10 mg", "by mouth", "at bedtime", "Unchanged"],
          ["Azithromycin", "250 mg", "by mouth", "daily", "Discontinued"],
        ),
      ],
      {
        h: {
          Tiotropium: "18 mcg|inhaled daily",
          Prednisone: "10 mg|by mouth daily",
          Montelukast: "10 mg|by mouth at bedtime",
        },
        g: {},
      },
    ),
    D(
      "a24",
      "Discharge Instructions",
      [
        h("Medications"),
        p(
          "Take these medicines:",
          "Clopidogrel 75 mg by mouth once a day",
          "Aspirin 81 mg by mouth once a day",
          "Atorvastatin 80 mg by mouth at bedtime",
          "Metoprolol succinate 50 mg by mouth once a day",
          "Nitroglycerin 0.4 mg under the tongue as needed for chest pain",
          "Do NOT take ibuprofen or naproxen.",
        ),
      ],
      {
        h: {
          Clopidogrel: "75 mg|by mouth once a day",
          Aspirin: "81 mg|by mouth once a day",
          Atorvastatin: "80 mg|by mouth at bedtime",
          "Metoprolol succinate": "50 mg|by mouth once a day",
          Nitroglycerin: "0.4 mg|under the tongue as needed for chest pain",
        },
        g: {},
      },
    ),
    D(
      "a25",
      "Discharge Medication List",
      [
        t(
          ["Medication Name", "Instructions", "Last Taken", "Next Dose"],
          [
            "furosemide 40 mg tablet",
            "Take 1 tablet by mouth 2 times daily",
            "12/19 8:00 AM",
            "12/19 4:00 PM",
          ],
          ["spironolactone 25 mg tablet", "Take 1 tablet by mouth daily", "12/19 8:00 AM", "12/20 8:00 AM"],
          [
            "sacubitril-valsartan 24-26 mg tablet",
            "Take 1 tablet by mouth 2 times daily",
            "12/19 8:00 AM",
            "12/19 9:00 PM",
          ],
        ),
      ],
      {
        h: {
          Furosemide: "40 mg|Take 1 tablet by mouth 2 times daily",
          Spironolactone: "25 mg|Take 1 tablet by mouth daily",
          "Sacubitril and valsartan": "24-26 mg|Take 1 tablet by mouth 2 times daily",
        },
        g: { Furosemide: "*", Spironolactone: "*", "Sacubitril and valsartan": "*" },
      },
    ),
    D(
      "a26",
      "Hospital Discharge Instructions",
      [
        h("Pain control"),
        p("You may take acetaminophen 500 mg, 2 tablets every 8 hours as needed for pain."),
        h("Your home medicines"),
        p("Resume all of your home medicines unless told otherwise."),
        h("New prescription"),
        p(
          "Hydrocodone-acetaminophen 5-325 mg tablet: take 1 tablet by mouth every 6 hours as needed for pain",
        ),
      ],
      {
        h: {
          Acetaminophen: "*",
          "Hydrocodone and acetaminophen": "5-325 mg|take 1 tablet by mouth every 6 hours as needed for pain",
        },
        g: {},
      },
    ),
    D(
      "a27",
      "Discharge Orders",
      [
        h("Medications"),
        p(
          "[x] Continue  Amlodipine 10 mg PO daily",
          "[x] Continue  Allopurinol 100 mg PO daily",
          "[ ] Continue  Colchicine 0.6 mg PO daily",
          "[x] Stop  Hydrochlorothiazide 25 mg PO daily",
        ),
      ],
      { h: { Amlodipine: "10 mg|PO daily", Allopurinol: "100 mg|PO daily" }, g: {} },
    ),
    V(
      "a28",
      "Pharmacy Patient Profile",
      [
        p("Fictional Corner Pharmacy", "Active prescriptions"),
        t(
          ["Rx #", "Drug", "Directions", "Qty", "Last filled"],
          ["7001234", "Lisinopril 10 mg tab", "TAKE 1 TABLET BY MOUTH EVERY DAY", "30", "12/01/2026"],
          ["7001235", "Simvastatin 20 mg tab", "TAKE 1 TABLET BY MOUTH AT BEDTIME", "30", "12/01/2026"],
          ["7001240", "Warfarin 5 mg tab", "TAKE AS DIRECTED", "30", "12/10/2026"],
        ),
      ],
      {
        h: {
          Lisinopril: "10 mg|TAKE 1 TABLET BY MOUTH EVERY DAY",
          Simvastatin: "20 mg|TAKE 1 TABLET BY MOUTH AT BEDTIME",
          Warfarin: "5 mg|TAKE AS DIRECTED",
        },
        g: {},
      },
    ),
    D(
      "a29",
      "Discharge Instructions",
      [
        h("Insulin and diabetes medicines"),
        p(
          "Insulin glargine (Lantus) 20 units under the skin at bedtime",
          "Insulin aspart (Novolog) 6 units under the skin before each meal",
          "Metformin 1000 mg by mouth twice a day - HOLD until 12/21/2026 because you had CT contrast",
        ),
      ],
      {
        h: {
          "Insulin glargine": ["|20 units under the skin at bedtime", "20 units|under the skin at bedtime"],
          "Insulin aspart": [
            "|6 units under the skin before each meal",
            "6 units|under the skin before each meal",
          ],
        },
        g: {},
      },
    ),
    D(
      "a30",
      "Discharge Instructions",
      [
        h("Take these medicines"),
        t(
          ["", "What", "How much", "How often", "Reason"],
          ["NEW", "Levetiracetam", "500 mg", "2 times a day", "seizures"],
          ["SAME", "Sertraline", "50 mg", "once a day", "mood"],
          ["CHANGED", "Lisinopril", "5 mg", "once a day", "blood pressure"],
        ),
        h("Do not take these"),
        p("Tramadol", "Bupropion"),
      ],
      {
        h: {
          Levetiracetam: "500 mg|2 times a day",
          Sertraline: "50 mg|once a day",
          Lisinopril: "5 mg|once a day",
        },
        g: {},
      },
    ),
    D(
      "a31",
      "Discharge Instructions",
      [
        h("Medication schedule for prednisone"),
        p(
          "Prednisone taper:",
          "40 mg daily for 3 days",
          "20 mg daily for 3 days",
          "10 mg daily for 3 days, then stop",
        ),
        h("Continue"),
        p("Montelukast 10 mg nightly", "Fluticasone-salmeterol 250-50 mcg 1 puff twice a day"),
      ],
      {
        h: { Montelukast: "10 mg|nightly", "Fluticasone-salmeterol": "250-50 mcg|1 puff twice a day" },
        g: {},
      },
    ),
    D(
      "a32",
      "Transition of Care Summary",
      [
        h("Medications Prior to Admission"),
        t(["Medication", "Sig"], ["Glipizide 5 mg", "1 tab daily"], ["Losartan 25 mg", "1 tab daily"]),
        h("Medications at Discharge"),
        t(["Medication", "Sig"], ["Glipizide 5 mg", "1 tab daily"], ["Losartan 50 mg", "1 tab daily"]),
      ],
      { h: { Glipizide: "5 mg|1 tab daily", Losartan: "50 mg|1 tab daily" }, g: {} },
    ),
    V(
      "a33",
      "Infusion Center Visit Note",
      [
        h("Treatment given today"),
        t(
          ["Drug", "Dose", "Route", "Start", "Stop"],
          ["Dexamethasone", "8 mg", "IV", "10:05 AM", "10:20 AM"],
          ["Famotidine", "20 mg", "IV", "10:22 AM", "10:30 AM"],
          ["Diphenhydramine", "25 mg", "IV", "10:32 AM", "10:40 AM"],
        ),
        h("Take at home"),
        p("Ondansetron 8 mg by mouth every 8 hours as needed for nausea"),
      ],
      {
        h: { Ondansetron: "8 mg|by mouth every 8 hours as needed for nausea" },
        g: {
          Dexamethasone: "8 mg|2026-12-18T10:05",
          Famotidine: "20 mg|2026-12-18T10:22",
          Diphenhydramine: "25 mg|2026-12-18T10:32",
        },
      },
    ),
    D(
      "a34",
      "Discharge Instructions",
      [
        h("Last doses given today 12/19/2026"),
        p(
          "Metoprolol tartrate 25 mg by mouth - 8:15 AM",
          "Oxycodone 5 mg by mouth - 6:40 AM",
          "Cephalexin 500 mg by mouth - 8:15 AM",
        ),
        h("Your medicines at home"),
        p(
          "Metoprolol tartrate 25 mg by mouth twice a day",
          "Cephalexin 500 mg by mouth four times a day for 7 days",
          "Oxycodone 5 mg by mouth every 6 hours only if needed",
        ),
      ],
      {
        h: {
          "Metoprolol tartrate": "25 mg|by mouth twice a day",
          Cephalexin: "500 mg|by mouth four times a day for 7 days",
          Oxycodone: "5 mg|by mouth every 6 hours only if needed",
        },
        g: {
          "Metoprolol tartrate": "25 mg|2026-12-19T08:15",
          Oxycodone: "5 mg|2026-12-19T06:40",
          Cephalexin: "500 mg|2026-12-19T08:15",
        },
      },
    ),
    D(
      "a35",
      "Patient Visit Information",
      [
        h("Comments"),
        p("Drink plenty of water."),
        h("Medications that have not changed"),
        p(
          "Other Medications",
          "allopurinol (allopurinol 300 mg oral tablet) 1 Tabs Oral (given by mouth) every day. Refills: 0.",
          "simvastatin (simvastatin 20 mg oral tablet) 1 Tabs Oral (given by mouth) every day at bedtime. Refills: 0.",
        ),
        h("No Longer Take the Following Medications"),
        p("gabapentin (gabapentin 300 mg oral capsule)"),
      ],
      { h: { Allopurinol: "*", Simvastatin: "*" }, g: {} },
    ),
  ];
};
