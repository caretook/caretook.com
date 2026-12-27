import type { SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Papers a hospital, a clinic or a pharmacy could print: plain ones.
export const papers = (): SweepPaper[] => [
  [
    "epic-avs-am-pm",
    [
      [
        title("After Visit Summary"),
        p(
          "Ottoline Brandt MRN: 20381177",
          "12/9/2026 - 12/13/2026 Cedar Hollow Medical Center 4 West 555-0142",
        ),
        h("Instructions"),
        p("Weigh yourself every morning. Call if you gain more than 3 pounds in a day."),
        h("Your medication list"),
        h("CONTINUE taking these medications"),
        t(
          ["", "Morning", "Noon", "Evening", "Bedtime"],
          [
            "amLODIPine 5 MG tablet\nCommonly known as: NORVASC\nTake 1 tablet (5 mg total) by mouth daily.",
            "1 tablet",
            "",
            "",
            "",
          ],
          [
            "atorvastatin 40 MG tablet\nCommonly known as: LIPITOR\nTake 1 tablet (40 mg total) by mouth nightly.",
            "",
            "",
            "",
            "1 tablet",
          ],
        ),
      ],
    ],
    ["Ottoline Brandt (MRN: 20381177)"],
    "Page 1 of 1 Printed by Dell Moreau, RN 12/13/2026 11:02 AM",
    {
      h: {
        amlodipine: "5 mg|Take 1 tablet (5 mg total) by mouth daily.",
        atorvastatin: "40 mg|Take 1 tablet (40 mg total) by mouth nightly.",
      },
    },
  ],
  [
    "epic-avs-lines",
    [
      [
        title("After Visit Summary"),
        p(
          "Cornelius Whitlow",
          "Date of visit: 12/11/2026",
          "Provider: Anneke Straub, MD",
          "Department: Larkspur Internal Medicine",
        ),
        h("Your Medication List"),
        p("as of December 11, 2026 3:42 PM"),
        p(
          "lisinopriL 20 MG tablet",
          "Commonly known as: ZESTRIL",
          "Take 1 tablet (20 mg total) by mouth daily.",
        ),
        p(
          "metFORMIN 500 MG tablet",
          "Commonly known as: GLUCOPHAGE",
          "Take 1 tablet (500 mg total) by mouth 2 (two) times a day with meals.",
        ),
        p(
          "sertraline 50 MG tablet",
          "Commonly known as: ZOLOFT",
          "Take 1 tablet (50 mg total) by mouth daily.",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        lisinopril: "20 mg|Take 1 tablet (20 mg total) by mouth daily.",
        metformin: "500 mg|Take 1 tablet (500 mg total) by mouth 2 (two) times a day with meals.",
        sertraline: "50 mg|Take 1 tablet (50 mg total) by mouth daily.",
      },
    },
  ],
  [
    "cerner-discharge",
    [
      [
        title("Patient Discharge Instructions"),
        p(
          "Name: Hyacinth Dorrance",
          "MRN: 5510328 FIN: 88120447",
          "Admit Date: 12/02/2026 Discharge Date: 12/06/2026",
          "Discharge Diagnosis: Community acquired pneumonia",
        ),
        h("Medications"),
        p("New Medications"),
        p("cefuroxime 500 mg oral tablet 1 Tabs Oral (given by mouth) 2 times a day for 5 Days. Refills: 0."),
        p("Medications That Have Not Changed"),
        p(
          "levothyroxine 75 mcg (0.075 mg) oral tablet 1 Tabs Oral (given by mouth) once a day (in the morning).",
        ),
        p("omeprazole 20 mg oral delayed release capsule 1 Capsules Oral (given by mouth) once a day."),
      ],
    ],
    [],
    "",
    {
      h: {
        cefuroxime: "*",
        levothyroxine: "75 mcg|1 Tabs Oral (given by mouth) once a day (in the morning).",
        omeprazole: "20 mg|1 Capsules Oral (given by mouth) once a day.",
      },
    },
  ],
  [
    "meditech-list",
    [
      [
        title("DISCHARGE MEDICATION LIST"),
        p(
          "PATIENT: BIRCHALL,LEOPOLD",
          "ACCT #: V00091827364 UNIT #: M000448120",
          "LOC: 3S ROOM: 312-B",
          "DISCHARGE DATE: 12/08/26",
        ),
        t(
          ["Medication", "Dose", "Route", "Frequency", "Reason"],
          ["LOSARTAN", "50 MG", "PO", "DAILY", "BLOOD PRESSURE"],
          ["CARVEDILOL", "6.25 MG", "PO", "BID", "HEART"],
          ["FUROSEMIDE", "40 MG", "PO", "DAILY", "FLUID"],
          ["POTASSIUM CHLORIDE", "20 MEQ", "PO", "DAILY", "POTASSIUM"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        losartan: ["50 mg|PO DAILY", "50 mg|50 mg PO daily"],
        carvedilol: ["6.25 mg|PO BID", "6.25 mg|6.25 mg PO BID"],
        furosemide: ["40 mg|PO DAILY", "40mg|40 mg PO daily"],
        "potassium chloride": ["20 mEq|PO DAILY", "20 mEq|20 mEq PO daily"],
      },
    },
  ],
  [
    "cvs-receipt",
    [
      [
        title("CVS pharmacy"),
        p("1180 Tamarack Rd, Millbrook Falls, OH 555-0119", "RX: 1482093 STORE: 04417"),
        p("WINIFRED ASTLEY", "12/16/2026"),
        p(
          "AMOXICILLIN 500 MG CAPSULE",
          "TAKE 1 CAPSULE BY MOUTH 3 TIMES A DAY FOR 10 DAYS",
          "QTY: 30 REFILLS: 0",
          "PRESCRIBER: K. OYELARAN",
        ),
        p("YOU SAVED $42.10", "AMOUNT DUE $4.00"),
      ],
    ],
    [],
    "",
    { h: { amoxicillin: "500 mg|TAKE 1 CAPSULE BY MOUTH 3 TIMES A DAY FOR 10 DAYS" } },
  ],
  [
    "pharmacy-chain-list",
    [
      [
        title("Greenleaf Drugstore"),
        p("Prescription Profile for Barnaby Kestrel", "From 01/01/2026 to 12/18/2026"),
        t(
          ["Date Filled", "Rx #", "Drug Name", "Qty", "Directions"],
          [
            "12/02/2026",
            "0871142-05512",
            "Tamsulosin 0.4mg Capsules",
            "30",
            "TAKE 1 CAPSULE BY MOUTH EVERY NIGHT AT BEDTIME",
          ],
          ["11/20/2026", "0868820-05512", "Finasteride 5mg Tablets", "90", "TAKE 1 TABLET BY MOUTH DAILY"],
        ),
      ],
    ],
    [],
    "This is not a bill",
    {
      h: {
        tamsulosin: "0.4 mg|TAKE 1 CAPSULE BY MOUTH EVERY NIGHT AT BEDTIME",
        finasteride: "5 mg|TAKE 1 TABLET BY MOUTH DAILY",
      },
    },
  ],
  [
    "athena-visit",
    [
      [
        title("Patient Care Summary for Rosalind Tetlow"),
        p("Encounter Date: 12/15/2026", "Birchwater Family Practice"),
        h("Medications"),
        h("Current Medications"),
        t(
          ["Name", "Date", "Sig", "Note"],
          ["escitalopram 10 mg tablet", "06/11/2026", "Take 1 tablet every day by oral route.", ""],
          [
            "montelukast 10 mg tablet",
            "03/02/2026",
            "Take 1 tablet every day by oral route in the evening.",
            "",
          ],
          ["cetirizine 10 mg tablet", "03/02/2026", "Take 1 tablet every day by oral route as needed.", ""],
        ),
        h("Vitals"),
        t(["Height", "Weight", "BMI", "Blood Pressure"], ["64 in", "151 lbs", "25.9", "122/78 mmHg"]),
      ],
    ],
    [],
    "",
    {
      h: {
        escitalopram: "10 mg|Take 1 tablet every day by oral route.",
        montelukast: "10 mg|Take 1 tablet every day by oral route in the evening.",
        cetirizine: "10 mg|Take 1 tablet every day by oral route as needed.",
      },
    },
  ],
  [
    "ecw-progress",
    [
      [
        title("Fennimore Medical Associates"),
        p(
          "Patient: Tobias Quill DOB: 07/19/1958 Age: 68 Y Sex: Male",
          "Provider: Ines Calloway, NP",
          "Date: 12/10/2026",
        ),
        h("Subjective:"),
        p("Chief Complaints: 1. Follow up blood pressure."),
        p(
          "Medication: Taking Amlodipine Besylate 10 MG Tablet 1 tablet Orally Once a day",
          "Taking Losartan Potassium 100 MG Tablet 1 tablet Orally Once a day",
          "Taking Aspirin 81 MG Tablet Delayed Release 1 tablet Orally Once a day",
        ),
        h("Objective:"),
        p("Vitals: BP 134/82, HR 70, Wt 198 lbs"),
      ],
    ],
    [],
    "",
    {
      h: {
        amlodipine: "10 mg|1 tablet Orally Once a day",
        losartan: "100 mg|1 tablet Orally Once a day",
        aspirin: "81 mg|1 tablet Orally Once a day",
      },
    },
  ],
  [
    "snf-mar-simple",
    [
      [
        title("Medication Administration Record"),
        p("Willow Bend Nursing & Rehabilitation", "Resident: Eudora Finch Room 114A", "December 2026"),
        t(
          ["Medication", "Date", "Time", "Initials"],
          ["Ceftriaxone 1 g IM", "12/14/2026", "0900", "KP"],
          ["Ceftriaxone 1 g IM", "12/15/2026", "0910", "KP"],
          ["Ceftriaxone 1 g IM", "12/16/2026", "0855", "TM"],
        ),
      ],
    ],
    [],
    "",
    { g: { ceftriaxone: "1 g|2026-12-14T09:00 2026-12-15T09:10 2026-12-16T08:55" } },
  ],
  [
    "ed-given",
    [
      [
        title("Emergency Department Discharge Instructions"),
        p(
          "Patient: Lucian Abernathy",
          "Date of Visit: 12/17/2026",
          "You were seen by: Priya Vandermolen, PA-C",
        ),
        h("Diagnosis"),
        p("Kidney stone"),
        h("Medications given to you today"),
        t(
          ["Medication", "Dose", "Route", "Time given"],
          ["ketorolac", "15 mg", "IV", "12/17/2026 2:14 PM"],
          ["ondansetron", "4 mg", "IV", "12/17/2026 2:12 PM"],
        ),
        h("New prescriptions"),
        p(
          "tamsulosin 0.4 mg capsule - take 1 capsule by mouth at bedtime for 14 days",
          "ibuprofen 600 mg tablet - take 1 tablet by mouth every 6 hours with food as needed for pain",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        tamsulosin: "0.4 mg|take 1 capsule by mouth at bedtime for 14 days",
        ibuprofen: "600 mg|take 1 tablet by mouth every 6 hours with food as needed for pain",
      },
      g: { ketorolac: "15 mg|2026-12-17T14:14", ondansetron: "4 mg|2026-12-17T14:12" },
    },
  ],
  [
    "urgent-care",
    [
      [
        title("BriskWell Urgent Care"),
        p("Visit Summary", "Patient: Delphine Marsh DOB 02/03/1990", "Visit: 12/12/2026 6:20 PM"),
        p("Diagnosis: Acute bacterial sinusitis"),
        h("Prescriptions"),
        p(
          "1. Amoxicillin-clavulanate 875-125 mg tablet",
          "Take 1 tablet by mouth twice daily for 7 days",
          "Dispense: 14 Refills: 0",
        ),
        p(
          "2. Fluticasone 50 mcg nasal spray",
          "2 sprays in each nostril once daily",
          "Dispense: 1 bottle Refills: 1",
        ),
        h("Follow up"),
        p("See your primary care doctor if not better in 3 days."),
      ],
    ],
    [],
    "",
    { h: { "amoxicillin and clavulanate": "*", fluticasone: "50 mcg|2 sprays in each nostril once daily" } },
  ],
  [
    "peds-ear",
    [
      [
        title("Little Harbor Pediatrics"),
        p("After Visit Summary", "Child: Juniper Hale DOB: 5/6/2023 Weight: 14.2 kg", "Date: 12/14/2026"),
        h("What we found"),
        p("Right ear infection"),
        h("Medicine to give"),
        p("Amoxicillin 400 mg/5 mL suspension", "Give 7.5 mL by mouth twice a day for 10 days"),
        h("For fever or pain"),
        p("Acetaminophen 160 mg/5 mL suspension", "Give 6 mL by mouth every 6 hours as needed"),
      ],
    ],
    [],
    "",
    {
      h: {
        amoxicillin: "400 mg/5 mL|Give 7.5 mL by mouth twice a day for 10 days",
        acetaminophen: "160 mg/5 mL|Give 6 mL by mouth every 6 hours as needed",
      },
    },
  ],
  [
    "dental-extraction",
    [
      [
        title("Post-Operative Instructions"),
        p("Marlowe Oral Surgery", "Patient: Quentin Ashby", "Date: 12/18/2026"),
        p("Bite on gauze for 45 minutes. No straws for 5 days."),
        h("Your prescriptions"),
        p("Ibuprofen 600 mg: 1 tablet every 6 hours for 3 days"),
        p("Amoxicillin 500 mg: 1 capsule every 8 hours until gone"),
        p("Chlorhexidine 0.12% rinse: swish 15 mL for 30 seconds twice daily"),
      ],
    ],
    [],
    "",
    {
      h: {
        ibuprofen: "600 mg|1 tablet every 6 hours for 3 days",
        amoxicillin: "500 mg|1 capsule every 8 hours until gone",
        chlorhexidine: "0.12%|swish 15 mL for 30 seconds twice daily",
      },
    },
  ],
  [
    "home-health-list",
    [
      [
        title("Home Health Medication Profile"),
        p("Agency: Bluestem Home Care", "Patient: Ambrose Tilley SOC Date: 12/07/2026"),
        t(
          ["Medication", "Dose", "Frequency", "Route", "New/Changed"],
          ["Metoprolol tartrate", "25 mg", "Twice daily", "Oral", ""],
          ["Apixaban", "5 mg", "Twice daily", "Oral", ""],
          ["Docusate", "100 mg", "Twice daily", "Oral", ""],
          ["Acetaminophen", "500 mg", "Every 6 hours as needed for pain", "Oral", ""],
        ),
        p("Reviewed with patient and caregiver by: Faye Ruston, RN 12/07/2026"),
      ],
    ],
    [],
    "",
    { h: { "metoprolol tartrate": "*", metoprolol: "*", apixaban: "*", docusate: "*", acetaminophen: "*" } },
  ],
  [
    "hospice-comfort",
    [
      [
        title("Comfort Kit Medications"),
        p("Stillwater Hospice 24 hour line: 555-0177", "Patient: Philippa Rourke"),
        t(
          ["Medicine", "Use for", "How to give"],
          [
            "Morphine 20 mg/mL liquid",
            "Pain or shortness of breath",
            "0.25 mL under the tongue every 4 hours as needed",
          ],
          ["Lorazepam 0.5 mg tablet", "Anxiety", "1 tablet under the tongue every 4 hours as needed"],
          [
            "Haloperidol 2 mg/mL liquid",
            "Nausea or restlessness",
            "0.25 mL under the tongue every 6 hours as needed",
          ],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        morphine: "20 mg/mL|0.25 mL under the tongue every 4 hours as needed",
        lorazepam: "0.5 mg|1 tablet under the tongue every 4 hours as needed",
        haloperidol: "2 mg/mL|0.25 mL under the tongue every 6 hours as needed",
      },
    },
  ],
  [
    "wallet-list",
    [
      [
        title("My Medicines"),
        p("Name: Gideon Pascoe", "Allergies: sulfa", "Updated 11/30/2026"),
        t(
          ["Medicine", "Strength", "When I take it"],
          ["Metformin", "1000 mg", "1 tablet with breakfast and supper"],
          ["Glipizide", "5 mg", "1 tablet before breakfast"],
          ["Rosuvastatin", "10 mg", "1 tablet at bedtime"],
          ["Lisinopril", "10 mg", "1 tablet in the morning"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        metformin: "1000 mg|1 tablet with breakfast and supper",
        glipizide: "5 mg|1 tablet before breakfast",
        rosuvastatin: "10 mg|1 tablet at bedtime",
        lisinopril: "10 mg|1 tablet in the morning",
      },
    },
  ],
  [
    "cardiology-typed",
    [
      [
        title("Ridgeline Heart Group"),
        p("Leopoldine Varga, MD, FACC"),
        p("RE: Thaddeus Crane DOB: 03/14/1949", "Date of service: December 8, 2026"),
        p("CURRENT MEDICATIONS:"),
        p(
          "1. Metoprolol succinate 50 mg daily.",
          "2. Entresto 49/51 mg twice daily.",
          "3. Spironolactone 25 mg daily.",
          "4. Jardiance 10 mg daily.",
        ),
        p("PHYSICAL EXAMINATION:"),
        p("Blood pressure 112/64, heart rate 62 and regular. Lungs are clear."),
        p("IMPRESSION:"),
        p("Stable systolic heart failure. Continue present regimen. Return in 6 months."),
      ],
    ],
    [],
    "",
    {
      h: {
        entresto: "49/51 mg|twice daily",
        jardiance: "10 mg|daily",
        "metoprolol succinate": "50 mg|daily",
        "sacubitril and valsartan": "49/51 mg|twice daily",
        spironolactone: "25 mg|daily",
        empagliflozin: "10 mg|daily",
      },
    },
  ],
  [
    "same-day-surgery",
    [
      [
        title("Same Day Surgery Discharge"),
        p(
          "Surgeon: Dr. Halvard Ness",
          "Patient: Imogen Sayer",
          "Surgery date: 12/15/2026",
          "Procedure: Laparoscopic cholecystectomy",
        ),
        h("Medicines you had today"),
        p("Acetaminophen 1000 mg by mouth at 7:05 AM", "Cefazolin 2 g IV at 7:48 AM"),
        h("Medicines to take at home"),
        p(
          "Oxycodone 5 mg tablet: take 1 tablet every 6 hours as needed for severe pain",
          "Senna 8.6 mg tablet: take 2 tablets at bedtime while taking oxycodone",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        oxycodone: "5 mg|take 1 tablet every 6 hours as needed for severe pain",
        senna: "8.6 mg|take 2 tablets at bedtime while taking oxycodone",
      },
      g: { acetaminophen: "1000 mg|2026-12-15T07:05", cefazolin: "2 g|2026-12-15T07:48" },
    },
  ],
  [
    "retina-drops",
    [
      [
        title("Harborlight Eye Center"),
        p("Patient: Clementine Rowe Date: 12/03/2026"),
        h("Eye drops"),
        t(
          ["Drop", "Eye", "How often"],
          ["Latanoprost 0.005%", "Both eyes", "1 drop at bedtime"],
          ["Timolol 0.5%", "Both eyes", "1 drop every morning"],
        ),
        p("Wait 5 minutes between drops."),
      ],
    ],
    [],
    "",
    { h: { latanoprost: "*", timolol: "*" } },
  ],
  [
    "rheum-plan",
    [
      [
        title("Rheumatology Clinic Visit"),
        p("Patient: Bettina Lorne", "Visit date: 12/09/2026", "Seen by: Osric Penhale, MD"),
        h("Medications after today's visit"),
        p(
          "Methotrexate 2.5 mg tablets - 6 tablets once a week on Sunday",
          "Folic acid 1 mg tablet - 1 tablet daily",
          "Hydroxychloroquine 200 mg tablet - 1 tablet twice daily",
        ),
        h("Labs"),
        p("CBC, creatinine, ALT every 8 weeks"),
      ],
    ],
    [],
    "",
    {
      h: {
        methotrexate: "2.5 mg|6 tablets once a week on Sunday",
        "folic acid": "1 mg|1 tablet daily",
        hydroxychloroquine: "200 mg|1 tablet twice daily",
      },
    },
  ],
  [
    "mar-epic-print",
    [
      [
        title("Medication Administrations"),
        p("Sylvester Oakes MRN 7001934", "12/18/2026 0000 - 12/18/2026 2359"),
        t(
          ["Medication", "Action", "Dose", "Route", "Time"],
          ["enoxaparin (LOVENOX) injection 40 mg", "Given", "40 mg", "Subcutaneous", "12/18/26 0912"],
          ["pantoprazole (PROTONIX) EC tablet 40 mg", "Given", "40 mg", "Oral", "12/18/26 0610"],
          [
            "vancomycin (VANCOCIN) 1,250 mg in NS 250 mL IVPB",
            "New Bag",
            "1,250 mg",
            "Intravenous",
            "12/18/26 2010",
          ],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        enoxaparin: "40 mg|2026-12-18T09:12",
        pantoprazole: "40 mg|2026-12-18T06:10",
        vancomycin: "1250 mg|2026-12-18T20:10",
      },
    },
  ],
  [
    "vaccine-visit",
    [
      [
        title("Immunization Record"),
        p("Name: Orson Pike DOB: 9/9/1952", "Given at: Fernley Pharmacy #212"),
        t(
          ["Vaccine", "Date given", "Lot", "Site"],
          ["Influenza, high-dose", "10/02/2026", "UT8123A", "L deltoid"],
          ["Tdap", "10/02/2026", "C5921", "R deltoid"],
        ),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "infusion-iron",
    [
      [
        title("Outpatient Infusion Center"),
        p("Visit note", "Patient: Henrietta Blum", "12/16/2026"),
        p("Premedication: acetaminophen 650 mg PO given at 0915. Diphenhydramine 25 mg PO given at 0915."),
        p("Infusion tolerated well. Discharged home at 1145."),
      ],
    ],
    [],
    "",
    { g: { acetaminophen: "650 mg|2026-12-16T09:15", diphenhydramine: "25 mg|2026-12-16T09:15" } },
  ],
  [
    "psych-list",
    [
      [
        title("Medication Reconciliation"),
        p("Juniper Ridge Behavioral Health", "Client: Lorcan Dade", "Date: 12/14/2026"),
        t(
          ["Medication", "Strength", "Directions", "Prescriber"],
          ["Lamotrigine", "100 mg", "Take one tablet by mouth twice a day", "Dr. Amsel"],
          ["Bupropion XL", "300 mg", "Take one tablet by mouth every morning", "Dr. Amsel"],
          ["Trazodone", "50 mg", "Take one tablet by mouth at bedtime if needed for sleep", "Dr. Amsel"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        lamotrigine: "100 mg|Take one tablet by mouth twice a day",
        bupropion: "300 mg|Take one tablet by mouth every morning",
        trazodone: "50 mg|Take one tablet by mouth at bedtime if needed for sleep",
      },
    },
  ],
  [
    "bottle-labels",
    [
      [
        p("GREENLEAF PHARMACY 555-0133", "Rx 700412 Dr. S. Ibarra", "MARGUERITE TOLL 12/11/2026"),
        p("TAKE ONE TABLET BY MOUTH EVERY DAY"),
        p("WARFARIN SODIUM 5 MG TABLET", "QTY 30 REFILLS 2 BEFORE 12/11/2027"),
      ],
    ],
    [],
    "",
    { h: { warfarin: "5 mg|TAKE ONE TABLET BY MOUTH EVERY DAY" } },
  ],
];
