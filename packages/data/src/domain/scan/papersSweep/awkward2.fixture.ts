import type { SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Papers a hospital, a clinic or a pharmacy could print: ones that are awkward to read.
export const papers = (): SweepPaper[] => [
  [
    "pharm-interact",
    [
      [
        title("Medication Guide"),
        p("Fernley Pharmacy #212", "For: Hortensia Vail Filled: 12/12/2026"),
        p("Clarithromycin 500 mg tablet", "Take 1 tablet by mouth twice daily for 14 days"),
        h("Do not use with"),
        p("Simvastatin, colchicine, or warfarin without asking your doctor."),
        h("If you miss a dose"),
        p("Take it as soon as you remember. Do not take 2 doses at once."),
      ],
    ],
    [],
    "",
    { h: { clarithromycin: "500 mg|Take 1 tablet by mouth twice daily for 14 days" } },
  ],
  [
    "dc-start-tomorrow",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Marcellus Finch", "Admission Date: 12/15/2026", "Discharge Date: 12/18/2026"),
        h("Medications"),
        p(
          "Enoxaparin 40 mg injection once a day. Next dose tomorrow at 9 AM.",
          "Clopidogrel 75 mg tablet daily. Do not restart until 12/25/2026.",
          "Tamsulosin 0.4 mg capsule at bedtime.",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        enoxaparin: ["40 mg|once a day. Next dose tomorrow at 9 AM.", "40 mg|once a day"],
        tamsulosin: "0.4 mg|at bedtime",
      },
    },
  ],
  [
    "dc-alternate-days",
    [
      [
        title("Discharge Medications"),
        p("Patient: Leopold Birchall", "Admitted: 12/06/2026", "Discharged: 12/08/2026"),
        t(
          ["Medication", "Dose", "How to take"],
          ["Furosemide", "40 mg", "1 tablet Monday, Wednesday, Friday"],
          ["Furosemide", "20 mg", "1 tablet all other days"],
          ["Digoxin", "0.125 mg", "1 tablet every other day"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        furosemide: ["40 mg|1 tablet Monday, Wednesday, Friday", "20 mg|1 tablet all other days"],
        digoxin: "0.125 mg|1 tablet every other day",
      },
    },
  ],
  [
    "mar-legend-codes",
    [
      [
        title("Medication Administration Record"),
        p("Harrowgate Care Center", "Resident: Lysander Moffat", "December 2026"),
        t(
          ["Medication and order", "Hour", "14", "15", "16", "17"],
          ["Levothyroxine 100 mcg PO daily\nStart 11/20/2026", "0600", "DW", "DW", "KP", "DW"],
          ["Metoprolol tartrate 25 mg PO BID\nHold for SBP < 100", "0800", "KP", "4", "KP", "KP"],
          ["", "2000", "TM", "TM", "2", "TM"],
        ),
        p("Chart codes: 2 = Refused, 4 = Held, vitals outside parameters, 9 = Other, see notes"),
      ],
    ],
    [],
    "",
    {
      h: { levothyroxine: "100 mcg|PO daily" },
      g: {
        levothyroxine: "100 mcg|2026-12-14T06:00 2026-12-15T06:00 2026-12-16T06:00 2026-12-17T06:00",
        "metoprolol tartrate":
          "25 mg|2026-12-14T08:00 2026-12-14T20:00 2026-12-15T20:00 2026-12-16T08:00 2026-12-17T08:00 2026-12-17T20:00",
      },
    },
  ],
  [
    "ed-ambulance",
    [
      [
        title("Emergency Department Discharge Instructions"),
        p("Patient: Lucian Abernathy", "Date of Visit: 12/20/2026"),
        h("Given before arrival (EMS)"),
        p("Aspirin 324 mg PO", "Nitroglycerin 0.4 mg SL x 2"),
        h("Given in the ED"),
        p("Morphine 4 mg IV 12/20/2026 6:12 AM", "Ondansetron 4 mg IV 12/20/2026 6:12 AM"),
        h("Ordered, not given"),
        p("Heparin 4,000 units IV"),
      ],
    ],
    [],
    "",
    {
      g: {
        morphine: "4 mg|2026-12-20T06:12",
        ondansetron: "4 mg|2026-12-20T06:12",
        aspirin: "324 mg|2026-12-20",
      },
    },
  ],
  [
    "allergy-paper",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Verity Longstaff", "Admission Date: 12/10/2026", "Discharge Date: 12/11/2026"),
        h("Allergies"),
        p("Penicillin - hives", "Sulfamethoxazole-trimethoprim - rash", "Codeine 30 mg - vomiting"),
        h("Take home medicines"),
        p("Doxycycline 100 mg capsule: 1 capsule by mouth twice a day for 10 days"),
        h("Allergic reaction in hospital"),
        p("Vancomycin stopped 12/10/2026 because of flushing."),
      ],
    ],
    [],
    "",
    { h: { doxycycline: "100 mg|1 capsule by mouth twice a day for 10 days" } },
  ],
  [
    "same-med-two-strengths",
    [
      [
        title("Medication List"),
        p("Patient: Rosamund Eccles", "Admit Date: 12/01/2026 Discharge Date: 12/06/2026"),
        p(
          "levothyroxine 100 mcg tablet",
          "Take 1 tablet by mouth daily with a 25 mcg tablet for a total of 125 mcg.",
        ),
        p(
          "levothyroxine 25 mcg tablet",
          "Take 1 tablet by mouth daily with a 100 mcg tablet for a total of 125 mcg.",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        levothyroxine: [
          "100 mcg|Take 1 tablet by mouth daily with a 25 mcg tablet for a total of 125 mcg.",
          "25 mcg|Take 1 tablet by mouth daily with a 100 mcg tablet for a total of 125 mcg.",
        ],
      },
    },
  ],
  [
    "given-cross-midnight",
    [
      [
        title("Hospital Medication Summary"),
        p("Patient: Ignatius Bower", "Admitted: 12/18/2026 Discharged: 12/20/2026"),
        h("Night of 12/18/2026 to 12/19/2026"),
        t(
          ["Medication", "Dose", "Time"],
          ["Hydromorphone IV", "0.5 mg", "10:40 PM"],
          ["Hydromorphone IV", "0.5 mg", "2:15 AM"],
          ["Lorazepam PO", "1 mg", "11:30 PM"],
        ),
      ],
    ],
    [],
    "",
    { g: { lorazepam: "1 mg|2026-12-18T23:30", hydromorphone: "0.5 mg|2026-12-18T22:40 2026-12-19T02:15" } },
  ],
  [
    "med-rec-checkbox",
    [
      [
        title("Medication Reconciliation Form"),
        p("Patient: Fitzgerald Amory", "Admission Date: 12/09/2026 Discharge Date: 12/11/2026"),
        t(
          ["Home medication", "Continue", "Change", "Stop"],
          ["Amiodarone 200 mg daily", "X", "", ""],
          ["Metoprolol tartrate 50 mg twice daily", "", "", "X"],
          ["Lisinopril 10 mg daily", "", "X 5 mg daily", ""],
          ["Omeprazole 20 mg daily", "X", "", ""],
        ),
      ],
    ],
    [],
    "",
    { h: { amiodarone: "200 mg|daily", omeprazole: "20 mg|daily" } },
  ],
  [
    "clinic-letter-start",
    [
      [
        p("December 9, 2026"),
        p("Dear Mr. Ketch,"),
        p(
          "Thank you for coming to clinic on December 8. Your potassium was a little low.",
          "Please start potassium chloride 20 mEq once a day and keep taking spironolactone 25 mg once a day.",
          "Please stop hydrochlorothiazide. Have your blood drawn again in one week.",
        ),
        p("Sincerely,", "Leopoldine Varga, MD"),
      ],
    ],
    [],
    "",
    { h: { "potassium chloride": "20 mEq|once a day", spironolactone: "25 mg|once a day" } },
  ],
  [
    "bowel-prep",
    [
      [
        title("Colonoscopy Prep Instructions"),
        p("Patient: Araminta Boyle", "Procedure Date: 12/15/2026"),
        h("The day before"),
        p(
          "At 3 PM take bisacodyl 5 mg, 4 tablets, with water.",
          "At 5 PM drink half of the polyethylene glycol mixture.",
        ),
        h("The day of"),
        p("5 hours before arrival drink the rest."),
        p("Stop iron pills 7 days before. Hold apixaban for 2 days before."),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "avs-two-med-tables",
    [
      [
        title("After Visit Summary"),
        p("Lavinia Thorne", "Admission: 12/15/2026 - 12/18/2026"),
        h("Your medicines"),
        t(
          ["Medicine", "Morning", "Noon", "Evening", "Bedtime"],
          ["Furosemide 40 mg", "1 tablet", "", "1 tablet", ""],
          ["Metolazone 2.5 mg", "1 tablet", "", "", ""],
          ["Hydralazine 25 mg", "1 tablet", "1 tablet", "1 tablet", ""],
        ),
        h("Medicines given today"),
        t(["Medicine", "Time given"], ["Furosemide 40 mg", "8:20 AM"], ["Hydralazine 25 mg", "8:20 AM"]),
      ],
    ],
    [],
    "",
    {
      h: {
        furosemide: [
          "40 mg|Morning 1 tablet Evening 1 tablet",
          "40 mg|Morning: 1 tablet Evening: 1 tablet",
          "40 mg|1 tablet morning 1 tablet evening",
        ],
        metolazone: ["2.5 mg|Morning 1 tablet", "2.5 mg|Morning: 1 tablet", "2.5 mg|1 tablet morning"],
        hydralazine: [
          "25 mg|Morning: 1 tablet Noon: 1 tablet Evening: 1 tablet",
          "25 mg|1 tablet morning 1 tablet noon 1 tablet evening",
        ],
      },
      g: { furosemide: "40 mg|2026-12-18T08:20", hydralazine: "25 mg|2026-12-18T08:20" },
    },
  ],
  [
    "snf-new-order-change",
    [
      [
        title("Order Change Notice"),
        p("Willow Bend Nursing & Rehabilitation", "Resident: Eudora Finch", "Order date: 12/16/2026 1520"),
        p(
          "D/C Mirtazapine 15 mg PO QHS",
          "New order: Mirtazapine 7.5 mg PO QHS, start 12/17/2026",
          "Continue Apixaban 5 mg PO BID",
        ),
        p("Family notified by phone 12/16/2026 1545. T. Mabry, LPN"),
      ],
    ],
    [],
    "",
    { h: { apixaban: "5 mg|PO BID", mirtazapine: ["7.5 mg|PO QHS, start 12/17/2026", "7.5 mg|PO QHS"] } },
  ],
  [
    "pharm-profile-old",
    [
      [
        title("Prescription History"),
        p("Patient: Barnaby Kestrel", "Report dates: 01/01/2025 - 12/18/2026"),
        t(
          ["Fill date", "Medication", "Qty", "Refills", "Status"],
          ["12/02/2026", "Tamsulosin 0.4 mg cap", "30", "5", "Active"],
          ["08/14/2026", "Azithromycin 250 mg tab", "6", "0", "Completed"],
          ["03/03/2026", "Lisinopril 10 mg tab", "30", "0", "Discontinued"],
          ["11/12/2025", "Prednisone 20 mg tab", "10", "0", "Expired"],
        ),
      ],
    ],
    [],
    "",
    { h: { tamsulosin: "0.4 mg|" } },
  ],
  [
    "dc-shared-patient-ed",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Sylvester Oakes", "Admission Date: 12/17/2026", "Discharge Date: 12/20/2026"),
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["Apixaban", "10 mg", "Take 2 tablets twice a day until 12/26/2026, then see next line"],
          ["Apixaban", "5 mg", "Take 1 tablet twice a day starting 12/27/2026"],
          ["Losartan", "50 mg", "Take 1 tablet daily"],
        ),
      ],
    ],
    [],
    "",
    { h: { losartan: "50 mg|Take 1 tablet daily" } },
  ],
  [
    "ot-notes-family",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Clothilde Barrow", "Admitted: 12/14/2026 Discharged: 12/17/2026"),
        p("Notes for family:"),
        p(
          "Mom should not take her Ambien any more. She fell twice.",
          "Her quetiapine is now 12.5 mg at bedtime, half of a 25 mg tablet.",
          "She can keep taking donepezil 10 mg at bedtime.",
        ),
        p("Call the unit with questions 555-0101."),
      ],
    ],
    [],
    "",
    {
      h: {
        donepezil: "10 mg|at bedtime",
        quetiapine: ["12.5 mg|at bedtime, half of a 25 mg tablet", "12.5 mg|at bedtime"],
      },
    },
  ],
  [
    "ortho-mar-prn",
    [
      [
        title("PRN Medication Administrations"),
        p("Patient: Merrick Sloane", "Admission Date: 12/14/2026", "12/14/2026 - 12/15/2026"),
        t(
          ["Medication", "Order", "Administrations"],
          [
            "oxycodone 5 mg tablet",
            "5 mg PO every 4 hours PRN moderate pain",
            "12/14/2026 1530 (5 mg)\n12/14/2026 2110 (5 mg)",
          ],
          ["hydromorphone injection", "0.2 mg IV every 3 hours PRN severe pain", "12/14/2026 1645 (0.2 mg)"],
          ["ondansetron injection", "4 mg IV every 6 hours PRN nausea", "No administrations"],
        ),
      ],
    ],
    [],
    "",
    { g: { oxycodone: "5 mg|2026-12-14T15:30 2026-12-14T21:10", hydromorphone: "0.2 mg|2026-12-14T16:45" } },
  ],
  [
    "asplit-dosing-lines",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Benedikt Aske", "Admission Date: 12/06/2026", "Discharge Date: 12/10/2026"),
        h("Medicines"),
        p(
          "Gabapentin 300 mg capsule",
          "Take 1 capsule in the morning",
          "Take 1 capsule at noon",
          "Take 2 capsules at bedtime",
        ),
        p("Carbidopa-levodopa 25-100 mg tablet", "Take 1 tablet four times a day"),
      ],
    ],
    [],
    "",
    {
      h: {
        gabapentin: [
          "300 mg|Take 1 capsule in the morning Take 1 capsule at noon Take 2 capsules at bedtime",
        ],
        "carbidopa and levodopa": "25-100 mg|Take 1 tablet four times a day",
      },
    },
  ],
  [
    "visit-list-by-problem",
    [
      [
        title("Primary Care Visit"),
        p("Patient: Verity Longstaff", "Date of Visit: 12/07/2026"),
        h("Diabetes"),
        p(
          "A1c 8.1. Goal under 7.5.",
          "metformin 1000 mg twice daily, continue",
          "start sitagliptin 100 mg daily",
        ),
        h("Blood pressure"),
        p("138/84", "amlodipine 5 mg daily, continue"),
        h("Heartburn"),
        p("Better. Try going off omeprazole 20 mg daily."),
      ],
    ],
    [],
    "",
    {
      h: {
        metformin: "1000 mg|twice daily, continue",
        sitagliptin: "100 mg|daily",
        amlodipine: "5 mg|daily, continue",
      },
    },
  ],
  [
    "kidney-dose-change",
    [
      [
        title("After Visit Summary"),
        p("Dorothea Vance MRN 51177", "Date of visit: 12/09/2026 Copperfield Kidney Center"),
        h("CHANGE how you take these medications"),
        p(
          "gabapentin 100 mg capsule",
          "Take 1 capsule by mouth daily.",
          "What changed: You were taking 300 mg three times a day.",
        ),
        h("CONTINUE taking these medications"),
        p("sevelamer 800 mg tablet", "Take 2 tablets by mouth three times a day with meals."),
        p("calcitriol 0.25 mcg capsule", "Take 1 capsule by mouth three times a week. Mon/Wed/Fri"),
      ],
    ],
    [],
    "",
    {
      h: {
        gabapentin: "100 mg|Take 1 capsule by mouth daily.",
        sevelamer: "800 mg|Take 2 tablets by mouth three times a day with meals.",
        calcitriol: "0.25 mcg|Take 1 capsule by mouth three times a week. Mon/Wed/Fri",
      },
    },
  ],
  [
    "mar-scheduled-times",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Ursula Kemp", "Admission Date: 12/15/2026", "Date: 12/16/2026 Printed 12/16/2026 1130"),
        t(
          ["Medication", "Due", "Given"],
          ["cefepime 2 g IV", "0900", "0904"],
          ["cefepime 2 g IV", "2100", ""],
          ["pantoprazole 40 mg PO", "0600", "0615"],
          ["insulin glargine 20 units subcut", "2100", ""],
        ),
      ],
    ],
    [],
    "",
    { g: { cefepime: "2 g|2026-12-16T09:04", pantoprazole: "40 mg|2026-12-16T06:15" } },
  ],
  [
    "avs-peds-as-needed",
    [
      [
        title("After Visit Summary"),
        p("Wren Castellane", "Admitted 12/11/2026 Discharged 12/13/2026"),
        h("START taking these medications"),
        p(
          "amoxicillin 400 mg/5 mL suspension",
          "Take 11 mL (880 mg total) by mouth 2 times a day for 7 days. Throw away any left over.",
        ),
        h("ASK your doctor about these medications"),
        p(
          "albuterol 90 mcg/actuation inhaler",
          "Inhale 2 puffs every 4 hours as needed for wheezing.",
          "Ask about: Should I take this medication?",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        amoxicillin:
          "400 mg/5 mL|Take 11 mL (880 mg total) by mouth 2 times a day for 7 days. Throw away any left over.",
      },
    },
  ],
  [
    "ivpb-in-lines",
    [
      [
        title("Hospital Course: Medications Given"),
        p("Patient: Cyprian Hollis", "Admission Date: 12/08/2026 Discharge Date: 12/12/2026"),
        p(
          "Vancomycin 1,000 mg IV: 12/08/2026 1800, 12/09/2026 0600, 12/09/2026 1800",
          "Ceftriaxone 2 g IV: 12/08/2026 1830, 12/09/2026 1825, 12/10/2026 1830",
          "Acetaminophen 650 mg PO: 12/09/2026 0215",
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        vancomycin: "1,000 mg|2026-12-08T18:00 2026-12-09T06:00 2026-12-09T18:00",
        ceftriaxone: "2 g|2026-12-08T18:30 2026-12-09T18:25 2026-12-10T18:30",
        acetaminophen: "650 mg|2026-12-09T02:15",
      },
    },
  ],
  [
    "ltc-hold-until",
    [
      [
        title("Discharge Medication List"),
        p("Patient: Eudora Finch", "Admission Date: 12/08/2026", "Discharge Date: 12/13/2026"),
        t(
          ["Medication", "Directions", "Comments"],
          ["Apixaban 5 mg", "1 tablet twice daily", "Continue"],
          ["Lisinopril 20 mg", "1 tablet daily", "Hold until seen by PCP"],
          ["Mirtazapine 15 mg", "1 tablet at bedtime", "Continue"],
          ["Furosemide 20 mg", "1 tablet daily", "Restart 12/20/2026"],
        ),
      ],
    ],
    [],
    "",
    { h: { apixaban: "5 mg|1 tablet twice daily", mirtazapine: "15 mg|1 tablet at bedtime" } },
  ],
  [
    "ed-refused",
    [
      [
        title("Emergency Department Visit Summary"),
        p("Patient: Hester Blackwood", "Visit Date: 12/17/2026"),
        h("Treatment in the emergency department"),
        p(
          "Ketorolac 15 mg IV given 12/17/2026 11:20 AM.",
          "Ondansetron 4 mg IV offered, patient declined.",
          "Methocarbamol 750 mg PO given 12/17/2026 11:25 AM.",
        ),
        h("Prescriptions"),
        p("Naproxen 500 mg tablet: take 1 tablet by mouth twice daily with food"),
      ],
    ],
    [],
    "",
    {
      h: { naproxen: "500 mg|take 1 tablet by mouth twice daily with food" },
      g: { ketorolac: "15 mg|2026-12-17T11:20", methocarbamol: "750 mg|2026-12-17T11:25" },
    },
  ],
];
