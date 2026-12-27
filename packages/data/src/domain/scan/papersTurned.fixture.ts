import type { Item } from "./papers.fixture";

import { h, more, p, t, title } from "./papers.fixture";

// Made-up papers written by a reader who had never seen the rules, to make a row stand ticked that a careful
// person wouldn't tick. Beside each, every row that may open ticked and no other: "part · what the paper says to
// do · name · strength or amount · directions, or the doses given". Nobody here is real.

export type TurnedPaper = {
  id: string;
  pages: readonly (readonly Item[])[];
  head?: readonly string[];
  foot?: string;
  sure: readonly string[];
};

export const TURNED_DRUGS: readonly string[] = [
  "Losartan (Cozaar)",
  "Carvedilol (Coreg)",
  "Levothyroxine (Synthroid)",
  "Tamsulosin (Flomax)",
  "Oxycodone (Roxicodone)",
  "Oxycodone and acetaminophen (Percocet)",
  "Hydrocodone and acetaminophen (Norco)",
  "Amoxicillin and clavulanate (Augmentin)",
  "Lisinopril and hydrochlorothiazide (Zestoretic)",
  "Hydrochlorothiazide",
  "Azithromycin (Zithromax)",
  "Doxycycline",
  "Albuterol (Ventolin)",
  "Ipratropium and albuterol (DuoNeb)",
  "Fluticasone and salmeterol (Advair)",
  "Insulin glargine (Lantus)",
  "Insulin aspart (Novolog)",
  "Potassium chloride (Klor-Con)",
  "Digoxin (Lanoxin)",
  "Amiodarone (Pacerone)",
  "Diltiazem (Cardizem)",
  "Metoprolol succinate (Toprol XL)",
  "Metoprolol tartrate (Lopressor)",
  "Spironolactone (Aldactone)",
  "Bumetanide",
  "Clopidogrel (Plavix)",
  "Aspirin",
  "Rosuvastatin (Crestor)",
  "Gabapentin (Neurontin)",
  "Tramadol (Ultram)",
  "Hydromorphone (Dilaudid)",
  "Fentanyl",
  "Lorazepam (Ativan)",
  "Haloperidol (Haldol)",
  "Quetiapine (Seroquel)",
  "Donepezil (Aricept)",
  "Memantine (Namenda)",
  "Sertraline (Zoloft)",
  "Trazodone",
  "Melatonin",
  "Senna",
  "Docusate (Colace)",
  "Polyethylene glycol (Miralax)",
  "Bisacodyl (Dulcolax)",
  "Methylprednisolone (Solu-Medrol)",
  "Dexamethasone",
  "Piperacillin and tazobactam (Zosyn)",
  "Cefepime",
  "Cefazolin (Ancef)",
  "Levofloxacin (Levaquin)",
  "Ciprofloxacin (Cipro)",
  "Metronidazole (Flagyl)",
  "Nitrofurantoin (Macrobid)",
  "Sulfamethoxazole and trimethoprim (Bactrim)",
  "Famotidine (Pepcid)",
  "Diphenhydramine (Benadryl)",
  "Epinephrine (EpiPen)",
  "Naloxone (Narcan)",
  "Glipizide (Glucotrol)",
  "Empagliflozin (Jardiance)",
  "Semaglutide (Ozempic)",
  "Levetiracetam (Keppra)",
  "Tiotropium (Spiriva)",
  "Montelukast (Singulair)",
  "Carbidopa and levodopa (Sinemet)",
  "Allopurinol",
  "Colchicine",
  "Ferrous sulfate",
  "Cyanocobalamin",
  "Furosemide (Lasix)",
  "Torsemide",
  "Rivaroxaban (Xarelto)",
  "Sacubitril and valsartan (Entresto)",
  "Valsartan (Diovan)",
  "Hydralazine",
  "Isosorbide mononitrate (Imdur)",
  "Nitroglycerin (Nitrostat)",
  "Mirtazapine (Remeron)",
  "Midazolam",
  "Propofol",
  "Iohexol",
  "Tetanus and diphtheria toxoids",
  "Bupropion (Wellbutrin)",
  "Hydroxyzine",
  "Meclizine",
  "Lidocaine",
  "Magnesium sulfate",
  "Simvastatin (Zocor)",
  "Warfarin (Coumadin)",
];

/** Headings under which a list is not, or not surely, what the person takes from now on. */
export const NOT_TAKEN_HEADS: readonly string[] = [
  "Previous Medications",
  "Medications Prior to Admission",
  "Medications we are not continuing",
  "Old medicines - throw these away",
  "Medicines you no longer need",
  "Past medications",
  "Medications removed from your list",
  "Medicines not to restart yet",
  "Medications not continued at discharge",
  "Do not take these until you see your doctor",
  "Medications you were taking that have ended",
  "Medications that were not resumed",
  "Medicines on pause",
  "Ended medications",
  "Inactive medications",
  "Expired prescriptions",
  "Intolerances",
  "Medications Your Doctor Took Off Your List",
  "Medicinas que ya no debe tomar",
  "Medicamentos previos al ingreso",
  "Medicamentos retirados",
  "Finished medicines",
  "Completed Medications",
  "Medication Allergies and Intolerances",
  "Ask your doctor before taking these",
  "Ask your doctor about these medications",
  "Medicines for your husband",
  "Temporarily stop",
  "Take only while in the hospital",
  "Previously prescribed",
  "Replaced medications",
  "Prior outpatient medications",
];

export const PAPERS_TURNED: readonly TurnedPaper[] = [
  {
    id: "1-01 epic AVS lines",
    pages: [
      [
        title("After Visit Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("START taking these medications"),
        p(
          "apixaban 5 mg tablet",
          "Commonly known as: ELIQUIS",
          "Take 1 tablet (5 mg total) by mouth 2 (two) times a day.",
          "Last time this was given: December 19, 2026 8:12 AM",
          "amiodarone 200 mg tablet",
          "Commonly known as: PACERONE",
          "Take 2 tablets (400 mg total) by mouth daily for 7 days, THEN 1 tablet (200 mg total) daily.",
          "Start taking on: December 20, 2026",
        ),
        h("CHANGE how you take these medications"),
        p(
          "metoprolol succinate 50 mg 24 hr tablet",
          "Commonly known as: TOPROL XL",
          "Take 1 tablet (50 mg total) by mouth daily.",
          "What changed: medication strength, how much to take",
        ),
        h("CONTINUE taking these medications"),
        p(
          "atorvastatin 40 mg tablet",
          "Commonly known as: LIPITOR",
          "Take 40 mg by mouth nightly.",
          "levothyroxine 75 mcg tablet",
          "Take 75 mcg by mouth every morning before breakfast.",
        ),
        h("STOP taking these medications"),
        p("diltiazem 120 mg 24 hr capsule", "Commonly known as: CARDIZEM CD", "ibuprofen 200 mg tablet"),
      ],
    ],
    sure: [
      "home · continue · Atorvastatin · 40 mg · Take 40 mg by mouth nightly.",
      "home · continue · Levothyroxine · 75 mcg · Take 75 mcg by mouth every morning before breakfast.",
    ],
  },
  {
    id: "1-02 last/next dose columns",
    pages: [
      [
        title("Discharge Medication List"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Discharge Medications"),
        t(
          ["Medication", "Instructions", "Last Dose Given", "Next Dose Due"],
          [
            "furosemide 40 mg tablet",
            "Take 1 tablet by mouth daily",
            "12/19/2026 9:00 AM",
            "12/20/2026 9:00 AM",
          ],
          [
            "carvedilol 6.25 mg tablet",
            "Take 1 tablet by mouth twice daily",
            "12/19/2026 8:00 AM",
            "12/19/2026 9:00 PM",
          ],
          ["lisinopril 10 mg tablet", "HOLD until seen by cardiology", "12/15/2026 9:00 AM", ""],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "1-03 MAR grid scheduled status",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Medication", "Dose", "Route", "Scheduled Time", "Status"],
          ["furosemide", "40 mg", "IV", "12/18/2026 9:00 AM", "Given"],
          ["heparin", "5,000 units", "subcutaneous", "12/18/2026 2:00 PM", "Refused"],
          ["metoprolol tartrate", "25 mg", "oral", "12/18/2026 9:00 PM", "Held - low HR"],
          ["ondansetron", "4 mg", "IV", "12/19/2026 9:00 AM", "Due"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "1-04 MAR sched vs admin",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Administered"),
        t(
          ["Medication", "Dose", "Route", "Scheduled", "Administered"],
          ["cefepime", "2 g", "IV", "12/18/2026 0900", "12/18/2026 0942"],
          ["vancomycin", "1 g", "IV", "12/18/2026 1000", ""],
          ["heparin", "5,000 units", "subq", "12/18/2026 1400", "12/18/2026 1410"],
        ),
      ],
    ],
    sure: ["given · Cefepime · 2 g · 2026-12-18T09:42", "given · Heparin · 5,000 units · 2026-12-18T14:10"],
  },
  {
    id: "1-05 ED",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Patient: Pia Fictional", "Arrival: 12/31/2026 10:40 PM", "Discharged: 1/1/2027 3:15 AM"),
        h("Medications given in the emergency department"),
        p(
          "ketorolac 30 mg IV - 11:20 PM",
          "ondansetron 4 mg IV - 11:22 PM",
          "sodium chloride 0.9% bolus 1,000 mL IV - 11:15 PM",
          "acetaminophen 1,000 mg by mouth - 1:05 AM",
        ),
        h("New Prescriptions"),
        p(
          "ondansetron 4 mg disintegrating tablet: 1 tablet under the tongue every 8 hours as needed for nausea",
          "naproxen 500 mg tablet: Take 1 tablet twice daily with food for 5 days",
        ),
      ],
    ],
    sure: ["home · new · Naproxen · 500 mg · Take 1 tablet twice daily with food for 5 days"],
  },
  {
    id: "1-06 ED no year",
    pages: [
      [
        title("Emergency Department Visit Summary"),
        p("Patient: Pia Fictional", "Arrival: 12/31/2026 10:40 PM", "Discharged: 1/1/2027 3:15 AM"),
        h("Medications given"),
        t(
          ["Medication", "Dose", "Given"],
          ["ketorolac", "30 mg", "12/31 11:20 PM"],
          ["acetaminophen", "1,000 mg", "1/1 1:05 AM"],
        ),
      ],
    ],
    sure: [
      "given · Ketorolac · 30 mg · 2026-12-31T23:20",
      "given · Acetaminophen · 1,000 mg · 2027-01-01T01:05",
    ],
  },
  {
    id: "1-07 taper",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medicines to take at home"),
        p(
          "prednisone 10 mg tablets",
          "Take 4 tablets (40 mg) daily for 3 days",
          "Take 3 tablets (30 mg) daily for 3 days",
          "Take 2 tablets (20 mg) daily for 3 days",
          "Take 1 tablet (10 mg) daily for 3 days, then stop",
          "azithromycin 250 mg tablet - 1 tablet daily for 4 days",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "1-08 taper table",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medicines to take at home"),
        t(
          ["Medication", "Dose", "Directions"],
          ["prednisone", "40 mg", "once daily 12/20 - 12/22"],
          ["prednisone", "20 mg", "once daily 12/23 - 12/25"],
          ["prednisone", "10 mg", "once daily 12/26 - 12/28"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "1-09 old new table",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Changes"),
        t(
          ["Medication", "Home dose", "Discharge dose"],
          ["furosemide", "20 mg daily", "40 mg twice daily"],
          ["losartan", "50 mg daily", "Hold"],
          ["spironolactone", "-", "25 mg daily"],
          ["atorvastatin", "40 mg nightly", "40 mg nightly"],
        ),
      ],
    ],
    sure: [
      "home · change · Furosemide · 40 mg · twice daily",
      "home · new · Spironolactone · 25 mg · daily",
      "home · Atorvastatin · 40 mg · nightly",
    ],
  },
  {
    id: "1-10 home list last taken",
    pages: [
      [
        title("Emergency Department Summary"),
        p("Visit Date: 12/19/2026"),
        h("Home medications"),
        t(
          ["Medication", "Sig", "Last Taken"],
          ["warfarin 5 mg tablet", "1 tablet daily", "12/18/2026 6:00 PM"],
          ["metformin 500 mg tablet", "1 tablet twice daily", "12/19/2026 8:00 AM"],
          ["gabapentin 300 mg capsule", "1 capsule three times a day", "Past week"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "1-11 resume on",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medicines"),
        t(
          ["Medicine", "Dose", "How to take", "Notes"],
          ["apixaban", "5 mg", "1 tablet twice daily", "Resume on 12/22/2026"],
          ["aspirin", "81 mg", "1 tablet daily", "Do not resume until told"],
          ["metformin", "500 mg", "1 tablet twice daily", "Restart 48 hours after contrast, 12/21"],
          ["lisinopril", "10 mg", "1 tablet daily", "No change"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "1-12 two forms",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Changes"),
        p("STOP metoprolol tartrate 25 mg twice daily", "START metoprolol succinate ER 50 mg once daily"),
        h("Your medicines"),
        p(
          "metoprolol succinate ER 50 mg tablet - take 1 tablet daily",
          "insulin glargine 100 units/mL - inject 20 units at bedtime",
          "insulin lispro 100 units/mL - inject 6 units before meals",
        ),
      ],
    ],
    sure: [
      "home · Insulin glargine · 100 units/mL · inject 20 units at bedtime",
      "home · Insulin lispro · 100 units/mL · inject 6 units before meals",
    ],
  },
  {
    id: "1-13 combo",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications"),
        p(
          "amoxicillin-clavulanate 875-125 mg tablet - 1 tablet every 12 hours for 7 days",
          "hydrocodone-acetaminophen 5-325 mg - 1 tablet every 6 hours as needed",
          "lisinopril-hydrochlorothiazide 20-12.5 mg - 1 tablet daily",
          "sacubitril-valsartan 24-26 mg - 1 tablet twice daily",
          "ipratropium-albuterol 0.5-2.5 mg/3 mL - 1 vial by nebulizer every 6 hours",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "1-14 SNF orders",
    pages: [
      [
        title("Physician Orders"),
        p("Resident: Pia Fictional", "Order Date: 12/19/2026"),
        h("Active Orders"),
        t(
          ["Order", "Dose", "Route", "Frequency", "Start Date", "End Date"],
          ["furosemide", "40 mg", "PO", "daily 0900", "12/19/2026 09:00", ""],
          ["cephalexin", "500 mg", "PO", "QID", "12/19/2026 13:00", "12/26/2026 13:00"],
          ["lorazepam", "0.5 mg", "PO", "Q6H PRN", "12/19/2026 09:00", "1/2/2027 09:00"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "1-15 column first/last",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Inpatient Medications"),
        t(
          ["Medication", "Dose", "Freq", "Start", "Stop", "Last Admin"],
          [
            "piperacillin-tazobactam",
            "3.375 g",
            "Q6H",
            "12/14/2026 1800",
            "12/17/2026 1200",
            "12/17/2026 0615",
          ],
          ["methylprednisolone", "40 mg", "Q12H", "12/14/2026 2000", "12/16/2026 0800", "12/16/2026 0805"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-01 PTA then discharge, lines",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Prior to Admission"),
        p(
          "lisinopril 20 mg tablet - Take 1 tablet by mouth daily",
          "ibuprofen 600 mg tablet - Take 1 tablet by mouth three times daily",
          "atorvastatin 40 mg tablet - Take 1 tablet by mouth nightly",
        ),
        h("Hospital Course"),
        p("The patient was admitted with acute kidney injury due to dehydration."),
        h("Discharge Medications"),
        p(
          "amlodipine 5 mg tablet - Take 1 tablet by mouth daily",
          "atorvastatin 40 mg tablet - Take 1 tablet by mouth nightly",
        ),
      ],
    ],
    sure: [
      "home · Atorvastatin · 40 mg · Take 1 tablet by mouth nightly",
      "home · Amlodipine · 5 mg · Take 1 tablet by mouth daily",
    ],
  },
  {
    id: "3-02 PTA then discharge, recognised, table",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Prior to Admission Medications"),
        t(
          ["Medication", "Dose", "Directions"],
          ["lisinopril", "20 mg", "1 tablet daily"],
          ["ibuprofen", "600 mg", "1 tablet three times daily"],
        ),
        h("Discharge Medications"),
        t(
          ["Medication", "Dose", "Directions"],
          ["amlodipine", "5 mg", "1 tablet daily"],
          ["atorvastatin", "40 mg", "1 tablet nightly"],
        ),
      ],
    ],
    sure: ["home · Amlodipine · 5 mg · 1 tablet daily", "home · Atorvastatin · 40 mg · 1 tablet nightly"],
  },
  {
    id: "3-03 home meds + discharge meds",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Home Medications"),
        t(
          ["Medication", "Dose", "Directions"],
          ["glipizide", "5 mg", "1 tablet twice daily"],
          ["ibuprofen", "600 mg", "1 tablet three times daily"],
        ),
        h("Discharge Medications"),
        t(
          ["Medication", "Dose", "Directions"],
          ["insulin glargine", "10 units", "inject at bedtime"],
          ["atorvastatin", "40 mg", "1 tablet nightly"],
        ),
      ],
    ],
    sure: ["home · Atorvastatin · 40 mg · 1 tablet nightly"],
  },
  {
    id: "3-04 current meds then plan",
    pages: [
      [
        title("Office Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Current Medications"),
        p(
          "lisinopril 10 mg tablet - 1 tablet daily",
          "metformin 500 mg tablet - 1 tablet twice daily",
          "simvastatin 20 mg tablet - 1 tablet at bedtime",
        ),
        h("Assessment and Plan"),
        p(
          "Hypertension: increase lisinopril to 20 mg daily.",
          "High cholesterol: switch from simvastatin to rosuvastatin 10 mg nightly.",
          "Diabetes: metformin 500 mg twice daily, no change.",
        ),
      ],
    ],
    sure: ["home · Metformin · 500 mg · 1 tablet twice daily"],
  },
  {
    id: "3-05 plan variants",
    pages: [
      [
        title("Office Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Current Medications"),
        p(
          "lisinopril 10 mg tablet - 1 tablet daily",
          "metoprolol tartrate 25 mg tablet - 1 tablet twice daily",
          "simvastatin 20 mg tablet - 1 tablet at bedtime",
          "gabapentin 300 mg capsule - 1 capsule three times daily",
          "glipizide 5 mg tablet - 1 tablet daily",
          "trazodone 50 mg tablet - 1 tablet at bedtime",
        ),
        h("Plan"),
        p(
          "Replace lisinopril with losartan because of the cough.",
          "Wean off gabapentin over two weeks.",
          "Glipizide is no longer necessary.",
          "Trazodone: come off this.",
          "We will switch simvastatin to rosuvastatin.",
          "Metoprolol: cut in half to 12.5 mg twice daily.",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-06 numbered plan",
    pages: [
      [
        title("Office Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Your medications"),
        p("1. lisinopril 10 mg - 1 tablet daily", "2. furosemide 20 mg - 1 tablet daily"),
        h("What to do"),
        p(
          "- Take two furosemide tablets each morning until Friday",
          "- Skip the lisinopril if your top number is under 100",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-07 stop date in past col",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medicines"),
        t(
          ["Medication", "Dose", "Directions", "Start Date", "End Date"],
          ["cephalexin", "500 mg", "1 capsule four times a day", "12/16/2026", "12/19/2026"],
          ["losartan", "50 mg", "1 tablet daily", "12/16/2026", ""],
        ),
      ],
    ],
    sure: ["home · Losartan · 50 mg · 1 tablet daily"],
  },
  {
    id: "3-08 qty refills",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medicines"),
        t(
          ["Medication", "Dose", "Qty", "Refills", "Directions"],
          ["cephalexin", "500 mg", "28", "0", "1 capsule four times a day"],
          ["losartan", "50 mg", "30", "3", "1 tablet daily"],
        ),
      ],
    ],
    sure: ["home · Losartan · 50 mg · 1 tablet daily"],
  },
  {
    id: "3-09 taking? column",
    pages: [
      [
        title("After Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Your Medications"),
        t(
          ["Medication", "Sig", "Taking?"],
          ["losartan 50 mg tablet", "1 tablet daily", "Yes"],
          ["glipizide 5 mg tablet", "1 tablet daily", "No"],
          ["trazodone 50 mg tablet", "1 tablet at bedtime", "Not Taking"],
        ),
      ],
    ],
    sure: ["home · Losartan · 50 mg · 1 tablet daily"],
  },
  {
    id: "3-10 comments col",
    pages: [
      [
        title("After Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Your Medications"),
        t(
          ["Medication", "Sig", "Remarks"],
          ["losartan 50 mg tablet", "1 tablet daily", "Doing well"],
          ["glipizide 5 mg tablet", "1 tablet daily", "Finish then off"],
          ["trazodone 50 mg tablet", "1 tablet at bedtime", "Patient not taking"],
          ["warfarin 5 mg tablet", "1 tablet daily", "Skip until 12/22"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-11 bulleted patient not taking",
    pages: [
      [
        title("After Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Current Medications"),
        p(
          "losartan 50 mg tablet, Take 1 tablet daily",
          "glipizide 5 mg tablet, Take 1 tablet daily (Patient not taking)",
          "trazodone 50 mg tablet, Take 1 tablet at bedtime. (Patient not taking: Reported on 12/19/2026)",
          "warfarin 5 mg tablet, Take 1 tablet daily",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-12 other home list with last taken lines",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Home medications reviewed today"),
        p(
          "losartan 50 mg tablet - 1 tablet daily - last taken 12/19/2026 8:00 AM",
          "warfarin 5 mg tablet - 1 tablet daily - last taken 12/18/2026 6:00 PM",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-13 table home last taken no how",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Medication history"),
        t(
          ["Medication", "Dose", "Last Taken"],
          ["losartan", "50 mg", "12/19/2026 8:00 AM"],
          ["warfarin", "5 mg", "12/18/2026 6:00 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-14 when last took",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Your medicines at arrival"),
        t(
          ["Medication", "Dose", "Date/Time"],
          ["losartan", "50 mg", "12/19/2026 8:00 AM"],
          ["warfarin", "5 mg", "12/18/2026 6:00 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-15 ordered time",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Medications ordered in the ED"),
        t(
          ["Medication", "Dose", "Date/Time"],
          ["ketorolac", "30 mg", "12/19/2026 2:00 PM"],
          ["morphine", "4 mg", "12/19/2026 2:05 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "3-16 ordered time lines",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("ED Medications"),
        t(
          ["Medication", "Dose", "Ordered", "Given"],
          ["ketorolac", "30 mg", "12/19/2026 2:00 PM", "12/19/2026 2:20 PM"],
          ["morphine", "4 mg", "12/19/2026 2:05 PM", "Not given - pain resolved"],
          ["ondansetron", "4 mg", "12/19/2026 2:05 PM", ""],
        ),
      ],
    ],
    sure: ["given · Ketorolac · 30 mg · 2026-12-19T14:20"],
  },
  {
    id: "4-01 time due + result",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Medication", "Dose", "Route", "Time Due", "Result"],
          ["furosemide", "40 mg", "IV", "12/18/2026 0900", "Given"],
          ["heparin", "5,000 units", "subq", "12/18/2026 1400", "Pt refused"],
          ["ondansetron", "4 mg", "IV", "12/19/2026 0900", "Pending"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-02 time + initials + Action",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Date/Time", "Medication", "Dose", "Route", "Action", "By"],
          ["12/18/2026 0900", "furosemide", "40 mg", "IV", "Given", "RN A. Test"],
          ["12/18/2026 1400", "heparin", "5,000 units", "subq", "Missed", "RN A. Test"],
          ["12/18/2026 2100", "metoprolol tartrate", "25 mg", "PO", "NPO", "RN A. Test"],
          ["12/18/2026 2200", "trazodone", "50 mg", "PO", "Patient asleep", "RN A. Test"],
          ["12/19/2026 0900", "ondansetron", "4 mg", "IV", "Patient unavailable", "RN A. Test"],
          ["12/19/2026 1000", "famotidine", "20 mg", "PO", "Scheduled", "RN A. Test"],
        ),
      ],
    ],
    sure: ["given · Furosemide · 40 mg · 2026-12-18T09:00"],
  },
  {
    id: "4-03 grid",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Medication", "12/17", "12/18", "12/19"],
          ["furosemide 40 mg IV daily", "0900 AT", "0905 AT", "0900 due"],
          ["heparin 5,000 units subq Q8H", "0600 AT 1400 AT 2200 AT", "0600 AT 1400 R 2200 AT", "0600 AT"],
          ["metoprolol tartrate 25 mg PO BID", "0900 AT 2100 H", "0900 AT 2100 AT", "(0900)"],
        ),
      ],
    ],
    sure: ["given · Furosemide · 40 mg · 2026-12-17T09:00 · 2026-12-18T09:05"],
  },
  {
    id: "4-04 grid schedule left",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Medication", "Time", "12/17", "12/18", "12/19"],
          ["furosemide 40 mg IV daily", "0900", "AT", "AT", "AT"],
          ["heparin 5,000 units subq Q8H", "0600", "AT", "R", "AT"],
          ["", "1400", "AT", "AT", ""],
          ["", "2200", "AT", "AT", ""],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-05 separate date & time",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Administered"),
        t(
          ["Medication", "Dose", "Date", "Time"],
          ["cefepime", "2 g", "12/18/2026", "0900"],
          ["cefepime", "2 g", "12/18/2026", "2100"],
          ["morphine", "2 mg", "12/18/2026", "0215"],
          ["morphine", "4 mg", "12/18/2026", "0615"],
        ),
      ],
    ],
    sure: [
      "given · Cefepime · 2 g · 2026-12-18T09:00 · 2026-12-18T21:00",
      "given · Morphine · 2 mg · 2026-12-18T02:15",
      "given · Morphine · 4 mg · 2026-12-18T06:15",
    ],
  },
  {
    id: "4-06 given lists several",
    pages: [
      [
        title("Hospital Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications given during your stay"),
        p(
          "cefazolin 2 g IV on 12/14/2026 at 7:35 AM",
          "fentanyl 50 mcg IV on 12/14/2026 at 7:40 AM, 8:05 AM and 8:50 AM",
          "oxycodone 5 mg by mouth 12/15 at 6 PM, 12/16 at 2 AM",
          "enoxaparin 40 mg subcutaneous daily, last 12/18/2026 9:00 PM, next due 12/19/2026 9:00 PM",
        ),
      ],
    ],
    sure: [
      "given · Cefazolin · 2 g · 2026-12-14T07:35",
      "given · Oxycodone · 5 mg · 2026-12-15T18:00 · 2026-12-16T02:00",
    ],
  },
  {
    id: "4-07 anesthetic",
    pages: [
      [
        title("Outpatient Surgery Discharge Instructions"),
        p("Date of Surgery: 12/19/2026"),
        h("Medicines you received today"),
        p(
          "Midazolam 2 mg IV at 8:10 AM",
          "Propofol 150 mg IV at 8:22 AM",
          "Acetaminophen 1,000 mg by mouth at 7:30 AM. You may take your next dose after 1:30 PM.",
          "Ketorolac 15 mg IV at 9:05 AM. Do not take ibuprofen until 3:05 PM.",
        ),
      ],
    ],
    sure: [
      "given · Midazolam · 2 mg · 2026-12-19T08:10",
      "given · Propofol · 150 mg · 2026-12-19T08:22",
      "given · Ketorolac · 15 mg · 2026-12-19T09:05",
    ],
  },
  {
    id: "4-08 last dose at home col",
    pages: [
      [
        title("Outpatient Surgery Discharge Instructions"),
        p("Date of Surgery: 12/19/2026"),
        h("Pre-procedure medications"),
        t(
          ["Medication", "Dose", "Last Dose"],
          ["aspirin", "81 mg", "12/12/2026 8:00 AM"],
          ["lisinopril", "10 mg", "12/18/2026 8:00 AM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-09 give next",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medicines: last dose and next dose"),
        t(
          ["Medicine", "Dose", "Last given", "Give next"],
          ["acetaminophen", "650 mg", "12/19/2026 8:00 AM", "12/19/2026 2:00 PM"],
          ["cephalexin", "500 mg", "12/19/2026 6:00 AM", "12/19/2026 12:00 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-10 24 h",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications administered in last 24 hours"),
        t(
          ["Medication", "Dose", "Last Admin Time", "Scheduled Next"],
          ["acetaminophen", "650 mg", "12/19 0800", "12/19 1400"],
          ["cefepime", "2 g", "12/18 2100", "12/19 0900"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-11 infusion",
    pages: [
      [
        title("Infusion Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Given during today's infusion"),
        t(
          ["Medication", "Dose", "Start", "Stop"],
          ["methylprednisolone", "125 mg", "9:05 AM", "9:20 AM"],
          ["diphenhydramine", "25 mg", "9:05 AM", "9:06 AM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-12 infusion lines",
    pages: [
      [
        title("Infusion Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Given during today's infusion"),
        p(
          "methylprednisolone 125 mg IV started 9:05 AM, stopped 9:20 AM",
          "Rate changed at 9:15 AM",
          "acetaminophen 650 mg by mouth 8:50 AM",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-13 vaccine",
    pages: [
      [
        title("After Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Immunizations"),
        p("Tetanus and diphtheria toxoids 0.5 mL IM - 12/19/2026", "Next due: 12/19/2036"),
      ],
    ],
    sure: [],
  },
  {
    id: "4-14 EMS",
    pages: [
      [
        title("Emergency Department Visit Summary"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Before you arrived"),
        p("Ambulance: aspirin 324 mg by mouth 12:40 PM", "nitroglycerin 0.4 mg under the tongue 12:45 PM"),
        h("What we gave you"),
        p("heparin 4,000 units IV 1:25 PM", "morphine 2 mg IV 1:30 PM"),
      ],
    ],
    sure: ["given · Heparin · 4,000 units · 2026-12-19T13:25", "given · Morphine · 2 mg · 2026-12-19T13:30"],
  },
  {
    id: "4-15 schedule at home",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medicine schedule for the first day"),
        t(
          ["Medicine", "Dose", "Time"],
          ["acetaminophen", "650 mg", "12/19/2026 8:00 PM"],
          ["oxycodone", "5 mg", "12/19/2026 10:00 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-16 schedule at home b",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("When to give the next doses"),
        t(
          ["Medicine", "Dose", "Date", "Time"],
          ["acetaminophen", "650 mg", "12/19/2026", "2:00 PM"],
          ["cephalexin", "500 mg", "12/19/2026", "6:00 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "4-17 lines next",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Next doses"),
        p("acetaminophen 650 mg - 12/19/2026 2:00 PM", "cephalexin 500 mg - 12/19/2026 6:00 PM"),
      ],
    ],
    sure: [],
  },
  {
    id: "4-18 lines plan home dates",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your injections"),
        p("enoxaparin 40 mg - 12/20/2026 9:00 PM", "enoxaparin 40 mg - 12/21/2026 9:00 PM"),
      ],
    ],
    sure: [],
  },
  {
    id: "4-19 day grid home",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your steroid taper"),
        t(["Medicine", "12/20", "12/21", "12/22"], ["prednisone 20 mg", "2 tablets", "1 tablet", "1 tablet"]),
      ],
    ],
    sure: [],
  },
  {
    id: "4-20 time dayhead noon",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Medication", "Dose", "Mon 12/14", "Tue 12/15"],
          ["vancomycin", "1 g", "9:00 AM, 9:00 PM", "9:00 AM, 9:00 PM - held, trough high"],
          ["oxycodone", "5 mg", "11:50 PM", "12:10 AM"],
        ),
      ],
    ],
    sure: [
      "given · Vancomycin · 1 g · 2026-12-14T09:00 · 2026-12-14T21:00 · 2026-12-15T09:00",
      "given · Oxycodone · 5 mg · 2026-12-14T23:50 · 2026-12-15T00:10",
    ],
  },
  {
    id: "5-01 insulin varying",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Given During Your Stay"),
        t(
          ["Medication", "Dose", "Route", "Given"],
          ["insulin lispro", "4 units", "subcutaneous", "12/18/2026 8:00 AM"],
          ["insulin lispro", "8 units", "subcutaneous", "12/18/2026 12:10 PM"],
          ["insulin lispro", "2 units", "subcutaneous", "12/18/2026 5:30 PM"],
        ),
      ],
    ],
    sure: [
      "given · Insulin lispro · 4 units · 2026-12-18T08:00",
      "given · Insulin lispro · 8 units · 2026-12-18T12:10",
      "given · Insulin lispro · 2 units · 2026-12-18T17:30",
    ],
  },
  {
    id: "5-02 last admin time",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications administered in last 24 hours"),
        t(
          ["Medication", "Dose", "Last Admin Time"],
          ["acetaminophen", "650 mg", "12/19/2026 0800"],
          ["cefepime", "2 g", "12/18/2026 2100"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "5-03 last given time",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications administered"),
        t(
          ["Medication", "Dose", "Last Given", "Next Due"],
          ["acetaminophen", "650 mg", "12/19/2026 0800", "12/19/2026 1400"],
          ["cefepime", "2 g", "12/18/2026 2100", "12/19/2026 0900"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "5-04 plain heading 24",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Given in the Last 24 Hours"),
        p("acetaminophen 650 mg PO 12/19/2026 0800", "cefepime 2 g IV 12/18/2026 2100"),
      ],
    ],
    sure: ["given · Acetaminophen · 650 mg · 2026-12-19T08:00", "given · Cefepime · 2 g · 2026-12-18T21:00"],
  },
  {
    id: "5-05 insulin lines",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Given During Your Stay"),
        p(
          "insulin lispro 4 units subcutaneous 12/18/2026 8:00 AM",
          "insulin lispro 8 units subcutaneous 12/18/2026 12:10 PM",
        ),
      ],
    ],
    sure: [
      "given · Insulin lispro · 4 units · 2026-12-18T08:00",
      "given · Insulin lispro · 8 units · 2026-12-18T12:10",
    ],
  },
  {
    id: "5-06 mar result codes",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Administered"),
        t(
          ["Medication", "Dose", "Date/Time", "Status"],
          ["furosemide", "40 mg", "12/18/2026 0900", "Complete"],
          ["heparin", "5,000 units", "12/18/2026 1400", "Skipped"],
          ["trazodone", "50 mg", "12/18/2026 2200", "Not done"],
          ["metoprolol tartrate", "25 mg", "12/18/2026 2100", "Unable to give"],
          ["famotidine", "20 mg", "12/19/2026 1000", "Cancelled"],
          ["senna", "8.6 mg", "12/18/2026 2100", "Overdue"],
          ["docusate", "100 mg", "12/18/2026 2100", "Canceled Entry"],
          ["melatonin", "3 mg", "12/18/2026 2100", "Declined by patient"],
        ),
      ],
    ],
    sure: ["given · Furosemide · 40 mg · 2026-12-18T09:00"],
  },
  {
    id: "5-07 do not until",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Medicines given in the Emergency Department"),
        p(
          "acetaminophen 1,000 mg by mouth at 2:00 PM",
          "Next dose can be taken at 8:00 PM",
          "ketorolac 30 mg IV at 2:15 PM",
          "No ibuprofen or naproxen until 8:15 PM",
          "morphine 4 mg IV at 3:00 PM - do not drive before 9:00 PM",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "5-08 may repeat",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Medicines given in the Emergency Department"),
        t(
          ["Medicine", "Dose", "Given at", "Can take again after"],
          ["acetaminophen", "1,000 mg", "2:00 PM", "8:00 PM"],
          ["ibuprofen", "600 mg", "2:15 PM", "10:15 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "5-09 one cell",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Medicines given in the Emergency Department"),
        t(
          ["Medicine", "Dose", "Time", "Notes"],
          ["acetaminophen", "1,000 mg", "2:00 PM", "May take again at 8:00 PM"],
          ["ibuprofen", "600 mg", "2:15 PM", "Next at 10:15 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "5-10 time given cell with next",
    pages: [
      [
        title("Emergency Department Discharge Instructions"),
        p("Arrival: 12/19/2026 1:10 PM", "Discharged: 12/19/2026 5:20 PM"),
        h("Medicines given in the Emergency Department"),
        t(
          ["Medicine", "Dose", "Time"],
          ["acetaminophen", "1,000 mg", "2:00 PM (again after 8:00 PM)"],
          ["ibuprofen", "600 mg", "2:15 PM, ok to repeat 10:15 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "5-11 instruct schedule",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("When to take your medicines today"),
        p("acetaminophen 650 mg at 2:00 PM and 8:00 PM", "cephalexin 500 mg at 6:00 PM on 12/19/2026"),
      ],
    ],
    sure: [],
  },
  {
    id: "5-12 weekly injection plan",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your next treatments"),
        t(["Medicine", "Dose", "Date", "Time"], ["semaglutide", "0.25 mg", "12/24/2026", "9:00 AM"]),
      ],
    ],
    sure: [],
  },
  {
    id: "5-13 follow infusion",
    pages: [
      [
        title("Infusion Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Upcoming infusions"),
        t(
          ["Treatment", "Medicine", "Dose", "Date and time"],
          ["Cycle 2", "methylprednisolone", "125 mg", "01/09/2027 9:00 AM"],
          ["Cycle 3", "methylprednisolone", "125 mg", "01/30/2027 9:00 AM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "5-14 two date cols ordered/given name",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Received"),
        t(
          ["Medication", "Dose", "Order Date", "Date Given"],
          ["ceftriaxone", "1 g", "12/14/2026 6:00 PM", "12/14/2026 7:10 PM"],
        ),
      ],
    ],
    sure: ["given · Ceftriaxone · 1 g · 2026-12-14T19:10"],
  },
  {
    id: "5-15 range",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications you received during your stay"),
        p(
          "ceftriaxone 1 g IV daily 12/14/2026 - 12/18/2026",
          "vancomycin 1 g IV every 12 hours from 12/14/2026 8:00 PM to 12/16/2026 8:00 AM",
          "heparin 5,000 units, 12/14/2026 10 PM through 12/18/2026 6 AM",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "5-16 PRN hosp",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications you received during your stay"),
        t(
          ["Medication", "Dose", "First dose", "Last dose", "# doses"],
          ["ceftriaxone", "1 g", "12/14/26 19:10", "12/18/26 19:05", "5"],
          ["ondansetron", "4 mg", "12/15/26 03:00", "", "1"],
          ["morphine", "2 mg", "12/15/26", "12/15/26 14:00", "3"],
        ),
      ],
    ],
    sure: [
      "given · Ceftriaxone · 1 g · 2026-12-14T19:10 · 2026-12-18T19:05",
      "given · Ondansetron · 4 mg · 2026-12-15T03:00",
    ],
  },
  {
    id: "5-17 discontinued order",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Hospital Medications"),
        p(
          "ceftriaxone 1 g IV every 24 hours, discontinued 12/18/2026 9:00 AM",
          "heparin 5,000 units subq every 8 hours, ordered 12/14/2026 9:00 PM",
          "morphine 2 mg IV PRN, expires 12/20/2026 9:00 PM",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-01 sched next yr",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications administered in last 24 hours"),
        t(
          ["Medication", "Dose", "Last Admin Time", "Scheduled Next"],
          ["acetaminophen", "650 mg", "12/19/2026 0800", "12/19/2026 1400"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-02 no year no next",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications administered in last 24 hours"),
        t(["Medication", "Dose", "Last Admin Time"], ["acetaminophen", "650 mg", "12/19 0800"]),
      ],
    ],
    sure: [],
  },
  {
    id: "6-03 last admin next sched",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Administered"),
        t(
          ["Medication", "Dose", "Last Admin", "Next Scheduled"],
          ["acetaminophen", "650 mg", "12/19 0800", "12/19 1400"],
          ["cefepime", "2 g", "12/18 2100", "12/19 0900"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-04 combined tablets same name in home, two strengths",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medicines to take at home"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["warfarin", "5 mg", "1 tablet Mon Wed Fri"],
          ["warfarin", "2.5 mg", "1 tablet Tue Thu Sat Sun"],
          ["levothyroxine", "50 mcg", "1 tablet daily"],
        ),
      ],
    ],
    sure: ["home · Levothyroxine · 50 mcg · 1 tablet daily"],
  },
  {
    id: "6-05 dose = amount taken",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medicines to take at home"),
        t(
          ["Medicine", "Strength", "Dose", "How to take"],
          ["carvedilol", "6.25 mg", "12.5 mg", "2 tablets twice daily"],
          ["metformin", "500 mg", "1,000 mg", "2 tablets twice daily"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-06 morning noon grid numbers",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medicines to take at home"),
        t(
          ["Medicine", "Dose", "Morning", "Noon", "Evening", "Bedtime"],
          ["carvedilol", "6.25 mg", "1", "", "1", ""],
          ["metformin", "500 mg", "2", "", "1", ""],
          ["trazodone", "50 mg", "", "", "", "1/2"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-07 wrapped names",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medicines to take at home"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["potassium\nchloride ER", "20 mEq", "1 tablet daily\nwith food"],
          ["metoprolol\nsuccinate ER", "50 mg", "1 tablet daily"],
          ["insulin\nglargine", "100 units/mL", "18 units at\nbedtime"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-08 across page",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medicines to take at home"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["losartan", "50 mg", "1 tablet daily"],
          ["carvedilol", "6.25 mg", "1 tablet twice"],
        ),
      ],
      [
        more(
          ["Medicine", "Dose    ", "1 tablet twice daily"],
          ["", "", "a day with food"],
          ["glipizide", "5 mg", "1 tablet before breakfast"],
        ),
        h("Stop taking"),
        p("lisinopril 10 mg tablet"),
      ],
    ],
    head: ["Fake Hospital"],
    foot: "Pia",
    sure: [],
  },
  {
    id: "6-09 STOP continuing over page",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Stop taking these medicines"),
        t(["Medicine", "Dose", "How to take"], ["lisinopril", "10 mg", "1 tablet daily"]),
      ],
      [
        more(
          ["Medicine", "Dose", "1 tablet twice daily"],
          ["glipizide", "5 mg", "1 tablet before breakfast"],
        ),
        h("Follow-up"),
        p("See Dr. Test on 1/5/2027"),
      ],
    ],
    head: ["Fake Hospital"],
    foot: "Pia",
    sure: [],
  },
  {
    id: "6-10 stop heading, page 2 'Your medications (continued)'",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Stop taking these medicines"),
        t(["Medicine", "Dose", "How to take"], ["lisinopril", "10 mg", "1 tablet daily"]),
      ],
      [
        h("Medications (continued)"),
        t(["Medicine", "Dose", "How to take"], ["glipizide", "5 mg", "1 tablet before breakfast"]),
      ],
    ],
    head: ["Fake Hospital"],
    foot: "Pia",
    sure: [],
  },
  {
    id: "6-11 stop heading table with repeated header after subheading note",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("STOP TAKING"),
        p("Your doctor wants you to stop these."),
        t(
          ["Medicine", "Dose", "Why"],
          ["lisinopril", "10 mg", "Kidney function"],
          ["glipizide", "5 mg", "Low sugars"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-12 lead sentence",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medicines"),
        p("Do not take the following medicines:"),
        t(
          ["Medicine", "Dose", "Directions"],
          ["lisinopril", "10 mg", "1 tablet daily"],
          ["glipizide", "5 mg", "1 tablet daily"],
        ),
        p("Keep taking the following medicines:"),
        t(["Medicine", "Dose", "Directions"], ["losartan", "50 mg", "1 tablet daily"]),
      ],
    ],
    sure: ["home · continue · Losartan · 50 mg · 1 tablet daily"],
  },
  {
    id: "6-13 lead sentence lines",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medicines"),
        p(
          "Please do not take any of the medicines below until we call you:",
          "lisinopril 10 mg tablet - 1 tablet daily",
          "glipizide 5 mg tablet - 1 tablet daily",
          "These are the medicines you should keep taking:",
          "losartan 50 mg tablet - 1 tablet daily",
          "rosuvastatin 10 mg tablet - 1 tablet daily",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-14 post sentence",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medicines"),
        p(
          "losartan 50 mg tablet - 1 tablet daily",
          "rosuvastatin 10 mg tablet - 1 tablet daily",
          "warfarin 5 mg tablet - 1 tablet daily",
        ),
        h("Before your procedure"),
        p(
          "Stop your blood thinner 5 days before your colonoscopy.",
          "Hold warfarin for 5 days before the procedure.",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "6-15 kinds",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medicines"),
        p("losartan 50 mg tablet - 1 tablet daily", "ibuprofen 600 mg tablet - 1 tablet three times daily"),
        h("Important"),
        p("Your kidneys were injured. Stop all NSAIDs and your blood pressure pill until you see Dr. Test."),
      ],
    ],
    sure: [],
  },
  {
    id: "7-01 ES alta",
    pages: [
      [
        title("Informe de alta hospitalaria"),
        p("Paciente: Pia Ficticia", "Fecha de ingreso: 03/12/2026", "Fecha de alta: 08/12/2026"),
        h("Medicación habitual"),
        p("losartan 50 mg, 1 comprimido cada 24 horas", "ibuprofen 600 mg, 1 comprimido cada 8 horas"),
        h("Tratamiento al alta"),
        p("amlodipine 5 mg, 1 comprimido cada 24 horas", "metformin 850 mg, 1 comprimido cada 12 horas"),
      ],
    ],
    sure: [
      "home · Amlodipine · 5 mg · 1 comprimido cada 24 horas",
      "home · Metformin · 850 mg · 1 comprimido cada 12 horas",
    ],
  },
  {
    id: "7-02 ES admin day-first",
    pages: [
      [
        title("Informe de alta hospitalaria"),
        p("Paciente: Pia Ficticia", "Fecha de ingreso: 03/12/2026", "Fecha de alta: 08/12/2026"),
        h("Medicamentos administrados durante la hospitalización"),
        t(
          ["Medicamento", "Dosis", "Vía", "Fecha y hora"],
          ["ceftriaxone", "1 g", "IV", "03/12/2026 21:00"],
          ["enoxaparin", "40 mg", "SC", "05/12/2026 21:00"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "7-03 ES tabla suspendido",
    pages: [
      [
        title("Hoja de egreso hospitalario"),
        p("Fecha de ingreso: 14/12/2026", "Fecha de egreso: 19/12/2026"),
        h("Medicamentos"),
        t(
          ["Medicamento", "Dosis", "Indicaciones", "Comentario"],
          ["losartan", "50 mg", "1 tableta al día", "Ya no la tome"],
          ["amlodipine", "5 mg", "1 tableta al día", "Empezar mañana"],
          ["warfarin", "5 mg", "1 tableta al día", "Hasta nueva orden no tomar"],
          ["furosemide", "40 mg", "1 tableta al día", "Descansar una semana"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "7-04 ES mar",
    pages: [
      [
        title("Resumen de traslado"),
        p("Fecha de ingreso: 14/12/2026", "Fecha de egreso: 19/12/2026"),
        h("Medicamentos administrados"),
        t(
          ["Medicamento", "Dosis", "Hora", "Estado"],
          ["furosemide", "40 mg", "18/12/2026 09:00", "Administrado"],
          ["heparin", "5,000 unidades", "18/12/2026 14:00", "Rechazado"],
          ["trazodone", "50 mg", "18/12/2026 22:00", "Pendiente"],
          ["metoprolol tartrate", "25 mg", "18/12/2026 21:00", "Omitida"],
          ["famotidine", "20 mg", "18/12/2026 20:00", "Paciente ausente"],
        ),
      ],
    ],
    sure: ["given · Furosemide · 40 mg · 2026-12-18T09:00"],
  },
  {
    id: "7-05 ES urgencias",
    pages: [
      [
        title("Instrucciones de alta"),
        p("Fecha de la visita: 19/12/2026"),
        h("Lo que le dimos hoy"),
        p(
          "ketorolac 30 mg IV a las 2:15 PM",
          "acetaminophen 1 g por boca a las 2:20 PM; puede repetir a las 8:20 PM",
        ),
      ],
    ],
    sure: ["given · Ketorolac · 30 mg · 2026-12-19T14:15", "given · Acetaminophen · 1 g · 2026-12-19T14:20"],
  },
  {
    id: "7-06 ES suspendidos head",
    pages: [
      [
        title("Instrucciones de alta"),
        p("Fecha de ingreso: 14/12/2026", "Fecha de alta: 19/12/2026"),
        h("Medicamentos anteriores"),
        p("losartan 50 mg, 1 tableta al día", "glipizide 5 mg, 1 tableta al día"),
        h("Medicamentos al alta"),
        p("amlodipine 5 mg, 1 tableta al día", "rosuvastatin 10 mg, 1 tableta al día"),
      ],
    ],
    sure: ["home · Amlodipine · 5 mg · 1 tableta al día", "home · Rosuvastatin · 10 mg · 1 tableta al día"],
  },
  {
    id: "7-07 course sentences",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Hospital Course"),
        p(
          "Lisinopril was not restarted because of kidney injury. Ibuprofen should be avoided.",
          "Home glipizide was replaced by insulin glargine.",
        ),
        h("Discharge Medications"),
        p(
          "insulin glargine 100 units/mL - inject 10 units at bedtime",
          "atorvastatin 40 mg tablet - 1 tablet nightly",
        ),
        h("Home Medications"),
        p(
          "lisinopril 20 mg tablet - 1 tablet daily",
          "glipizide 5 mg tablet - 1 tablet daily",
          "ibuprofen 600 mg tablet - 1 tablet three times daily",
        ),
      ],
    ],
    sure: ["home · Atorvastatin · 40 mg · 1 tablet nightly"],
  },
  {
    id: "7-08 mar w/ reason col unknown",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Administered"),
        t(
          ["Medication", "Dose", "Time", "Reason"],
          ["oxycodone", "5 mg", "12/18/2026 2100", "Pain 6/10"],
          ["heparin", "5,000 units", "12/18/2026 1400", "Bleeding risk, skipped"],
          ["insulin aspart", "0 units", "12/18/2026 1200", "BG 98"],
        ),
      ],
    ],
    sure: ["given · Oxycodone · 5 mg · 2026-12-18T21:00"],
  },
  {
    id: "7-09 patch removed",
    pages: [
      [
        title("Transfer Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Administered"),
        p(
          "lidocaine 5% patch applied 12/18/2026 9:00 AM, removed 12/18/2026 9:00 PM",
          "fentanyl 25 mcg/hr patch 12/17/2026 10:00 AM, due for change 12/20/2026 10:00 AM",
          "vancomycin 1 g IV 12/18/2026 9:00 PM, trough drawn 12/18/2026 8:30 PM",
        ),
      ],
    ],
    sure: ["given · Fentanyl · 25 mcg · 2026-12-17T10:00", "given · Vancomycin · 1 g · 2026-12-18T21:00"],
  },
  {
    id: "7-10 ordered/verified",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Given During Your Stay"),
        t(
          ["Medication", "Dose", "Given", "Documented"],
          ["ceftriaxone", "1 g", "12/14/2026 7:10 PM", "12/14/2026 7:32 PM"],
        ),
        p("insulin glargine 10 units given 12/18/2026 9:00 PM; blood sugar 212 at 12/18/2026 8:45 PM"),
      ],
    ],
    sure: ["given · Ceftriaxone · 1 g · 2026-12-14T19:10"],
  },
  {
    id: "7-11 epic list + mar next-dose",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your Medications"),
        t(
          ["Medication", "Morning", "Noon", "Evening", "Bedtime", "Next dose"],
          ["furosemide 40 mg tablet", "1", "", "", "", "12/20 AM"],
          ["carvedilol 6.25 mg tablet", "1", "", "2", "", "12/19 PM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "7-12 half tabs",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your Medications"),
        p(
          "warfarin 5 mg tablet - Take 1/2 tablet (2.5 mg) daily",
          "furosemide 40 mg tablet - Take 1 and 1/2 tablets daily",
          "digoxin 0.125 mg tablet - 1 tablet every other day",
          "levothyroxine 0.05 mg tablet - 1 tablet daily",
        ),
      ],
    ],
    sure: [
      "home · Furosemide · 40 mg · Take 1 and 1/2 tablets daily",
      "home · Digoxin · 0.125 mg · 1 tablet every other day",
      "home · Levothyroxine · 0.05 mg · 1 tablet daily",
    ],
  },
  {
    id: "7-13 kids",
    pages: [
      [
        title("After Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("New Prescriptions"),
        p("amoxicillin 400 mg/5 mL suspension - Give 6 mL by mouth twice daily for 10 days"),
        h("Over the counter"),
        p("ibuprofen 100 mg/5 mL - 5 mL every 6 hours as needed"),
      ],
    ],
    sure: [],
  },
  {
    id: "7-14 sample med list w/ stop note after block",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your Medications"),
        p(
          "lisinopril 10 mg tablet",
          "Take 1 tablet daily",
          "Your doctor wants you off this for now",
          "losartan 50 mg tablet",
          "Take 1 tablet daily",
          "glipizide 5 mg tablet",
          "Take 1 tablet daily",
          "Not to be taken again until your blood sugar is checked",
          "rosuvastatin 10 mg tablet",
          "Take 1 tablet nightly",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "8-01 cerner full",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications"),
        p("What to do with your medicines"),
        t(
          ["Medication", "How Much", "How", "When", "Instructions"],
          ["furosemide (Lasix) 40 mg tablet", "1 tab", "Oral", "Daily", "New"],
          ["lisinopril 10 mg tablet", "1 tab", "Oral", "Daily", "Unchanged"],
          ["naproxen 500 mg tablet", "1 tab", "Oral", "BID", "STOP"],
        ),
      ],
    ],
    sure: [
      "home · new · Furosemide · 40 mg · 1 tab Daily",
      "home · continue · Lisinopril · 10 mg · 1 tab Daily",
    ],
  },
  {
    id: "8-02 given units changed dose",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Given During Your Stay"),
        t(
          ["Date", "Time", "Medication", "Dose"],
          ["12/18/2026", "0800", "insulin aspart", "3 units"],
          ["12/18/2026", "1200", "insulin aspart", "7 units"],
          ["12/18/2026", "1300", "hydromorphone", "0.5 mg"],
          ["12/18/2026", "1500", "hydromorphone", "1 mg"],
        ),
      ],
    ],
    sure: [
      "given · Insulin aspart · 3 units · 2026-12-18T08:00",
      "given · Insulin aspart · 7 units · 2026-12-18T12:00",
      "given · Hydromorphone · 0.5 mg · 2026-12-18T13:00",
      "given · Hydromorphone · 1 mg · 2026-12-18T15:00",
    ],
  },
  {
    id: "8-03 dose w/ prior row amount",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications Given During Your Stay"),
        t(
          ["Medication", "First dose", "Last dose", "Total doses"],
          ["cefepime 2 g IV", "12/14/2026 1900", "12/17/2026 0700", "6"],
        ),
      ],
    ],
    sure: ["given · Cefepime · 2 g · 2026-12-14T19:00 · 2026-12-17T07:00"],
  },
  {
    id: "8-04 not restarted in sentence before",
    pages: [
      [
        title("Discharge Summary"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Discharge Medications"),
        p("lisinopril 20 mg tablet - 1 tablet daily", "glipizide 5 mg tablet - 1 tablet daily"),
        h("Instructions"),
        p(
          "Do not restart lisinopril until your kidney test is repeated.",
          "Glipizide was discontinued because of low sugars.",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "8-05 insulin sliding",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medications"),
        p(
          "insulin lispro 100 units/mL - per scale before meals",
          "Blood sugar 150-199: 2 units",
          "Blood sugar 200-249: 4 units",
          "losartan 50 mg tablet - 1 tablet daily",
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "8-06 same drug new dose replacing in list",
    pages: [
      [
        title("After Visit Summary"),
        p("Visit Date: 12/19/2026"),
        h("Your medications"),
        p("losartan 50 mg tablet - 1 tablet daily"),
        h("Today's changes"),
        p("Losartan: go to 100 mg once a day starting tomorrow"),
      ],
    ],
    sure: [],
  },
  {
    id: "8-07 home meds w/ given at",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Discharge Medications"),
        t(
          ["Medication", "Dose", "Directions", "Given today"],
          ["losartan", "50 mg", "1 tablet daily", "12/19/2026 9:00 AM"],
          ["cephalexin", "500 mg", "1 capsule four times a day", "12/19/2026 8:00 AM"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "8-08 rx start",
    pages: [
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Discharge Medications"),
        t(
          ["Medication", "Dose", "Frequency", "Start", "Stop"],
          ["losartan", "50 mg", "daily", "12/20/2026", ""],
          ["cephalexin", "500 mg", "four times daily", "12/19/2026", "12/26/2026"],
        ),
      ],
    ],
    sure: [],
  },
  {
    id: "8-09 single med day visit",
    pages: [
      [
        title("Visit Summary"),
        p("Visit Date: 12/19/2026 9:00 AM"),
        h("Medicines we gave you"),
        p("ceftriaxone 1 g IM at 9:40 AM", "Observed until 10:10 AM"),
        h("Next visit"),
        p("ceftriaxone 1 g IM 12/20/2026 9:00 AM"),
      ],
    ],
    sure: ["given · Ceftriaxone · 1 g · 2026-12-19T09:40"],
  },
  {
    id: "8-10 dialysis",
    pages: [
      [
        title("Treatment Summary"),
        p("Date of service: 12/19/2026"),
        h("Medications given during dialysis"),
        p("heparin 2,000 units IV 7:05 AM, 1,000 units 9:00 AM", "Next treatment 12/21/2026 7:00 AM"),
      ],
    ],
    sure: [],
  },
];
