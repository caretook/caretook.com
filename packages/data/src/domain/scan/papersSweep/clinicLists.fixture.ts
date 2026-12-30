import type { SweepPaper } from "./sweep";

import { h, p, t } from "../papers.fixture";
import { base } from "./sheetsOf";

// Ordinary papers: a clinic's, a pharmacy's, an order sheet, in Spanish too.
export const papers = (): SweepPaper[] => {
  const { D, D2, V, E } = base();
  return [
    D(
      "c1",
      "Discharge Instructions",
      [
        h("Medications"),
        t(
          ["Medicine", "Dose", "Instructions"],
          ["Losartan", "50 mg", "1 tablet daily"],
          ["Metformin", "500 mg", "1 tablet twice daily"],
          ["Atorvastatin", "40 mg", "1 tablet at bedtime"],
        ),
      ],
      {
        h: {
          Losartan: "50 mg|1 tablet daily",
          Metformin: "500 mg|1 tablet twice daily",
          Atorvastatin: "40 mg|1 tablet at bedtime",
        },
        g: {},
      },
    ),
    D(
      "c2",
      "Discharge Instructions",
      [
        h("Your medications"),
        p(
          "Carvedilol 25 mg, 1 tablet twice daily",
          "Digoxin 125 mcg, 1 tablet daily",
          "Bumetanide 1 mg, 1 tablet every morning",
        ),
        h("Medications given"),
        p(
          "Bumetanide 1 mg IV 12/16/2026 8:00 AM",
          "Bumetanide 1 mg IV 12/17/2026 8:00 AM",
          "Potassium chloride 40 mEq PO 12/17/2026 10:15 AM",
        ),
      ],
      {
        h: {
          Carvedilol: "25 mg|1 tablet twice daily",
          Digoxin: "125 mcg|1 tablet daily",
          Bumetanide: "1 mg|1 tablet every morning",
        },
        g: {
          Bumetanide: "1 mg|2026-12-16T08:00 2026-12-17T08:00",
          "Potassium chloride": "40 mEq|2026-12-17T10:15",
        },
      },
    ),
    D(
      "c3",
      "Discharge Instructions",
      [
        h("Take these medications"),
        p(
          "Prednisone 40 mg by mouth daily for 5 days",
          "Tiotropium 18 mcg inhaled daily",
          "Albuterol 2 puffs every 4 hours as needed",
        ),
        h("Do not take these medications"),
        p("Propranolol"),
      ],
      {
        h: {
          Prednisone: "40 mg|by mouth daily for 5 days",
          Tiotropium: "18 mcg|inhaled daily",
          Albuterol: "|2 puffs every 4 hours as needed",
        },
        g: {},
      },
    ),
    D2(
      "c4",
      "Discharge Summary",
      [
        h("Medications Administered"),
        t(
          ["Medication", "Dose", "Route", "Given at"],
          ["Ceftriaxone", "2 g", "IV", "12/14/2026 10:15 PM"],
          ["Ceftriaxone", "2 g", "IV", "12/15/2026 10:10 PM"],
          ["Methylprednisolone", "125 mg", "IV", "12/14/2026 11:00 PM"],
        ),
      ],
      [
        h("Discharge Medications"),
        t(
          ["Medication", "Dose", "Instructions"],
          ["Levofloxacin", "500 mg", "1 tablet daily for 5 days"],
          ["Prednisone", "20 mg", "2 tablets daily for 3 days"],
        ),
      ],
      {
        h: {
          Levofloxacin: "500 mg|1 tablet daily for 5 days",
          Prednisone: "20 mg|2 tablets daily for 3 days",
        },
        g: {
          Ceftriaxone: "2 g|2026-12-14T22:15 2026-12-15T22:10",
          Methylprednisolone: "125 mg|2026-12-14T23:00",
        },
      },
    ),
    V(
      "c5",
      "After Visit Summary",
      [
        h("Today's visit"),
        p("You saw Sam Pretend, NP for knee pain."),
        h("Your current medications"),
        p(
          "Lisinopril 20 mg tablet: Take 1 tablet by mouth daily",
          "Acetaminophen 500 mg tablet: Take 2 tablets by mouth every 8 hours as needed for pain",
          "Melatonin 3 mg tablet: Take 1 tablet by mouth at bedtime",
        ),
      ],
      {
        h: {
          Lisinopril: "20 mg|Take 1 tablet by mouth daily",
          Acetaminophen: "500 mg|Take 2 tablets by mouth every 8 hours as needed for pain",
          Melatonin: "3 mg|Take 1 tablet by mouth at bedtime",
        },
        g: {},
      },
    ),
    D(
      "c6",
      "Discharge Instructions",
      [
        h("Continue these medicines"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["Donepezil", "10 mg", "1 tablet at bedtime"],
          ["Memantine", "10 mg", "1 tablet twice daily"],
          ["Quetiapine", "25 mg", "half a tablet at bedtime"],
        ),
        h("Stop these medicines"),
        t(["Medicine", "Dose", "Reason"], ["Diphenhydramine", "25 mg", "confusion"]),
      ],
      {
        h: {
          Donepezil: "10 mg|1 tablet at bedtime",
          Memantine: "10 mg|1 tablet twice daily",
          Quetiapine: "25 mg|half a tablet at bedtime",
        },
        g: {},
      },
    ),
    D(
      "c7",
      "Discharge Instructions",
      [
        h("New medicines"),
        p("Apixaban 5 mg: 2 tablets twice daily for 7 days, then 1 tablet twice daily"),
        h("Changed medicines"),
        p("Furosemide 20 mg: 1 tablet daily (you were taking 40 mg)"),
        h("Unchanged medicines"),
        p("Levothyroxine 112 mcg: 1 tablet every morning"),
        h("Stopped medicines"),
        p("Aspirin 81 mg", "Clopidogrel 75 mg"),
      ],
      {
        h: {
          Apixaban: "5 mg|2 tablets twice daily for 7 days, then 1 tablet twice daily",
          Furosemide: "20 mg|1 tablet daily",
          Levothyroxine: "112 mcg|1 tablet every morning",
        },
        g: {},
      },
    ),
    D(
      "c8",
      "Home Going Instructions",
      [
        h("Medicines for pain"),
        p(
          "Oxycodone-acetaminophen 5-325 mg: 1 tablet every 6 hours as needed",
          "Do not take other acetaminophen (Tylenol) with this medicine.",
        ),
        h("Medicines to prevent constipation"),
        p("Senna 8.6 mg: 2 tablets at bedtime", "Polyethylene glycol 17 g: mix with water once a day"),
        h("Medicine to prevent blood clots"),
        p("Enoxaparin 40 mg: inject under the skin once a day for 28 days"),
      ],
      {
        h: {
          "Oxycodone and acetaminophen": "5-325 mg|1 tablet every 6 hours as needed",
          Senna: "8.6 mg|2 tablets at bedtime",
          "Polyethylene glycol": "17 g|mix with water once a day",
          Enoxaparin: "40 mg|inject under the skin once a day for 28 days",
        },
        g: {},
      },
    ),
    E(
      "c9",
      "Instrucciones de Alta",
      [
        h("Medicamentos"),
        t(
          ["Medicamento", "Dosis", "Instrucciones"],
          ["Losartan", "50 mg", "1 tableta al día"],
          ["Metformina", "500 mg", "1 tableta dos veces al día"],
        ),
        h("Medicamentos administrados"),
        p("Ceftriaxona 1 g IV 12/16/2026 08:00", "Ceftriaxona 1 g IV 12/17/2026 08:00"),
      ],
      {
        h: { Losartan: "50 mg|1 tableta al día", Metformin: "500 mg|1 tableta dos veces al día" },
        g: { Ceftriaxone: "1 g|2026-12-16T08:00 2026-12-17T08:00" },
      },
    ),
    E(
      "c10",
      "Hoja de Alta",
      [
        h("Medicamentos que debe tomar"),
        p(
          "Clopidogrel 75 mg: 1 tableta al día",
          "Atorvastatina 80 mg: 1 tableta por la noche",
          "Metoprolol tartrato 25 mg: 1 tableta cada 12 horas",
        ),
        h("Medicamentos que debe suspender"),
        p("Omeprazol 20 mg"),
      ],
      {
        h: {
          Clopidogrel: "75 mg|1 tableta al día",
          Atorvastatin: "80 mg|1 tableta por la noche",
          "Metoprolol tartrate": "25 mg|1 tableta cada 12 horas",
        },
        g: {},
      },
    ),
    D(
      "c11",
      "Discharge Instructions",
      [
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take", "Notes"],
          ["Warfarin", "5 mg", "1 tablet every evening", "INR check 12/22/2026"],
          ["Amiodarone", "200 mg", "1 tablet daily", ""],
          ["Lisinopril", "10 mg", "1 tablet daily", "Hold if top number is under 100"],
        ),
      ],
      { h: { Warfarin: "5 mg|1 tablet every evening", Amiodarone: "200 mg|1 tablet daily" }, g: {} },
    ),
    D(
      "c12",
      "Orthopedic Discharge",
      [
        h("Medicines you had in the hospital"),
        p(
          "Cefazolin 2 g IV 12/15/2026 7:15 AM",
          "Oxycodone 5 mg PO 12/16/2026 9:00 AM",
          "Oxycodone 5 mg PO 12/16/2026 3:00 PM",
          "Enoxaparin 40 mg SUBQ 12/16/2026 9:00 PM",
        ),
        h("Medicines for home"),
        p(
          "Aspirin 81 mg, 1 tablet twice daily for 30 days",
          "Oxycodone 5 mg, 1 tablet every 6 hours as needed for pain",
        ),
      ],
      {
        h: {
          Aspirin: "81 mg|1 tablet twice daily for 30 days",
          Oxycodone: "5 mg|1 tablet every 6 hours as needed for pain",
        },
        g: {
          Cefazolin: "2 g|2026-12-15T07:15",
          Oxycodone: "5 mg|2026-12-16T09:00 2026-12-16T15:00",
          Enoxaparin: "40 mg|2026-12-16T21:00",
        },
      },
    ),
    D(
      "c13",
      "Medication Administration History",
      [
        t(
          ["Date", "Time", "Medication", "Dose", "Route", "Status"],
          ["12/17/2026", "0800", "Furosemide", "40 mg", "IV", "Given"],
          ["12/17/2026", "2000", "Furosemide", "40 mg", "IV", "Not given - low BP"],
          ["12/18/2026", "0800", "Furosemide", "40 mg", "IV", "Given"],
          ["12/18/2026", "0900", "Lisinopril", "10 mg", "PO", "Refused"],
        ),
      ],
      { h: {}, g: { Furosemide: "40 mg|2026-12-17T08:00 2026-12-18T08:00" } },
    ),
    D(
      "c14",
      "Discharge Instructions",
      [
        h("You received these medicines today"),
        t(
          ["Medicine", "Dose", "Time given", "Next dose"],
          ["Gabapentin", "300 mg", "8:00 AM", "2:00 PM"],
          ["Cephalexin", "500 mg", "8:00 AM", "12:00 PM"],
          ["Ibuprofen", "600 mg", "9:30 AM", "3:30 PM"],
        ),
      ],
      {
        h: {},
        g: {
          Gabapentin: "300 mg|2026-12-19T08:00",
          Cephalexin: "500 mg|2026-12-19T08:00",
          Ibuprofen: "600 mg|2026-12-19T09:30",
        },
      },
    ),
    V(
      "c15",
      "Dermatology Visit",
      [
        h("Prescriptions sent to your pharmacy"),
        p(
          "Doxycycline 100 mg: 1 capsule twice daily with food for 14 days",
          "Hydroxyzine 25 mg: 1 tablet at bedtime as needed for itching",
        ),
        h("Pharmacy"),
        p("Fictional Corner Pharmacy, 555-0110"),
      ],
      {
        h: {
          Doxycycline: "100 mg|1 capsule twice daily with food for 14 days",
          Hydroxyzine: "25 mg|1 tablet at bedtime as needed for itching",
        },
        g: {},
      },
    ),
    D(
      "c16",
      "Discharge Instructions",
      [
        h("Medications you should take"),
        p(
          "levETIRAcetam 500 mg tablet, 1 tablet by mouth twice daily",
          "lamoTRIgine 25 mg tablet, 1 tablet by mouth daily",
        ),
        h("Medications you should no longer take"),
        p("traMADol 50 mg tablet"),
      ],
      {
        h: {
          Levetiracetam: "500 mg|1 tablet by mouth twice daily",
          Lamotrigine: "25 mg|1 tablet by mouth daily",
        },
        g: {},
      },
    ),
    D(
      "c17",
      "Discharge Care Plan",
      [
        h("Medicines"),
        t(
          ["Medicine", "For", "Dose", "Times"],
          ["Lisinopril", "blood pressure", "10 mg", "8 am"],
          ["Metformin", "diabetes", "500 mg", "8 am and 6 pm"],
          ["Atorvastatin", "cholesterol", "20 mg", "9 pm"],
        ),
      ],
      {
        h: { Lisinopril: "10 mg|8 am", Metformin: "500 mg|8 am and 6 pm", Atorvastatin: "20 mg|9 pm" },
        g: {},
      },
    ),
    D(
      "c18",
      "Discharge Instructions",
      [
        h("Current medicines"),
        p(
          "Allopurinol 100 mg 1 tablet daily",
          "Colchicine 0.6 mg 1 tablet daily as needed for gout",
          "Hydrochlorothiazide 25 mg 1 tablet daily",
        ),
        h("Changes"),
        p("Stop hydrochlorothiazide. It can cause gout."),
      ],
      {
        h: { Allopurinol: "100 mg|1 tablet daily", Colchicine: "0.6 mg|1 tablet daily as needed for gout" },
        g: {},
      },
    ),
    D(
      "c19",
      "Observation Stay Summary",
      [
        h("Medications given during your visit"),
        t(
          ["Medication", "Dose", "Date and time"],
          ["Aspirin", "324 mg", "12/18/2026 11:20 AM"],
          ["Nitroglycerin", "0.4 mg", "12/18/2026 11:25 AM"],
          ["Heparin", "4,000 units", "12/18/2026 12:05 PM"],
        ),
        h("Your medications at home"),
        t(
          ["Medication", "Dose", "How to take"],
          ["Aspirin", "81 mg", "1 tablet daily"],
          ["Metoprolol tartrate", "25 mg", "1 tablet twice daily"],
        ),
      ],
      {
        h: { Aspirin: "81 mg|1 tablet daily", "Metoprolol tartrate": "25 mg|1 tablet twice daily" },
        g: {
          Aspirin: "324 mg|2026-12-18T11:20",
          Nitroglycerin: "0.4 mg|2026-12-18T11:25",
          Heparin: "4,000 units|2026-12-18T12:05",
        },
      },
    ),
    D(
      "c20",
      "Discharge Instructions",
      [
        h("Eye drops and creams"),
        p(
          "Latanoprost 0.005% 1 drop in both eyes at bedtime",
          "Hydrocortisone 1% cream apply to rash twice daily",
        ),
        h("Pills"),
        p("Famotidine 20 mg 1 tablet twice daily", "Cyanocobalamin 1000 mcg 1 tablet daily"),
      ],
      {
        h: {
          Latanoprost: "*",
          Hydrocortisone: "*",
          Famotidine: "20 mg|1 tablet twice daily",
          Cyanocobalamin: "1000 mcg|1 tablet daily",
        },
        g: {},
      },
    ),
    V(
      "c21",
      "Telehealth Visit Summary",
      [
        h("Plan"),
        p(
          "Start nitrofurantoin 100 mg twice daily for 5 days.",
          "Drink plenty of fluids.",
          "Call if you are not better in 2 days.",
        ),
        h("Medicines you told us you take"),
        p("Amlodipine 5 mg daily", "Vitamin D 1000 units daily"),
      ],
      {
        h: {
          Nitrofurantoin: "100 mg|twice daily for 5 days",
          Amlodipine: "5 mg|daily",
          "Vitamin D": "1000 units|daily",
        },
        g: {},
      },
    ),
    D(
      "c22",
      "Discharge Instructions",
      [
        h("Medication list"),
        p(
          "Sertraline 50 mg tablet",
          "  Take 1 tablet by mouth daily",
          "  Next dose: tomorrow morning",
          "Trazodone 50 mg tablet",
          "  Take 1 tablet by mouth at bedtime",
          "  Next dose: tonight",
        ),
      ],
      {
        h: {
          Sertraline: "50 mg|Take 1 tablet by mouth daily",
          Trazodone: "50 mg|Take 1 tablet by mouth at bedtime",
        },
        g: {},
      },
    ),
    D(
      "c23",
      "Discharge Instructions",
      [
        h("Blood thinner"),
        p(
          "Rivaroxaban 20 mg by mouth once a day with the evening meal",
          "Do not take aspirin, ibuprofen or naproxen with this medicine.",
        ),
        h("Heart medicines"),
        p("Diltiazem 240 mg by mouth once a day", "Losartan 50 mg by mouth once a day"),
      ],
      {
        h: {
          Rivaroxaban: "20 mg|by mouth once a day with the evening meal",
          Diltiazem: "240 mg|by mouth once a day",
          Losartan: "50 mg|by mouth once a day",
        },
        g: {},
      },
    ),
    D(
      "c24",
      "SBAR Hand-off to Facility",
      [
        h("Meds due"),
        t(
          ["Medication", "Dose", "Last given", "Next due"],
          ["Vancomycin", "1 g IV", "12/19/2026 0900", "12/19/2026 2100"],
          ["Metoprolol tartrate", "25 mg PO", "12/19/2026 0800", "12/19/2026 2000"],
        ),
      ],
      { h: {}, g: { Vancomycin: "1 g|2026-12-19T09:00", "Metoprolol tartrate": "25 mg|2026-12-19T08:00" } },
    ),
    D(
      "c25",
      "Discharge Instructions",
      [
        h("Medications to continue"),
        p("Amlodipine 5 mg daily", "Metformin 1000 mg twice daily"),
        h("Medications on hold"),
        p("Lisinopril 20 mg daily", "Spironolactone 25 mg daily"),
        h("Medications to start"),
        p("Torsemide 20 mg daily"),
      ],
      { h: { Amlodipine: "5 mg|daily", Metformin: "1000 mg|twice daily", Torsemide: "20 mg|daily" }, g: {} },
    ),
    D(
      "c26",
      "Discharge Instructions",
      [
        h("Medicines from the hospital pharmacy"),
        p(
          "Your prescriptions were filled and given to you before you left:",
          "Amoxicillin 500 mg, 1 capsule three times a day for 7 days",
          "Pantoprazole 40 mg, 1 tablet every morning",
        ),
        h("Medicines at home"),
        p("Gabapentin 300 mg, 1 capsule three times a day"),
      ],
      {
        h: {
          Amoxicillin: "500 mg|1 capsule three times a day for 7 days",
          Pantoprazole: "40 mg|1 tablet every morning",
          Gabapentin: "300 mg|1 capsule three times a day",
        },
        g: {},
      },
    ),
    D(
      "c27",
      "Discharge Instructions",
      [
        h("Medication orders"),
        p(
          "Metoprolol succinate 50 mg PO daily",
          "Furosemide 40 mg PO BID",
          "Potassium chloride 20 mEq PO daily",
          "Oxygen 2 L by nasal cannula",
        ),
      ],
      {
        h: {
          "Metoprolol succinate": "50 mg|PO daily",
          Furosemide: "40 mg|PO BID",
          "Potassium chloride": "20 mEq|PO daily",
        },
        g: {},
      },
    ),
    E(
      "c28",
      "Plan de Medicamentos",
      [
        h("Tome estos medicamentos en casa"),
        p(
          "Furosemida 40 mg: 1 tableta cada mañana",
          "Potasio cloruro 20 mEq: 1 tableta al día",
          "Digoxina 125 mcg: 1 tableta al día",
        ),
        h("Suspenda"),
        p("Hidroclorotiazida 25 mg"),
      ],
      {
        h: {
          Furosemide: "40 mg|1 tableta cada mañana",
          Digoxin: "125 mcg|1 tableta al día",
          "Potasio cloruro": "20 mEq|1 tableta al día",
        },
        g: {},
      },
    ),
    E(
      "c29",
      "Visita a Urgencias",
      [
        h("Medicamentos administrados"),
        t(
          ["Medicamento", "Dosis", "Vía", "Hora"],
          ["Morfina", "2 mg", "IV", "12/18/2026 14:10"],
          ["Ondansetrón", "4 mg", "IV", "12/18/2026 14:05"],
        ),
        h("Medicamentos para llevar a casa"),
        t(
          ["Medicamento", "Dosis", "Instrucciones"],
          ["Acetaminofén", "500 mg", "2 tabletas cada 8 horas si tiene dolor"],
        ),
      ],
      {
        h: { Acetaminophen: "500 mg|2 tabletas cada 8 horas si tiene dolor" },
        g: { Morphine: "2 mg|2026-12-18T14:10", Ondansetron: "4 mg|2026-12-18T14:05" },
      },
    ),
    D(
      "c30",
      "Discharge Instructions",
      [
        h("Your Medicines"),
        t(
          ["Medicine", "Dose", "How to take"],
          [
            "Prednisone",
            "10 mg",
            "4 tablets daily for 2 days, 3 tablets daily for 2 days, 2 tablets daily for 2 days, 1 tablet daily for 2 days, then stop",
          ],
          ["Omeprazole", "20 mg", "1 capsule daily while on prednisone"],
        ),
      ],
      { h: { Prednisone: "*", Omeprazole: "20 mg|1 capsule daily while on prednisone" }, g: {} },
    ),
    V(
      "c31",
      "Visit Summary",
      [
        h("Medications"),
        t(
          ["Medication", "Dose", "Instructions", "Start", "End"],
          ["Lisinopril", "10 mg", "1 tablet daily", "03/02/2025", ""],
          ["Cephalexin", "500 mg", "1 capsule four times daily", "11/20/2026", "11/27/2026"],
          ["Metformin", "500 mg", "1 tablet twice daily", "06/14/2024", ""],
        ),
      ],
      { h: { Lisinopril: "10 mg|1 tablet daily", Metformin: "500 mg|1 tablet twice daily" }, g: {} },
    ),
    D(
      "c32",
      "Discharge Instructions",
      [
        h("Your medicines"),
        p(
          "Take:",
          "Losartan 100 mg once a day",
          "Sertraline 50 mg once a day",
          "Don't take:",
          "Ibuprofen 400 mg",
          "Lorazepam 1 mg",
        ),
      ],
      { h: { Losartan: "100 mg|once a day", Sertraline: "50 mg|once a day" }, g: {} },
    ),
    D(
      "c33",
      "Discharge Summary",
      [
        h("Home Medications"),
        p(
          "Glipizide 10 mg daily, stopped for low blood sugar",
          "Metformin 500 mg twice daily",
          "Lisinopril 10 mg daily, reduced to 5 mg daily",
          "Aspirin 81 mg daily",
        ),
      ],
      { h: { Metformin: "500 mg|twice daily", Aspirin: "81 mg|daily" }, g: {} },
    ),
    D(
      "c34",
      "Discharge Instructions",
      [
        h("Medications Given"),
        t(
          ["Medication", "Dose", "Route", "Date/Time", "Given by"],
          ["Lorazepam", "1 mg", "IV", "12/17/2026 11:30 PM", "J. Fake RN"],
          ["Haloperidol", "2 mg", "IM", "12/18/2026 1:15 AM", "J. Fake RN"],
          ["Acetaminophen", "650 mg", "PO", "12/18/2026 6:00 AM", "M. Pretend RN"],
        ),
      ],
      {
        h: {},
        g: {
          Lorazepam: "1 mg|2026-12-17T23:30",
          Haloperidol: "2 mg|2026-12-18T01:15",
          Acetaminophen: "650 mg|2026-12-18T06:00",
        },
      },
    ),
    D(
      "c35",
      "Discharge Instructions",
      [
        h("Medicines"),
        p(
          "1. Tamsulosin 0.4 mg - 1 capsule at bedtime",
          "2. Finasteride 5 mg - 1 tablet daily",
          "3. Ciprofloxacin 250 mg - 1 tablet twice daily until 12/24/2026",
        ),
        h("Catheter care"),
        p("Empty the bag when it is half full."),
      ],
      {
        h: {
          Tamsulosin: "0.4 mg|1 capsule at bedtime",
          Finasteride: "5 mg|1 tablet daily",
          Ciprofloxacin: "250 mg|1 tablet twice daily until 12/24/2026",
        },
        g: {},
      },
    ),
  ];
};
