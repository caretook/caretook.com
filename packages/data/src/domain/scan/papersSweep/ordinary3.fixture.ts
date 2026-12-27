import type { SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Papers a hospital, a clinic or a pharmacy could print: plain ones.
export const papers = (): SweepPaper[] => [
  [
    "avs-inpatient-full",
    [
      [
        title("After Visit Summary"),
        p(
          "Lavinia Thorne MRN: 60021843",
          "Admitted 12/15/2026 Discharged 12/18/2026",
          "Unit: 6 South Medical Telemetry",
        ),
        h("Why you were in the hospital"),
        p("Your primary diagnosis was: Heart failure"),
        h("Your medications"),
        h("CHANGE how you take these medications"),
        p(
          "furosemide 40 MG tablet",
          "Commonly known as: LASIX",
          "Take 1 tablet (40 mg total) by mouth 2 (two) times a day.",
          "What changed: when to take this",
        ),
        h("CONTINUE taking these medications"),
        p(
          "carvedilol 12.5 MG tablet",
          "Commonly known as: COREG",
          "Take 1 tablet (12.5 mg total) by mouth 2 (two) times a day with meals.",
        ),
        p(
          "spironolactone 25 MG tablet",
          "Commonly known as: ALDACTONE",
          "Take 1 tablet (25 mg total) by mouth daily.",
        ),
        h("STOP taking these medications"),
        p("ibuprofen 200 MG tablet", "Commonly known as: ADVIL"),
      ],
    ],
    [],
    "",
    {
      h: {
        furosemide: "40 mg|Take 1 tablet (40 mg total) by mouth 2 (two) times a day.",
        carvedilol: "12.5 mg|Take 1 tablet (12.5 mg total) by mouth 2 (two) times a day with meals.",
        spironolactone: "25 mg|Take 1 tablet (25 mg total) by mouth daily.",
      },
    },
  ],
  [
    "ed-uti",
    [
      [
        title("Emergency Department After Visit Summary"),
        p("Patient: Coralie Winthrop", "Date of visit: 12/11/2026"),
        h("Diagnosis"),
        p("Urinary tract infection"),
        h("Medications you received"),
        p(
          "ceftriaxone 1 g IV - given 12/11/2026 at 4:35 PM",
          "acetaminophen 975 mg oral - given 12/11/2026 at 4:05 PM",
        ),
        h("Start taking"),
        p("nitrofurantoin 100 mg capsule", "Take 1 capsule by mouth 2 times a day for 5 days."),
      ],
    ],
    [],
    "",
    {
      h: { nitrofurantoin: "100 mg|Take 1 capsule by mouth 2 times a day for 5 days." },
      g: { ceftriaxone: "1 g|2026-12-11T16:35", acetaminophen: "975 mg|2026-12-11T16:05" },
    },
  ],
  [
    "discharge-copd",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Barnabas Eckhart", "Admission Date: 12/08/2026", "Discharge Date: 12/11/2026"),
        h("Medicines to take at home"),
        t(
          ["Medicine", "Strength", "Directions"],
          ["Tiotropium", "18 mcg", "Inhale 1 capsule once a day"],
          ["Albuterol inhaler", "90 mcg", "2 puffs every 4 hours as needed for wheezing"],
          ["Prednisone", "20 mg", "2 tablets once a day for 4 days"],
        ),
        h("Activity"),
        p("Rest between tasks. Use your walker."),
      ],
    ],
    [],
    "",
    {
      h: {
        tiotropium: "18 mcg|Inhale 1 capsule once a day",
        albuterol: "90 mcg|2 puffs every 4 hours as needed for wheezing",
        prednisone: "20 mg|2 tablets once a day for 4 days",
      },
    },
  ],
  [
    "discharge-hip",
    [
      [
        title("Hospital Discharge Instructions"),
        p(
          "Name: Georgiana Pell",
          "Admitted: 12/10/2026",
          "Discharged: 12/14/2026",
          "Surgeon: Dr. Bram Keating",
        ),
        p("You had surgery to repair a broken hip."),
        h("Your Medicines"),
        p(
          "Enoxaparin 40 mg injection: inject under the skin once a day for 28 days",
          "Acetaminophen 500 mg tablet: take 2 tablets by mouth three times a day",
          "Calcium carbonate 500 mg tablet: take 1 tablet by mouth twice a day",
        ),
        h("Wound care"),
        p("Keep the dressing dry. Staples come out on 12/28/2026."),
      ],
    ],
    [],
    "",
    {
      h: {
        enoxaparin: "40 mg|inject under the skin once a day for 28 days",
        acetaminophen: "500 mg|take 2 tablets by mouth three times a day",
        "calcium carbonate": "500 mg|take 1 tablet by mouth twice a day",
      },
    },
  ],
  [
    "mar-hosp-day",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Nehemiah Stroud DOB: 11/4/1944", "Admission date: 12/12/2026", "Date: 12/14/2026"),
        t(
          ["Medication", "Dose", "Route", "Given at"],
          ["Pantoprazole", "40 mg", "IV", "0612"],
          ["Piperacillin-tazobactam", "3.375 g", "IV", "0600, 1405, 2210"],
          ["Enoxaparin", "40 mg", "SubQ", "0905"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        pantoprazole: "40 mg|2026-12-14T06:12",
        "piperacillin and tazobactam": "3.375 g|2026-12-14T06:00 2026-12-14T14:05 2026-12-14T22:10",
        enoxaparin: "40 mg|2026-12-14T09:05",
      },
    },
  ],
  [
    "mar-dated-col",
    [
      [
        title("Medications Given During Your Stay"),
        p("Patient: Cressida Vaughn", "Admission: 12/16/2026 Discharge: 12/19/2026"),
        t(
          ["Medication", "Dose", "Date", "Time"],
          ["Azithromycin IV", "500 mg", "12/16/2026", "6:15 PM"],
          ["Azithromycin IV", "500 mg", "12/17/2026", "6:02 PM"],
          ["Methylprednisolone IV", "125 mg", "12/16/2026", "5:40 PM"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        azithromycin: "500 mg|2026-12-16T18:15 2026-12-17T18:02",
        methylprednisolone: "125 mg|2026-12-16T17:40",
      },
    },
  ],
  [
    "discharge-stroke",
    [
      [
        title("Discharge Instructions: Stroke"),
        p("Patient: Horatio Bellamy", "Date admitted: 12/03/2026", "Date discharged: 12/08/2026"),
        h("Medications"),
        t(
          ["Medication", "Dose", "Frequency", "Next dose due"],
          ["Aspirin", "81 mg", "Once daily", "12/09 morning"],
          ["Clopidogrel", "75 mg", "Once daily", "12/09 morning"],
          ["Atorvastatin", "80 mg", "At bedtime", "Tonight"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        aspirin: ["81 mg|Once daily", "81 mg|81 mg once daily"],
        clopidogrel: ["75 mg|Once daily"],
        atorvastatin: ["80 mg|At bedtime"],
      },
    },
  ],
  [
    "behavioral-inpt",
    [
      [
        title("Inpatient Behavioral Health Discharge Plan"),
        p("Patient: Cassius Orde", "Admit date: 11/30/2026 Discharge date: 12/09/2026"),
        h("Discharge Medications"),
        t(
          ["Medication", "Dose", "Frequency", "Indication"],
          ["Olanzapine", "10 mg", "Nightly", "Mood"],
          ["Escitalopram", "10 mg", "Every morning", "Depression"],
          ["Hydroxyzine", "25 mg", "Every 8 hours as needed", "Anxiety"],
        ),
        h("Crisis"),
        p("Call or text 988 at any time."),
      ],
    ],
    [],
    "",
    {
      h: {
        olanzapine: "10 mg|Nightly",
        escitalopram: "10 mg|Every morning",
        hydroxyzine: "25 mg|Every 8 hours as needed",
      },
    },
  ],
  [
    "clinic-hf-visit",
    [
      [
        title("Clinic Visit Summary"),
        p("Patient: Wilhelmina Frost", "Visit Date: 12/16/2026", "Ridgeline Heart Group"),
        p("BP 118/70 Pulse 64 Weight 172 lb"),
        h("Your current medications"),
        p(
          "bumetanide 1 mg tablet: 1 tablet by mouth twice daily",
          "sacubitril-valsartan 24-26 mg tablet: 1 tablet by mouth twice daily",
          "dapagliflozin 10 mg tablet: 1 tablet by mouth every morning",
          "potassium chloride 10 mEq ER tablet: 2 tablets by mouth daily",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "potassium chloride er": "10 mEq|2 tablets by mouth daily",
        bumetanide: "1 mg|1 tablet by mouth twice daily",
        "sacubitril and valsartan": [
          "24-26 mg|1 tablet by mouth twice daily",
          "24/26 mg|1 tablet by mouth twice daily",
        ],
        dapagliflozin: "10 mg|1 tablet by mouth every morning",
        "potassium chloride": "10 mEq|2 tablets by mouth daily",
      },
    },
  ],
  [
    "nicu-grad",
    [
      [
        title("NICU Discharge Instructions"),
        p(
          "Baby: Boy Fairweather",
          "Born: 11/02/2026 Discharge Date: 12/17/2026",
          "Discharge weight: 2.61 kg",
        ),
        h("Medicines"),
        p("Multivitamin with iron drops: 1 mL by mouth once a day"),
        h("Feeding"),
        p("22 calorie formula, 50 mL every 3 hours"),
      ],
    ],
    [],
    "",
    { h: { multivitamin: "*", "multivitamin with iron": "*" } },
  ],
  [
    "asthma-plan",
    [
      [
        title("Asthma Action Plan"),
        p("Name: Casimir Dunne Date: 12/01/2026", "Little Harbor Pediatrics"),
        h("GREEN ZONE - Doing well"),
        p("Budesonide-formoterol 80/4.5 mcg: 2 puffs every morning and every night"),
        h("YELLOW ZONE - Getting worse"),
        p("Albuterol 90 mcg: 2 to 4 puffs every 4 hours as needed"),
        h("RED ZONE - Emergency"),
        p("Albuterol 90 mcg: 6 puffs now. Call 911."),
      ],
    ],
    [],
    "",
    { h: { "budesonide and formoterol": "80/4.5 mcg|2 puffs every morning and every night" } },
  ],
  [
    "gi-colonoscopy",
    [
      [
        title("Endoscopy Discharge Instructions"),
        p("Patient: Araminta Boyle", "Procedure date: 12/15/2026", "Procedure: Colonoscopy"),
        h("Sedation you received"),
        p("Midazolam 3 mg IV 12/15/2026 9:41 AM", "Fentanyl 75 mcg IV 12/15/2026 9:41 AM"),
        p("Do not drive until tomorrow."),
        h("Medications"),
        p("Resume your usual medicines today."),
      ],
    ],
    [],
    "",
    { g: { midazolam: "3 mg|2026-12-15T09:41", fentanyl: "75 mcg|2026-12-15T09:41" } },
  ],
  [
    "discharge-afib-table",
    [
      [
        title("Discharge Medication List"),
        p("Patient: Leander Croft MRN 4471902", "Admit: 12/11/2026 Discharge: 12/13/2026"),
        t(
          ["Medication Name", "Dose and Route", "How Often", "Status"],
          ["apixaban (Eliquis)", "5 mg by mouth", "2 times daily", "NEW"],
          ["metoprolol succinate (Toprol XL)", "50 mg by mouth", "Once daily", "SAME"],
          ["simvastatin (Zocor)", "20 mg by mouth", "At bedtime", "SAME"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        apixaban: ["5 mg|by mouth 2 times daily", "5 mg|5 mg by mouth 2 times daily"],
        "metoprolol succinate": ["50 mg|by mouth Once daily", "50 mg|50 mg by mouth once daily"],
        simvastatin: ["20 mg|by mouth At bedtime", "20 mg|20 mg by mouth at bedtime"],
      },
    },
  ],
  [
    "ed-migraine-kv",
    [
      [
        title("ED Discharge Summary"),
        p("Patient: Isolde Marrin", "Visit Date: 12/19/2026", "Complaint: Headache"),
        p("Medication: Prochlorperazine", "Dose: 10 mg IV", "Given: 12/19/2026 1:22 PM"),
        p("Medication: Diphenhydramine", "Dose: 25 mg IV", "Given: 12/19/2026 1:20 PM"),
        h("Discharge Prescriptions"),
        p(
          "Medication: Sumatriptan 50 mg tablet",
          "Directions: Take 1 tablet at onset of headache. May repeat once after 2 hours.",
        ),
      ],
    ],
    [],
    "",
    {
      h: { sumatriptan: "50 mg|Take 1 tablet at onset of headache. May repeat once after 2 hours." },
      g: { prochlorperazine: "10 mg|2026-12-19T13:22", diphenhydramine: "25 mg|2026-12-19T13:20" },
    },
  ],
  [
    "pulm-clinic",
    [
      [
        title("After Visit Summary"),
        p("Silas Venn", "12/03/2026 Pulmonary Clinic with Aurelia Nakamura, MD"),
        h("Your Current Medications Are"),
        t(
          ["Medication", "Sig"],
          ["fluticasone-salmeterol (ADVAIR) 250-50 mcg/dose diskus", "Inhale 1 puff 2 times daily."],
          ["montelukast (SINGULAIR) 10 mg tablet", "Take 1 tablet by mouth nightly."],
          ["loratadine (CLARITIN) 10 mg tablet", "Take 1 tablet by mouth daily."],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "fluticasone and salmeterol": [
          "250-50 mcg|Inhale 1 puff 2 times daily.",
          "250-50 mcg/dose|Inhale 1 puff 2 times daily.",
        ],
        montelukast: "10 mg|Take 1 tablet by mouth nightly.",
        loratadine: "10 mg|Take 1 tablet by mouth daily.",
      },
    },
  ],
  [
    "discharge-cellulitis",
    [
      [
        title("Discharge Instructions"),
        p("Patient Name: Dashiell Orme", "Admit Date: 12/14/2026", "Discharge Date: 12/16/2026"),
        h("New medicines"),
        p(
          "Cephalexin 500 mg capsule",
          "Take 1 capsule by mouth four times a day for 7 days",
          "Last dose given: 12/16/2026 8:00 AM",
        ),
        h("Medicines you already take"),
        p("Amlodipine 10 mg tablet", "Take 1 tablet by mouth every day"),
      ],
    ],
    [],
    "",
    {
      h: {
        cephalexin: "500 mg|Take 1 capsule by mouth four times a day for 7 days",
        amlodipine: "10 mg|Take 1 tablet by mouth every day",
      },
      g: { cephalexin: ["|2026-12-16T08:00", "500 mg|2026-12-16T08:00"] },
    },
  ],
  [
    "snf-discharge",
    [
      [
        title("Discharge Medication Instructions"),
        p(
          "Harrowgate Care Center",
          "Resident: Lysander Moffat",
          "Admission Date: 11/20/2026 Discharge Date: 12/15/2026",
        ),
        t(
          ["Medication", "Strength", "Instructions", "Quantity sent"],
          ["Levothyroxine", "100 mcg", "1 tab by mouth daily before breakfast", "14"],
          ["Gabapentin", "100 mg", "2 caps by mouth at bedtime", "28"],
          ["Polyethylene glycol", "17 g", "Mix in 8 oz water and drink daily", "1 bottle"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        levothyroxine: "100 mcg|1 tab by mouth daily before breakfast",
        gabapentin: "100 mg|2 caps by mouth at bedtime",
        "polyethylene glycol": "17 g|Mix in 8 oz water and drink daily",
      },
    },
  ],
  [
    "observation-chest-pain",
    [
      [
        title("Observation Stay Summary"),
        p("Patient: Ophelia Trask", "Arrival: 12/12/2026 Discharged: 12/13/2026", "Reason: Chest pain"),
        h("Medicines given here"),
        t(
          ["Medicine", "Amount", "When"],
          ["Aspirin", "324 mg", "12/12/2026 10:15 PM"],
          ["Nitroglycerin", "0.4 mg", "12/12/2026 10:20 PM"],
          ["Atorvastatin", "40 mg", "12/12/2026 11:50 PM"],
        ),
        h("Medicines at home"),
        p("Aspirin 81 mg - take 1 tablet every day"),
      ],
    ],
    [],
    "",
    {
      h: { aspirin: "81 mg|take 1 tablet every day" },
      g: {
        aspirin: "324 mg|2026-12-12T22:15",
        nitroglycerin: "0.4 mg|2026-12-12T22:20",
        atorvastatin: "40 mg|2026-12-12T23:50",
      },
    },
  ],
  [
    "urology",
    [
      [
        title("Visit Summary"),
        p("Tidewater Urology", "Patient: Percival Stokes", "Visit date: 12/10/2026"),
        h("Medications"),
        p(
          "Tamsulosin 0.4 mg capsule, take 2 capsules by mouth at bedtime",
          "Mirabegron 25 mg tablet, take 1 tablet by mouth daily",
        ),
        h("Follow up"),
        p("Return in 6 weeks for a bladder scan."),
      ],
    ],
    [],
    "",
    {
      h: {
        tamsulosin: "0.4 mg|take 2 capsules by mouth at bedtime",
        mirabegron: "25 mg|take 1 tablet by mouth daily",
      },
    },
  ],
  [
    "pharmacy-md-list",
    [
      [
        title("Medication List"),
        p("Fernley Pharmacy #212", "Patient: Hortensia Vail", "Date printed: 12/18/2026"),
        t(
          ["Medication", "Directions", "Last filled"],
          ["Lisinopril/HCTZ 20-12.5 mg tab", "Take 1 tablet by mouth daily", "12/02/2026"],
          ["Sitagliptin 100 mg tab", "Take 1 tablet by mouth daily", "12/02/2026"],
          ["Pravastatin 40 mg tab", "Take 1 tablet by mouth at bedtime", "11/14/2026"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "lisinopril and hydrochlorothiazide": "20-12.5 mg|Take 1 tablet by mouth daily",
        sitagliptin: "100 mg|Take 1 tablet by mouth daily",
        pravastatin: "40 mg|Take 1 tablet by mouth at bedtime",
      },
    },
  ],
  [
    "ltc-mar-prn",
    [
      [
        title("PRN Medication Administration Record"),
        p("Willow Bend Nursing & Rehabilitation", "Resident: Eudora Finch", "Month/Year: 12/2026"),
        t(
          ["Date/Time", "Medication", "Dose", "Reason", "Result", "Initials"],
          ["12/14/2026 1430", "Acetaminophen", "650 mg", "Knee pain 5/10", "Effective", "KP"],
          ["12/16/2026 0215", "Acetaminophen", "650 mg", "Knee pain 4/10", "Effective", "DW"],
          ["12/17/2026 2200", "Melatonin", "3 mg", "Cannot sleep", "Effective", "DW"],
        ),
      ],
    ],
    [],
    "",
    { g: { acetaminophen: "650 mg|2026-12-14T14:30 2026-12-16T02:15", melatonin: "3 mg|2026-12-17T22:00" } },
  ],
  [
    "discharge-diabetes",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Zebulon Crewe", "Date of admission: 12/05/2026", "Date of discharge: 12/09/2026"),
        h("Take these medicines"),
        t(
          ["Medicine", "How much", "When"],
          ["Insulin glargine", "22 units", "At bedtime"],
          ["Insulin lispro", "6 units", "With each meal"],
          ["Metformin 1000 mg", "1 tablet", "Twice a day with food"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        metformin: ["1000 mg|1 tablet twice a day with food"],
        "insulin glargine": ["|22 units at bedtime", "22 units|at bedtime"],
        "insulin lispro": ["|6 units with each meal", "6 units|with each meal"],
      },
    },
  ],
  [
    "workers-comp",
    [
      [
        title("Occupational Health Visit"),
        p("Employee: Rafferty Skeen", "Date: 12/14/2026", "Injury date: 12/13/2026"),
        p("Diagnosis: Lumbar strain"),
        p(
          "Medications dispensed today:",
          "Naproxen 500 mg, take 1 tablet twice a day with food",
          "Cyclobenzaprine 10 mg, take 1 tablet at bedtime",
        ),
        p("Work status: No lifting over 10 pounds until 12/21/2026."),
      ],
    ],
    [],
    "",
    {
      h: {
        naproxen: "500 mg|take 1 tablet twice a day with food",
        cyclobenzaprine: "10 mg|take 1 tablet at bedtime",
      },
    },
  ],
  [
    "school-form",
    [
      [
        title("School Medication Authorization"),
        p("Student: Marnie Ellsworth Grade: 3", "School year 2026-2027"),
        t(
          ["Medication", "Dose", "Time at school"],
          ["Methylphenidate", "10 mg", "12:00 noon"],
          ["Albuterol inhaler 90 mcg", "2 puffs", "As needed before exercise"],
        ),
        p("Parent signature: ____________ Date: ________"),
      ],
    ],
    [],
    "",
    { h: { methylphenidate: "*", albuterol: "*" } },
  ],
  [
    "advance-directive-avs",
    [
      [
        title("After Visit Summary"),
        p("Emmeline Hargrove MRN: 8820310", "12/18/2026 9:00 AM Oakhurst Primary Care"),
        h("Today's visit"),
        p("You saw Dr. Emeka Dunning on Friday December 18, 2026 for: High blood pressure."),
        h("Medications"),
        p(
          "amLODIPine (NORVASC) 2.5 mg tablet Take 1 tablet (2.5 mg total) by mouth daily.",
          "losartan (COZAAR) 100 mg tablet Take 1 tablet (100 mg total) by mouth daily.",
          "aspirin 81 mg EC tablet Take 81 mg by mouth daily.",
        ),
        h("Immunizations Administered on Date of Encounter - 12/18/2026"),
        p("None"),
      ],
    ],
    [],
    "",
    {
      h: {
        "aspirin ec": "81 mg|Take 81 mg by mouth daily.",
        amlodipine: "2.5 mg|Take 1 tablet (2.5 mg total) by mouth daily.",
        losartan: "100 mg|Take 1 tablet (100 mg total) by mouth daily.",
        aspirin: "81 mg|Take 81 mg by mouth daily.",
      },
    },
  ],
];
