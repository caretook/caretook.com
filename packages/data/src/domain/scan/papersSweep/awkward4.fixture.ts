import type { SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Papers a hospital, a clinic or a pharmacy could print: ones that are awkward to read.
export const papers = (): SweepPaper[] => [
  [
    "avs-two-col-start-stop",
    [
      [
        title("After Visit Summary"),
        p("Gustav Loring MRN 902177", "Admission Date: 12/02/2026 Discharge Date: 12/12/2026"),
        t(
          ["START taking", "STOP taking"],
          ["ticagrelor 90 mg tablet\nTake 1 tablet twice a day", "clopidogrel 75 mg tablet"],
          ["rosuvastatin 40 mg tablet\nTake 1 tablet nightly", "simvastatin 20 mg tablet"],
        ),
      ],
    ],
    [],
    "",
    { h: { ticagrelor: "90 mg|Take 1 tablet twice a day", rosuvastatin: "40 mg|Take 1 tablet nightly" } },
  ],
  [
    "dc-pharmacy-comments",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Seraphina Coyle", "Admission Date: 12/15/2026", "Discharge Date: 12/17/2026"),
        h("Your medicines"),
        p(
          "Rivaroxaban 15 mg tablet: 1 tablet by mouth twice a day with food for 21 days, then 20 mg once a day",
          "Sertraline 100 mg tablet: 1 tablet by mouth daily",
        ),
        p("Your birth control pill (estradiol) was stopped because of the clot."),
        p("The pharmacy did not have rivaroxaban. It will be ready 12/18/2026."),
      ],
    ],
    [],
    "",
    {
      h: {
        rivaroxaban: "15 mg|1 tablet by mouth twice a day with food for 21 days, then 20 mg once a day",
        sertraline: "100 mg|1 tablet by mouth daily",
      },
    },
  ],
  [
    "given-with-pain-scores",
    [
      [
        title("Medications Given"),
        p("Patient: Isidore Benn", "Admission Date: 12/17/2026", "Discharge Date: 12/20/2026"),
        h("Friday 12/18/2026"),
        t(
          ["Time", "Medicine", "Dose", "Pain before", "Pain after"],
          ["8:10 AM", "Oxycodone", "5 mg", "7", "3"],
          ["2:30 PM", "Oxycodone", "5 mg", "6", "4"],
        ),
        h("Saturday 12/19/2026"),
        t(
          ["Time", "Medicine", "Dose", "Pain before", "Pain after"],
          ["9:00 AM", "Oxycodone", "5 mg", "5", "2"],
          ["9:15 PM", "Acetaminophen", "1000 mg", "3", "1"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        oxycodone: "5 mg|2026-12-18T08:10 2026-12-18T14:30 2026-12-19T09:00",
        acetaminophen: "1000 mg|2026-12-19T21:15",
      },
    },
  ],
  [
    "med-table-three-pages",
    [
      [
        title("Discharge Medication List"),
        h("Morning"),
        t(
          ["Medicine", "Strength", "Take"],
          ["Lisinopril", "10 mg", "1 tablet"],
          ["Metformin", "500 mg", "2 tablets with breakfast"],
        ),
      ],
      [
        h("Evening"),
        t(
          ["Medicine", "Strength", "Take"],
          ["Metformin", "500 mg", "2 tablets with supper"],
          ["Atorvastatin", "40 mg", "1 tablet at bedtime"],
        ),
      ],
      [
        h("Only when needed"),
        t(
          ["Medicine", "Strength", "Take"],
          ["Acetaminophen", "500 mg", "2 tablets for pain, up to 3 times a day"],
        ),
      ],
    ],
    ["Patient: Gideon Pascoe Discharge Date: 12/09/2026"],
    "Admission Date: 12/06/2026",
    {
      h: {
        atorvastatin: "40 mg|1 tablet at bedtime",
        acetaminophen: "500 mg|2 tablets for pain, up to 3 times a day",
      },
    },
  ],
  [
    "cl-abx-switch",
    [
      [
        title("Discharge Summary"),
        p("Patient: Dashiell Orme", "Admission Date: 12/14/2026", "Discharge Date: 12/17/2026"),
        h("Antibiotics"),
        p(
          "Vancomycin 1 g IV every 12 hours 12/14/2026 - 12/16/2026",
          "Cephalexin 500 mg PO four times daily 12/17/2026 - 12/24/2026",
        ),
        h("Discharge Medications"),
        p(
          "Cephalexin 500 mg by mouth four times daily, last day 12/24/2026",
          "Amlodipine 10 mg by mouth daily",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        cephalexin: "500 mg|by mouth four times daily, last day 12/24/2026",
        amlodipine: "10 mg|by mouth daily",
      },
    },
  ],
  [
    "nurse-handwritten-cell",
    [
      [
        title("Discharge Medications"),
        p("Patient: Winslow Tremaine", "Admission Date: 12/14/2026 Discharge Date: 12/18/2026"),
        t(
          ["Medication", "Dose", "Directions", "Nurse notes"],
          ["Tacrolimus", "1 mg", "3 capsules every 12 hours", "level Monday"],
          ["Valacyclovir", "500 mg", "1 tablet twice daily", "pt has at home"],
          ["Fluconazole", "200 mg", "1 tablet daily", "do not start, MD to call"],
        ),
      ],
    ],
    [],
    "",
    { h: { tacrolimus: "1 mg|3 capsules every 12 hours", valacyclovir: "500 mg|1 tablet twice daily" } },
  ],
  [
    "eye-surgery-drops",
    [
      [
        title("After Cataract Surgery"),
        p("Patient: Clementine Rowe", "Surgery Date: 12/08/2026 Eye: Right"),
        t(
          ["Drop", "Week 1", "Week 2", "Week 3"],
          ["Prednisolone 1%", "4 times a day", "3 times a day", "2 times a day"],
          ["Ketorolac 0.5%", "4 times a day", "4 times a day", "4 times a day"],
          ["Ofloxacin 0.3%", "4 times a day", "Stop", ""],
        ),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "dose-changed-inline",
    [
      [
        title("After Visit Summary"),
        p("Silas Venn", "Visit Date: 12/03/2026"),
        h("Medication changes today"),
        p(
          "Lisinopril: increased from 10 mg to 20 mg daily",
          "Metformin: decreased from 1000 mg to 500 mg twice daily",
          "Glipizide: stopped",
        ),
        h("Unchanged"),
        p("Aspirin 81 mg daily", "Atorvastatin 20 mg nightly"),
      ],
    ],
    [],
    "",
    { h: { aspirin: "81 mg|daily", atorvastatin: "20 mg|nightly" } },
  ],
  [
    "pain-clinic-agreement",
    [
      [
        title("Pain Clinic Visit"),
        p("Patient: Rafferty Skeen", "Date of Visit: 12/16/2026"),
        h("Medications tried in the past"),
        p("Gabapentin 300 mg three times daily - sleepy", "Tramadol 50 mg every 6 hours - did not help"),
        h("Current medications"),
        p("Duloxetine 60 mg capsule, 1 capsule daily", "Baclofen 10 mg tablet, 1 tablet three times daily"),
      ],
    ],
    [],
    "",
    { h: { duloxetine: "60 mg|1 capsule daily", baclofen: "10 mg|1 tablet three times daily" } },
  ],
  [
    "mar-initials-order",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Nehemiah Stroud", "Admission Date: 12/12/2026"),
        h("Scheduled"),
        p(
          "Piperacillin-tazobactam 3.375 g IV every 6 hours",
          "Given: 12/14/2026 0600 RS, 12/14/2026 1205 RS, 12/14/2026 1810 LM",
          "Next due: 12/15/2026 0000",
        ),
        h("Discontinued"),
        p(
          "Vancomycin 1 g IV every 12 hours",
          "Given: 12/12/2026 2100 LM, 12/13/2026 0900 RS",
          "Discontinued 12/13/2026 1430",
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        "piperacillin and tazobactam": "3.375 g|2026-12-14T06:00 2026-12-14T12:05 2026-12-14T18:10",
        vancomycin: "1 g|2026-12-12T21:00 2026-12-13T09:00",
      },
    },
  ],
  [
    "dc-otc-avoid",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Thaddeus Crane", "Admission Date: 12/13/2026", "Discharge Date: 12/16/2026"),
        h("Your medicines"),
        p(
          "Losartan 25 mg tablet - 1 tablet by mouth daily",
          "Carvedilol 25 mg tablet - 1 tablet by mouth twice daily",
        ),
        h("Over the counter medicines"),
        p(
          "OK for pain: acetaminophen 500 mg, 2 tablets every 8 hours as needed",
          "Avoid: ibuprofen 200 mg, naproxen 220 mg, pseudoephedrine",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        losartan: "25 mg|1 tablet by mouth daily",
        carvedilol: "25 mg|1 tablet by mouth twice daily",
        acetaminophen: "500 mg|2 tablets every 8 hours as needed",
      },
    },
  ],
  [
    "amended-summary",
    [
      [
        title("Discharge Medication List - CORRECTED"),
        p(
          "Patient: Birchall, Leopold",
          "Admission Date: 12/06/2026 Discharge Date: 12/08/2026",
          "This list replaces the one printed at 10:14 AM.",
        ),
        t(
          ["Medication", "Dose", "Directions"],
          ["Digoxin", "0.125 mg", "1 tablet daily"],
          ["Furosemide", "40 mg", "1 tablet twice daily"],
        ),
        p("Correction: digoxin was printed as 0.25 mg on the earlier list."),
      ],
    ],
    [],
    "",
    { h: { digoxin: "0.125 mg|1 tablet daily", furosemide: "40 mg|1 tablet twice daily" } },
  ],
  [
    "procedure-sedation-table",
    [
      [
        title("Bronchoscopy Record"),
        p("Patient: Silas Venn", "Procedure Date: 12/10/2026"),
        t(
          ["Time", "Drug", "Dose", "Cumulative"],
          ["0910", "Midazolam", "1 mg", "1 mg"],
          ["0914", "Midazolam", "1 mg", "2 mg"],
          ["0910", "Fentanyl", "50 mcg", "50 mcg"],
          ["0921", "Fentanyl", "25 mcg", "75 mcg"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        midazolam: "1 mg|2026-12-10T09:10 2026-12-10T09:14",
        fentanyl: ["50 mcg|2026-12-10T09:10", "25 mcg|2026-12-10T09:21"],
      },
    },
  ],
  [
    "child-custody-two-homes",
    [
      [
        title("Clinic Visit Summary"),
        p("Child: Marnie Ellsworth", "Visit Date: 12/11/2026"),
        h("Daily medicine"),
        p("Lisdexamfetamine 30 mg capsule: 1 capsule every school morning. No dose on weekends."),
        h("Rescue medicine"),
        p("Albuterol 90 mcg inhaler: 2 puffs every 4 hours as needed with a spacer"),
      ],
    ],
    [],
    "",
    {
      h: {
        lisdexamfetamine: "30 mg|1 capsule every school morning. No dose on weekends.",
        albuterol: "90 mcg|2 puffs every 4 hours as needed with a spacer",
      },
    },
  ],
  [
    "avs-both-hospital-home-cols",
    [
      [
        title("Medication Summary at Discharge"),
        p("Patient: Perpetua Hollis", "Admission Date: 12/17/2026 Discharge Date: 12/21/2026"),
        t(
          ["Medication", "Before hospital", "In hospital", "After discharge"],
          ["Metoprolol tartrate", "50 mg twice daily", "25 mg twice daily", "25 mg twice daily"],
          ["Furosemide", "20 mg daily", "40 mg IV twice daily", "40 mg by mouth daily"],
          ["Amlodipine", "5 mg daily", "Held", "Stop"],
        ),
      ],
    ],
    [],
    "",
    { h: { "metoprolol tartrate": "25 mg|twice daily", furosemide: "40 mg|by mouth daily" } },
  ],
  [
    "icu-boluses",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Rowena Calder", "Admission Date: 12/13/2026"),
        t(
          ["Medication", "Date/Time", "Dose", "Action"],
          ["norepinephrine infusion", "12/13/2026 1410", "5 mcg/min", "New Bag"],
          ["norepinephrine infusion", "12/13/2026 1530", "8 mcg/min", "Rate Change"],
          ["norepinephrine infusion", "12/14/2026 0400", "0 mcg/min", "Stopped"],
          ["hydrocortisone", "12/13/2026 1600", "100 mg", "Given"],
          ["hydrocortisone", "12/14/2026 0000", "100 mg", "Given"],
          ["cefepime", "12/13/2026 1430", "2 g", "New Bag"],
        ),
      ],
    ],
    [],
    "",
    { g: { hydrocortisone: "100 mg|2026-12-13T16:00 2026-12-14T00:00", cefepime: "2 g|2026-12-13T14:30" } },
  ],
  [
    "ltc-physician-note",
    [
      [
        title("Monthly Physician Visit"),
        p("Harrowgate Care Center", "Resident: Millicent Stroup", "Date of Visit: 12/09/2026"),
        p("Meds: donepezil 10 mg qhs, memantine 5 mg bid, senna 2 tabs qhs, lisinopril 5 mg qd."),
        p(
          "A/P: 1. Dementia, stable, increase memantine to 10 mg bid. 2. HTN, controlled, continue lisinopril.",
        ),
      ],
    ],
    [],
    "",
    { h: { donepezil: "10 mg|qhs", lisinopril: "5 mg|qd", memantine: "10 mg|bid" } },
  ],
  [
    "spanish-taper",
    [
      [
        title("Instrucciones de alta"),
        p("Paciente: Osvaldo Tolliver", "Fecha de ingreso: 12/08/2026 Fecha de alta: 12/11/2026"),
        h("Medicamentos"),
        p(
          "Prednisona 20 mg tabletas: tome 2 tabletas al día por 3 días, luego 1 tableta al día por 3 días",
          "Metformina 500 mg: NO tome hasta ver a su doctor",
          "Lisinopril 10 mg: 1 tableta al día",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        prednisona: "20 mg|tome 2 tabletas al día por 3 días, luego 1 tableta al día por 3 días",
        prednisone: "20 mg|tome 2 tabletas al día por 3 días, luego 1 tableta al día por 3 días",
        lisinopril: "10 mg|1 tableta al día",
      },
    },
  ],
  [
    "dc-refrig-shots",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Tiberius Lunt", "Admission Date: 12/12/2026", "Discharge Date: 12/16/2026"),
        h("Vaccines given during this stay"),
        p("Influenza vaccine 0.5 mL IM 12/15/2026"),
        h("Injections at home"),
        p(
          "Semaglutide 0.25 mg pen: inject once a week on Friday. After 4 weeks go up to 0.5 mg once a week.",
        ),
        h("Tablets"),
        p("Rosuvastatin 20 mg tablet: 1 tablet nightly"),
      ],
    ],
    [],
    "",
    {
      h: {
        semaglutide: "0.25 mg|inject once a week on Friday. After 4 weeks go up to 0.5 mg once a week.",
        rosuvastatin: "20 mg|1 tablet nightly",
      },
      g: { "influenza vaccine": "*" },
    },
  ],
  [
    "ed-wait-then-start",
    [
      [
        title("Emergency Department Discharge Instructions"),
        p("Patient: Coralie Winthrop", "Date of Visit: 12/20/2026"),
        h("Prescriptions"),
        p(
          "Nitrofurantoin 100 mg capsule: 1 capsule twice a day for 5 days. Fill this only if we call you about your culture.",
          "Phenazopyridine 200 mg tablet: 1 tablet three times a day after meals for 2 days",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        Phenazopyridine: "200 mg|1 tablet three times a day after meals for 2 days",
        phenazopyridine: "200 mg|1 tablet three times a day after meals for 2 days",
      },
    },
  ],
  [
    "mar-day-night-shift",
    [
      [
        title("Medication Administration Record"),
        p(
          "Patient: Ermengarde Blyth",
          "Admission Date: 12/13/2026",
          "Shift: 12/15/2026 7 PM to 12/16/2026 7 AM",
        ),
        t(
          ["Medication", "Dose", "Route", "Time"],
          ["Atorvastatin", "40 mg", "PO", "2110"],
          ["Enoxaparin", "40 mg", "SC", "2110"],
          ["Acetaminophen", "650 mg", "PO", "0315"],
          ["Levothyroxine", "75 mcg", "PO", "0600"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        atorvastatin: "40 mg|2026-12-15T21:10",
        enoxaparin: "40 mg|2026-12-15T21:10",
        acetaminophen: "650 mg|2026-12-16T03:15",
        levothyroxine: "75 mcg|2026-12-16T06:00",
      },
    },
  ],
  [
    "rehab-self-admin",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Horatio Bellamy", "Admission Date: 12/08/2026", "Discharge Date: 12/22/2026"),
        h("Medicines"),
        t(
          ["Medicine", "Dose", "When", "Can he do it alone?"],
          ["Clopidogrel", "75 mg", "Every morning", "Yes"],
          ["Aspirin", "81 mg", "Every morning until 12/29/2026", "Yes"],
          ["Baclofen", "5 mg", "3 times a day", "Needs help"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        clopidogrel: "75 mg|Every morning",
        aspirin: "81 mg|Every morning until 12/29/2026",
        baclofen: "5 mg|3 times a day",
      },
    },
  ],
  [
    "meditech-mixed",
    [
      [
        title("DISCHARGE INSTRUCTIONS"),
        p(
          "Patient: BIRCHALL,LEOPOLD Acct: V00091827364",
          "Admission Date: 12/06/26 Discharge Date: 12/08/26",
        ),
        h("NEW PRESCRIPTIONS"),
        p("Doxycycline Hyclate 100 MG CAP 100 MG PO BID #14"),
        h("CONTINUED HOME MEDICATIONS"),
        p("Losartan 50 MG TAB 50 MG PO DAILY", "Carvedilol 6.25 MG TAB 6.25 MG PO BID"),
        h("DISCONTINUED"),
        p("Amlodipine 5 MG TAB 5 MG PO DAILY"),
      ],
    ],
    [],
    "",
    {
      h: {
        doxycycline: ["100 mg|100 MG PO BID #14", "100 mg|100 MG PO BID"],
        losartan: "50 mg|50 MG PO DAILY",
        carvedilol: "6.25 mg|6.25 MG PO BID",
      },
    },
  ],
  [
    "given-wrong-pt-note",
    [
      [
        title("Hospital Visit Record"),
        p("Patient: Orson Pike", "Admission Date: 12/10/2026 Discharge Date: 12/12/2026"),
        h("Medicines given"),
        t(
          ["Medicine", "Date", "Times"],
          ["Cefazolin 2 g IV", "12/10/2026", "7:30 AM, 3:30 PM, 11:30 PM"],
          ["Cefazolin 2 g IV", "12/11/2026", "7:30 AM"],
          ["Ketorolac 15 mg IV", "12/10/2026", "10:00 AM, 4:00 PM"],
        ),
        p("Aspirin 81 mg was given on 12/11/2026 with breakfast."),
      ],
    ],
    [],
    "",
    {
      g: {
        cefazolin: "2 g|2026-12-10T07:30 2026-12-10T15:30 2026-12-10T23:30 2026-12-11T07:30",
        ketorolac: "15 mg|2026-12-10T10:00 2026-12-10T16:00",
        aspirin: "81 mg|2026-12-11",
      },
    },
  ],
  [
    "pediatric-dc-doses-left",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Tilly Marchetti", "Admission Date: 12/13/2026", "Discharge Date: 12/15/2026"),
        h("Medicines"),
        t(
          ["Medicine", "Amount", "How often", "Doses left"],
          ["Prednisolone 15 mg/5 mL", "5 mL (15 mg)", "Once a day", "2"],
          ["Cefdinir 250 mg/5 mL", "4.5 mL (225 mg)", "Once a day", "8"],
          ["Acetaminophen 160 mg/5 mL", "7.5 mL (240 mg)", "Every 6 hours if needed", ""],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        prednisolone: "15 mg/5 mL|5 mL (15 mg) once a day",
        cefdinir: "250 mg/5 mL|4.5 mL (225 mg) once a day",
        acetaminophen: "160 mg/5 mL|7.5 mL (240 mg) every 6 hours if needed",
      },
    },
  ],
];
