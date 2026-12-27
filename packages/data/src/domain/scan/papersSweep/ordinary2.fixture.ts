import type { SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Papers a hospital, a clinic or a pharmacy could print: plain ones.
export const papers = (): SweepPaper[] => [
  [
    "epic-start-continue",
    [
      [
        title("After Visit Summary"),
        p("Rufus Ainslie MRN: 3104428", "Admission 12/12/2026 - 12/16/2026, St. Brannock Hospital"),
        h("What's next"),
        p("DEC 23 Hospital Follow Up with Mirela Stroud, MD 10:20 AM"),
        h("Medication list"),
        h("START taking these medications"),
        p(
          "apixaban 5 mg tablet",
          "Commonly known as: ELIQUIS",
          "Take 1 tablet (5 mg total) by mouth 2 (two) times a day.",
        ),
        h("CONTINUE taking these medications"),
        p(
          "diltiazem 120 mg 24 hr capsule",
          "Commonly known as: CARDIZEM CD",
          "Take 1 capsule (120 mg total) by mouth daily.",
        ),
        p(
          "levothyroxine 88 mcg tablet",
          "Commonly known as: SYNTHROID",
          "Take 1 tablet (88 mcg total) by mouth every morning before breakfast.",
        ),
        h("Where to get your medications"),
        p("These medications were sent to Greenleaf Pharmacy 555-0133", "apixaban 5 mg tablet"),
      ],
    ],
    [],
    "",
    {
      h: {
        apixaban: "5 mg|Take 1 tablet (5 mg total) by mouth 2 (two) times a day.",
        diltiazem: "120 mg|Take 1 capsule (120 mg total) by mouth daily.",
        levothyroxine: "88 mcg|Take 1 tablet (88 mcg total) by mouth every morning before breakfast.",
      },
    },
  ],
  [
    "va-list",
    [
      [
        title("Outpatient Medication List"),
        p("VA Tamarind Valley Health Care", "WOJTOWICZ, ALBERIC", "Printed: 12/10/2026"),
        p("Active Outpatient Medications (including Supplies):"),
        t(
          ["Active Outpatient Medications", "Status"],
          ["1) ALLOPURINOL 300MG TAB TAKE ONE TABLET BY MOUTH EVERY DAY FOR GOUT", "ACTIVE"],
          ["2) CARVEDILOL 12.5MG TAB TAKE ONE TABLET BY MOUTH TWICE A DAY WITH FOOD", "ACTIVE"],
          ["3) SIMVASTATIN 40MG TAB TAKE ONE-HALF TABLET BY MOUTH AT BEDTIME", "ACTIVE"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        allopurinol: "300 mg|TAKE ONE TABLET BY MOUTH EVERY DAY FOR GOUT",
        carvedilol: "12.5 mg|TAKE ONE TABLET BY MOUTH TWICE A DAY WITH FOOD",
        simvastatin: "40 mg|TAKE ONE-HALF TABLET BY MOUTH AT BEDTIME",
      },
    },
  ],
  [
    "snf-orders",
    [
      [
        title("Physician Order Summary"),
        p(
          "Harrowgate Care Center",
          "Resident: Millicent Stroup Admit: 11/28/2026",
          "Order date range: 12/01/2026 - 12/31/2026",
        ),
        t(
          ["Order", "Start Date", "Status"],
          [
            "Donepezil HCl Tablet 10 MG Give 1 tablet by mouth at bedtime for dementia",
            "11/28/2026",
            "Active",
          ],
          [
            "Memantine HCl Tablet 5 MG Give 1 tablet by mouth two times a day for dementia",
            "11/28/2026",
            "Active",
          ],
          ["Senna Tablet 8.6 MG Give 2 tablet by mouth at bedtime for constipation", "11/29/2026", "Active"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        donepezil: "10 mg|Give 1 tablet by mouth at bedtime for dementia",
        memantine: "5 mg|Give 1 tablet by mouth two times a day for dementia",
        senna: "8.6 mg|Give 2 tablet by mouth at bedtime for constipation",
      },
    },
  ],
  [
    "steps-table",
    [
      [
        title("Going Home Medicine Plan"),
        p("Lakemont Community Hospital", "For: Isidore Benn", "Leaving on: 12/20/2026"),
        t(
          ["Medicine", "Why", "How much", "How often"],
          ["Furosemide 20 mg tablet", "Extra fluid", "1 tablet", "Every morning"],
          ["Lisinopril 5 mg tablet", "Heart", "1 tablet", "Every morning"],
          ["Atorvastatin 80 mg tablet", "Cholesterol", "1 tablet", "Every night"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        furosemide: "20 mg|1 tablet every morning",
        lisinopril: "5 mg|1 tablet every morning",
        atorvastatin: "80 mg|1 tablet every night",
      },
    },
  ],
  [
    "pcp-list-bullets",
    [
      [
        title("Visit Summary"),
        p("Oakhurst Primary Care", "Patient: Verity Longstaff", "12/07/2026 9:15 AM with Dr. Emeka Dunning"),
        h("Medications you are taking"),
        p(
          "• Hydrochlorothiazide 25 mg, 1 tablet every morning",
          "• Omeprazole 40 mg, 1 capsule before breakfast",
          "• Gabapentin 300 mg, 1 capsule three times a day",
          "• Vitamin D3 1000 units, 1 capsule daily",
        ),
        h("Next visit"),
        p("3 months"),
      ],
    ],
    [],
    "",
    {
      h: {
        "Vitamin D3": "1000 units|1 capsule daily",
        hydrochlorothiazide: "25 mg|1 tablet every morning",
        omeprazole: "40 mg|1 capsule before breakfast",
        gabapentin: "300 mg|1 capsule three times a day",
        "vitamin d3": "*",
        cholecalciferol: "*",
      },
    },
  ],
  [
    "mar-inpatient-grid",
    [
      [
        title("MAR Summary"),
        p("Pt: HOLLIS, PERPETUA Rm 508", "Date: 12/19/2026"),
        t(
          ["Scheduled medication", "Given", "Nurse"],
          ["metoprolol tartrate 25 mg PO", "0815", "R. Sung RN"],
          ["furosemide 40 mg IV", "0820", "R. Sung RN"],
          ["heparin 5000 units subcut", "0600", "D. Yates RN"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        "metoprolol tartrate": "25 mg|2026-12-19T08:15",
        metoprolol: "25 mg|2026-12-19T08:15",
        furosemide: "40 mg|2026-12-19T08:20",
        heparin: "5000 units|2026-12-19T06:00",
      },
    },
  ],
  [
    "ed-visit-peds",
    [
      [
        title("Emergency Visit Summary"),
        p(
          "Bramblewood Children's Hospital",
          "Patient: Tilly Marchetti, 4 years, 16.8 kg",
          "Arrived 12/13/2026 7:51 PM",
        ),
        h("Reason for visit"),
        p("Croup"),
        h("Medicines given in the ED"),
        p("Dexamethasone 10 mg by mouth at 8:22 PM"),
        h("At home"),
        p("Ibuprofen 100 mg/5 mL: 8 mL by mouth every 6 hours as needed for fever"),
        p("Return if your child has trouble breathing or noisy breathing at rest."),
      ],
    ],
    [],
    "",
    {
      h: { ibuprofen: "100 mg/5 mL|8 mL by mouth every 6 hours as needed for fever" },
      g: { dexamethasone: "10 mg|2026-12-13T20:22" },
    },
  ],
  [
    "ob-postpartum",
    [
      [
        title("Postpartum Discharge"),
        p("Mother: Saoirse Whitcomb", "Delivery: 12/10/2026 Discharge: 12/12/2026"),
        h("Medications"),
        p(
          "Ibuprofen 600 mg by mouth every 6 hours as needed for cramping",
          "Docusate 100 mg by mouth twice a day",
          "Prenatal vitamin 1 tablet by mouth daily",
          "Ferrous sulfate 325 mg by mouth every other day",
        ),
        h("Call your doctor if"),
        p("You soak a pad in an hour, or have a fever of 100.4 or higher."),
      ],
    ],
    [],
    "",
    {
      h: {
        ibuprofen: "600 mg|by mouth every 6 hours as needed for cramping",
        docusate: "100 mg|by mouth twice a day",
        "prenatal vitamin": "*",
        "ferrous sulfate": "325 mg|by mouth every other day",
      },
    },
  ],
  [
    "neuro-seizure",
    [
      [
        title("Neurology Follow-Up"),
        p("Patient: Desmond Farrow DOB 08/22/1971", "Date: 12/02/2026"),
        p(
          "Medications:",
          "Levetiracetam 750 mg tablet, 1 tablet twice daily",
          "Lamotrigine 200 mg tablet, 1 tablet twice daily",
        ),
        p("No seizures since the last visit. No side effects."),
        p("Plan: Continue both. Return in one year."),
      ],
    ],
    [],
    "",
    { h: { levetiracetam: "750 mg|1 tablet twice daily", lamotrigine: "200 mg|1 tablet twice daily" } },
  ],
  [
    "kroger-label-leaflet",
    [
      [
        title("Prescription Information"),
        p(
          "Patient: ALOYSIUS GRANT",
          "Medication: CEPHALEXIN 500 MG CAPSULE",
          "Directions: Take 1 capsule by mouth 4 times daily for 7 days",
          "Quantity: 28",
          "Fill date: 12/09/2026",
        ),
        h("COMMON USES"),
        p("This medicine is a cephalosporin antibiotic used to treat bacterial infections."),
        h("BEFORE USING THIS MEDICINE"),
        p(
          "Tell your doctor if you are allergic to penicillin. Some medicines may interact with this medicine, especially warfarin or metformin.",
        ),
      ],
    ],
    [],
    "",
    { h: { cephalexin: "500 mg|Take 1 capsule by mouth 4 times daily for 7 days" } },
  ],
  [
    "pacu-record",
    [
      [
        title("PACU Medications"),
        p("Patient: Cosima Radley", "Date of surgery: 12/16/2026"),
        t(
          ["Time", "Medication", "Dose", "Route"],
          ["10:42", "fentanyl", "25 mcg", "IV"],
          ["10:55", "fentanyl", "25 mcg", "IV"],
          ["11:20", "ondansetron", "4 mg", "IV"],
          ["12:05", "oxycodone", "5 mg", "PO"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        fentanyl: "25 mcg|2026-12-16T10:42 2026-12-16T10:55",
        ondansetron: "4 mg|2026-12-16T11:20",
        oxycodone: "5 mg|2026-12-16T12:05",
      },
    },
  ],
  [
    "discharge-summary-prose",
    [
      [
        title("DISCHARGE SUMMARY"),
        p(
          "PATIENT NAME: Evander Holt",
          "ADMISSION DATE: 12/01/2026",
          "DISCHARGE DATE: 12/05/2026",
          "ATTENDING: Noor Lindqvist, MD",
        ),
        p(
          "HOSPITAL COURSE: The patient was admitted with an acute exacerbation of COPD. He was treated with intravenous steroids and nebulizers and improved.",
        ),
        p("DISCHARGE MEDICATIONS:"),
        p(
          "1. Tiotropium 18 mcg inhaled once daily.",
          "2. Albuterol 90 mcg inhaler 2 puffs every 4 hours as needed for wheezing.",
          "3. Lisinopril 20 mg by mouth daily.",
        ),
        p("DISPOSITION: Home."),
        p("CONDITION: Stable."),
      ],
    ],
    [],
    "",
    {
      h: {
        tiotropium: "18 mcg|inhaled once daily",
        albuterol: "90 mcg|2 puffs every 4 hours as needed for wheezing",
        lisinopril: "20 mg|by mouth daily",
      },
    },
  ],
  [
    "transplant-schedule",
    [
      [
        title("Transplant Medication Schedule"),
        p("Patient: Winslow Tremaine Date: 12/18/2026"),
        t(
          ["Medicine", "Strength", "8 AM", "8 PM"],
          ["Tacrolimus", "1 mg", "3 capsules", "2 capsules"],
          ["Mycophenolate", "500 mg", "2 tablets", "2 tablets"],
          ["Prednisone", "5 mg", "1 tablet", ""],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        tacrolimus: [
          "1 mg|8 AM 3 capsules 8 PM 2 capsules",
          "1 mg|8 AM: 3 capsules 8 PM: 2 capsules",
          "1 mg|3 capsules 8 AM 2 capsules 8 PM",
        ],
        mycophenolate: ["500 mg|8 AM: 2 tablets 8 PM: 2 tablets", "500 mg|2 tablets 8 AM 2 tablets 8 PM"],
        prednisone: ["5 mg|8 AM: 1 tablet", "5 mg|1 tablet 8 AM"],
      },
    },
  ],
  [
    "derm",
    [
      [
        title("Dermatology Associates of Pinecrest"),
        p("Beatrix Hallam 12/04/2026"),
        p("Treatment plan for eczema"),
        p(
          "Triamcinolone 0.1% cream: apply to arms and legs twice daily for 2 weeks",
          "Cetirizine 10 mg tablet: take 1 tablet at night as needed for itch",
          "Use a thick moisturizer after bathing.",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        triamcinolone: "0.1%|apply to arms and legs twice daily for 2 weeks",
        cetirizine: "10 mg|take 1 tablet at night as needed for itch",
      },
    },
  ],
  [
    "dialysis",
    [
      [
        title("Dialysis Treatment Record"),
        p("Copperfield Kidney Center", "Patient: Rosamund Eccles", "Treatment date: 12/15/2026"),
        t(
          ["Medication", "Dose", "Route", "Time", "Staff"],
          ["Heparin", "2000 units", "IV", "6:10 AM", "J. Orr"],
          ["Epoetin alfa", "4000 units", "IV", "9:30 AM", "J. Orr"],
        ),
        p("Pre weight 71.2 kg Post weight 68.9 kg"),
      ],
    ],
    [],
    "",
    { g: { heparin: "2000 units|2026-12-15T06:10", "epoetin alfa": "4000 units|2026-12-15T09:30" } },
  ],
  [
    "cerner-reconciled",
    [
      [
        title("Discharge Medication Reconciliation"),
        p("Patient: Fitzgerald Amory", "Discharge: 12/11/2026"),
        t(
          ["Medication", "Instructions", "Status"],
          ["amiodarone 200 mg oral tablet", "200 mg = 1 tab, Oral, Daily", "Continue"],
          [
            "metoprolol succinate 25 mg oral tablet, extended release",
            "25 mg = 1 tab, Oral, Daily",
            "Continue",
          ],
          ["rivaroxaban 20 mg oral tablet", "20 mg = 1 tab, Oral, Daily with supper", "New"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        amiodarone: "200 mg|200 mg = 1 tab, Oral, Daily",
        "metoprolol succinate": "25 mg|25 mg = 1 tab, Oral, Daily",
        rivaroxaban: "20 mg|20 mg = 1 tab, Oral, Daily with supper",
      },
    },
  ],
  [
    "assisted-living-mar",
    [
      [
        title("Medication Assistance Record"),
        p("Maple Court Assisted Living", "Resident: Lettice Vane Apt 9", "Month: December 2026"),
        t(
          ["Medication", "Time", "17", "18", "19"],
          ["Amlodipine 5 mg 1 tab by mouth daily", "8 AM", "JB", "JB", "LC"],
          ["Quetiapine 25 mg 1 tab by mouth at bedtime", "8 PM", "LC", "LC", "JB"],
        ),
      ],
    ],
    [],
    "",
    {
      h: { amlodipine: "5 mg|1 tab by mouth daily", quetiapine: "25 mg|1 tab by mouth at bedtime" },
      g: {
        amlodipine: "5 mg|2026-12-17T08:00 2026-12-18T08:00 2026-12-19T08:00",
        quetiapine: "25 mg|2026-12-17T20:00 2026-12-18T20:00 2026-12-19T20:00",
      },
    },
  ],
  [
    "free-clinic-hand",
    [
      [
        title("Riverbend Free Clinic"),
        p("Name: Osvaldo Tolliver Date: 12/5/26"),
        p("Your medicines:"),
        p("Metformin 500 mg - 1 tablet 2 times a day with food"),
        p("Lisinopril 10 mg - 1 tablet every morning"),
        p("Come back in 4 weeks. Bring your bottles."),
      ],
    ],
    [],
    "",
    {
      h: { metformin: "500 mg|1 tablet 2 times a day with food", lisinopril: "10 mg|1 tablet every morning" },
    },
  ],
  [
    "mychart-print",
    [
      [
        title("MyChart - Medications"),
        p("Name: Ingrid Solberg | DOB: 1/30/1966 | PCP: Tamsin Quillfeather, DO"),
        p("Current Medications"),
        p(
          "losartan 25 mg tablet",
          "Commonly known as: COZAAR",
          "Take 1 tablet by mouth daily",
          "Prescription Details",
          "Prescribed May 4, 2026",
          "Approved by Tamsin Quillfeather, DO",
          "Quantity 90 tablet Day supply 90",
        ),
        p(
          "rosuvastatin 5 mg tablet",
          "Commonly known as: CRESTOR",
          "Take 1 tablet by mouth nightly",
          "Prescription Details",
          "Prescribed May 4, 2026",
          "Approved by Tamsin Quillfeather, DO",
          "Quantity 90 tablet Day supply 90",
        ),
      ],
    ],
    [],
    "MyChart licensed from a software company",
    {
      h: {
        losartan: "25 mg|Take 1 tablet by mouth daily",
        rosuvastatin: "5 mg|Take 1 tablet by mouth nightly",
      },
    },
  ],
  [
    "ortho-knee",
    [
      [
        title("Total Knee Replacement: Going Home"),
        p("Patient: Merrick Sloane", "Surgery 12/14/2026 Home 12/15/2026"),
        t(
          ["Medication", "Purpose", "Instructions"],
          ["Aspirin 81 mg", "Prevent blood clots", "Take 1 tablet twice a day for 6 weeks"],
          ["Acetaminophen 500 mg", "Pain", "Take 2 tablets every 8 hours"],
          ["Meloxicam 15 mg", "Pain and swelling", "Take 1 tablet once a day"],
          ["Oxycodone 5 mg", "Severe pain", "Take 1 tablet every 4 to 6 hours only if needed"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        aspirin: "81 mg|Take 1 tablet twice a day for 6 weeks",
        acetaminophen: "500 mg|Take 2 tablets every 8 hours",
        meloxicam: "15 mg|Take 1 tablet once a day",
        oxycodone: "5 mg|Take 1 tablet every 4 to 6 hours only if needed",
      },
    },
  ],
  [
    "endocrine",
    [
      [
        title("Diabetes Care Visit"),
        p("Patient: Philomena Garrick", "12/01/2026", "A1c today: 7.4%"),
        h("Diabetes medicines"),
        p(
          "Insulin glargine 100 units/mL - inject 18 units under the skin at bedtime",
          "Empagliflozin 25 mg - 1 tablet every morning",
        ),
        h("Other medicines"),
        p("Levothyroxine 112 mcg - 1 tablet every morning on an empty stomach"),
      ],
    ],
    [],
    "",
    {
      h: {
        "insulin glargine": "100 units/mL|inject 18 units under the skin at bedtime",
        empagliflozin: "25 mg|1 tablet every morning",
        levothyroxine: "112 mcg|1 tablet every morning on an empty stomach",
      },
    },
  ],
  [
    "mail-order",
    [
      [
        title("Prescription Order Summary"),
        p("ParcelRx Home Delivery", "Ship date: December 6, 2026", "Member: Augustin Pell"),
        t(
          ["Medication", "Rx Number", "Quantity", "Your cost"],
          ["PANTOPRAZOLE SOD DR 40 MG TAB", "6620019", "90", "$10.00"],
          ["TAMSULOSIN HCL 0.4 MG CAP", "6620020", "90", "$10.00"],
        ),
      ],
    ],
    [],
    "",
    { h: { pantoprazole: "40 mg|", tamsulosin: "0.4 mg|" } },
  ],
  [
    "rehab-transfer",
    [
      [
        title("Inter-Facility Transfer Form"),
        p(
          "From: St. Brannock Hospital To: Willow Bend Nursing & Rehabilitation",
          "Patient: Eudora Finch DOB 06/30/1938",
          "Transfer date: 12/13/2026",
        ),
        h("Current medications"),
        t(
          ["Medication", "Dose / Route / Frequency", "Last given"],
          ["Apixaban", "5 mg PO BID", "12/13/2026 0830"],
          ["Mirtazapine", "15 mg PO QHS", "12/12/2026 2110"],
          ["Levothyroxine", "50 mcg PO daily", "12/13/2026 0600"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        apixaban: ["5 mg|5 mg PO BID", "5 mg|PO BID"],
        mirtazapine: ["15 mg|15 mg PO QHS", "15 mg|PO QHS"],
        levothyroxine: ["50 mcg|50 mcg PO daily", "50 mcg|PO daily"],
      },
      g: {
        apixaban: "5 mg|2026-12-13T08:30",
        mirtazapine: "15 mg|2026-12-12T21:10",
        levothyroxine: "50 mcg|2026-12-13T06:00",
      },
    },
  ],
  [
    "cancer-center",
    [
      [
        title("Oncology Clinic Visit"),
        p("Marigold Cancer Institute", "Patient: Theodora Lisle", "December 17, 2026"),
        h("Home medication list"),
        t(
          ["Medication", "Sig"],
          ["Letrozole 2.5 mg tablet", "Take 1 tablet by mouth once daily"],
          ["Ondansetron 8 mg tablet", "Take 1 tablet by mouth every 8 hours as needed for nausea"],
          ["Prochlorperazine 10 mg tablet", "Take 1 tablet by mouth every 6 hours as needed for nausea"],
        ),
        p("Next treatment: 01/07/2027"),
      ],
    ],
    [],
    "",
    {
      h: {
        letrozole: "2.5 mg|Take 1 tablet by mouth once daily",
        ondansetron: "8 mg|Take 1 tablet by mouth every 8 hours as needed for nausea",
        prochlorperazine: "10 mg|Take 1 tablet by mouth every 6 hours as needed for nausea",
      },
    },
  ],
  [
    "spanish-simple",
    [
      [
        title("Instrucciones de alta"),
        p("Paciente: Remedios Quintanar", "Fecha de alta: 12/14/2026"),
        h("Sus medicamentos"),
        t(
          ["Medicamento", "Dosis", "Cómo tomarlo"],
          ["Metformina", "500 mg", "1 tableta dos veces al día con comida"],
          ["Lisinopril", "10 mg", "1 tableta cada mañana"],
          ["Atorvastatina", "20 mg", "1 tableta al acostarse"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        metformina: "*",
        metformin: "500 mg|1 tableta dos veces al día con comida",
        lisinopril: "10 mg|1 tableta cada mañana",
        atorvastatina: "*",
        atorvastatin: "20 mg|1 tableta al acostarse",
      },
    },
  ],
];
