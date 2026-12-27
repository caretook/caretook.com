import type { Item, SweepPaper, SweepRight } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Page heads that are the paper's own headings; plain lists, labs, contacts (must weigh 0); a few more
export const papers = (): SweepPaper[] => {
  const out: SweepPaper[] = [];
  const add = (n: string, pages: Item[][], exp: SweepRight = {}, head: string[] = [], foot = "") =>
    out.push([n, pages, head, foot, exp]);
  const top = [
    title("Discharge Instructions"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
  ];
  const L = { h: { losartan: "50 mg" } };
  add(
    "H1 STOP over two pages, table",
    [
      [
        ...top,
        h("Your medications"),
        t(["Medicine", "Dose", "How to take"], ["losartan", "50 mg", "1 tablet daily"]),
      ],
      [
        h("STOP taking these medications"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["lisinopril", "10 mg", "1 tablet daily"],
          ["naproxen", "500 mg", "1 tablet twice daily"],
          ["glipizide", "5 mg", "1 tablet daily"],
        ),
      ],
      [
        h("STOP taking these medications"),
        t(["Medicine", "Dose", "How to take"], ["warfarin", "5 mg", "1 tablet daily"]),
      ],
    ],
    L,
  );
  add(
    "H2 with a running head",
    [
      [...top, h("Your medications"), p("losartan 50 mg 1 tablet daily")],
      [
        h("STOP taking these medications"),
        p(
          "lisinopril 10 mg 1 tablet daily",
          "naproxen 500 mg 1 tablet twice daily",
          "glipizide 5 mg 1 tablet daily",
        ),
      ],
      [
        h("STOP taking these medications"),
        p("warfarin 5 mg 1 tablet daily", "tramadol 50 mg 1 tablet daily"),
      ],
    ],
    L,
    ["General Hospital  Pia Fictional"],
    "Printed 12/19/2026",
  );
  add(
    "H3 heads ES",
    [
      [
        title("Instrucciones de alta"),
        p("Fecha de alta: 12/19/2026"),
        h("Medicamentos para la casa"),
        p("losartán 50 mg 1 tableta al día"),
      ],
      [
        h("Deje de tomar"),
        p(
          "lisinopril 10 mg 1 tableta al día",
          "naproxeno 500 mg 1 tableta al día",
          "glipizida 5 mg 1 tableta al día",
        ),
      ],
      [h("Deje de tomar"), p("warfarina 5 mg 1 tableta al día")],
    ],
    L,
  );
  add(
    "H4 not given over two pages",
    [
      [...top, h("Medications given"), p("cefepime 2 g IV 12/18/2026 9:00 PM")],
      [
        h("Doses refused"),
        p(
          "ondansetron 4 mg IV 12/17/2026 9:00 PM",
          "famotidine 20 mg IV 12/17/2026 9:00 PM",
          "ketorolac 15 mg IV 12/17/2026 9:00 PM",
        ),
      ],
      [
        h("Doses refused"),
        p("morphine 2 mg IV 12/18/2026 6:00 PM", "heparin 5,000 units subcut 12/18/2026 6:00 PM"),
      ],
    ],
    { g: { cefepime: "2 g|2026-12-18T21:00" } },
  );
  add(
    "H5 home list tops: medicines vanish",
    [
      [...top, h("Your medications")],
      [
        p("losartan 50 mg 1 tablet daily", "furosemide 40 mg 1 tablet daily"),
        p("a. Eat less salt", "b. Rest", "c. Walk", "d. Drink water"),
      ],
      [p("losartan 100 mg 1 tablet daily"), p("Call us", "Any time", "Day or night", "Thank you")],
    ],
    {},
  );
  add(
    "H6 two photos overlap by one line",
    [
      [
        ...top,
        h("Your medications"),
        p(
          "apixaban 5 mg 1 tablet twice daily",
          "atorvastatin 40 mg 1 tablet daily",
          "losartan 50 mg 1 tablet daily",
        ),
      ],
      [
        p(
          "losartan 50 mg 1 tablet daily",
          "furosemide 40 mg 1 tablet daily",
          "amlodipine 5 mg 1 tablet daily",
          "metformin 500 mg 1 tablet twice daily",
        ),
      ],
    ],
    {
      h: {
        apixaban: "5 mg",
        atorvastatin: "40 mg",
        losartan: "50 mg",
        furosemide: "40 mg",
        amlodipine: "5 mg",
        metformin: "500 mg",
      },
    },
  );
  add(
    "H7 daily doses at tops of pages",
    [
      [
        ...top,
        h("Medications given"),
        p(
          "cefepime 2 g IV 12/16/2026 9:00 PM",
          "famotidine 20 mg IV 12/16/2026 9:00 PM",
          "Total for the day: 2",
          "Nurse: K. Tully, RN",
        ),
      ],
      [
        p(
          "cefepime 2 g IV 12/17/2026 9:00 PM",
          "famotidine 20 mg IV 12/17/2026 9:00 PM",
          "Total for the day: 2",
          "Nurse: K. Tully, RN",
        ),
      ],
      [
        p(
          "cefepime 2 g IV 12/18/2026 9:00 PM",
          "famotidine 20 mg IV 12/18/2026 9:00 PM",
          "Total for the day: 2",
          "Nurse: K. Tully, RN",
        ),
      ],
    ],
    {
      g: {
        cefepime: "2 g|2026-12-16T21:00 2026-12-17T21:00 2026-12-18T21:00",
        famotidine: "20 mg|2026-12-16T21:00 2026-12-17T21:00 2026-12-18T21:00",
      },
    },
  );
  add(
    "H8 hydromorphone alone",
    [[...top, h("Medications given"), p("hydromorphone 0.5 mg IV 12/18/2026 9:00 PM")]],
    { g: { hydromorphone: "0.5 mg|2026-12-18T21:00" } },
  );
  // ED times with letters
  add(
    "T1 table with P/A",
    [
      [
        ...top,
        h("Medications given"),
        t(
          ["Medication", "Dose", "Time given"],
          ["ketorolac", "30 mg", "12/18/26 9:15 P"],
          ["ondansetron", "4 mg", "12/18/26 12:20 P"],
          ["famotidine", "20 mg", "12/18/26 8:05 A"],
        ),
      ],
    ],
    {
      g: {
        ketorolac: "30 mg|2026-12-18T21:15",
        ondansetron: "4 mg|2026-12-18T12:20",
        famotidine: "20 mg|2026-12-18T08:05",
      },
    },
  );
  add(
    "T2 a.m. noche",
    [
      [
        title("Instrucciones de alta"),
        p("Fecha de ingreso: 12/14/2026", "Fecha de alta: 12/19/2026"),
        h("Medicamentos administrados"),
        p(
          "ketorolaco 30 mg IV el 18 de diciembre de 2026 a las 9:15 de la noche",
          "ondansetrón 4 mg IV el 18 de diciembre de 2026 a las 6:30 de la tarde",
          "famotidina 20 mg IV el 18 de diciembre de 2026 a las 8:00 de la mañana",
        ),
      ],
    ],
    {
      g: {
        ketorolac: "30 mg|2026-12-18T21:15",
        ondansetron: "4 mg|2026-12-18T18:30",
        famotidine: "20 mg|2026-12-18T08:00",
      },
    },
  );
  // weigh 0
  add(
    "W1 plain list",
    [
      [
        title("Medication List"),
        p("Pia Fictional"),
        t(
          ["Medication", "Dose", "Directions"],
          ["losartan", "50 mg", "1 tablet daily"],
          ["furosemide", "40 mg", "1 tablet every morning"],
        ),
      ],
    ],
    { h: { losartan: "50 mg", furosemide: "40 mg" } },
  );
  add(
    "W2 pharmacy list with allergies, doctor",
    [
      [
        title("My Medicine List"),
        p("Name: Pia Fictional", "Allergies: penicillin"),
        h("Medications"),
        t(
          ["Medicine", "Dose", "When"],
          ["losartan", "50 mg", "morning"],
          ["atorvastatin", "40 mg", "bedtime"],
        ),
        h("My doctors"),
        p("Dr. Reyes 555-0100"),
      ],
    ],
    { h: { losartan: "50 mg", atorvastatin: "40 mg" } },
  );
  add(
    "W3 list with stopped part",
    [
      [
        title("Medication List"),
        h("Current medications"),
        p("losartan 50 mg 1 tablet daily", "furosemide 40 mg 1 tablet daily"),
        h("Stopped medications"),
        p("lisinopril 10 mg 1 tablet daily"),
      ],
    ],
    { h: { losartan: "50 mg", furosemide: "40 mg" } },
  );
  add(
    "W4 list with conditions, doctors, appts",
    [
      [
        title("Care Plan for Pia"),
        h("Medications"),
        p("losartan 50 mg 1 tablet daily", "furosemide 40 mg 1 tablet daily"),
        h("Conditions"),
        p("High blood pressure"),
        h("Care team"),
        p("Dr. Reyes 555-0100"),
        h("Appointments"),
        p("1/5/2027 Dr. Reyes"),
      ],
    ],
    { h: { losartan: "50 mg", furosemide: "40 mg" } },
  );
  add("W5 lab", [
    [
      title("Laboratory Report"),
      p("Collected: 12/14/2026 8:10 AM", "Reported: 12/15/2026"),
      t(
        ["Test", "Result", "Range"],
        ["Glucose", "104 mg/dL", "70-99"],
        ["Potassium", "4.1 mmol/L", "3.5-5.1"],
        ["Vancomycin trough", "14.2 mcg/mL", "10-20"],
      ),
    ],
  ]);
  add("W6 lab with diagnosis, follow-up, results", [
    [
      title("Lab Results"),
      p("Visit Date: 12/14/2026"),
      h("Results"),
      t(["Test", "Result"], ["Digoxin level", "0.9 ng/mL"]),
      h("Diagnosis"),
      p("Atrial fibrillation"),
      h("Follow-up"),
      p("Repeat in 3 months"),
    ],
  ]);
  add("W7 contacts", [
    [
      title("Contacts"),
      h("Care team"),
      t(
        ["Name", "Role", "Phone"],
        ["Dr. Ana Reyes", "Cardiology", "555-0100"],
        ["Bo Fictional", "Pharmacist", "555-0111"],
      ),
      h("Appointments"),
      p("Call 555-0100 to schedule"),
    ],
  ]);
  add(
    "W8 MAR-like home chart",
    [
      [
        title("Weekly Medication Chart"),
        t(
          ["Medicine", "Mon", "Tue", "Wed"],
          ["losartan 50 mg", "8 AM", "8 AM", "8 AM"],
          ["atorvastatin 40 mg", "9 PM", "9 PM", "9 PM"],
        ),
      ],
    ],
    {},
  );
  add(
    "W9 med list w/ last given col (nursing home)",
    [
      [
        title("Medication List"),
        t(
          ["Medication", "Dose", "Frequency", "Last given"],
          ["losartan", "50 mg", "daily", "12/18/2026 9:00 AM"],
          ["atorvastatin", "40 mg", "nightly", "12/17/2026 9:00 PM"],
        ),
      ],
    ],
    { h: { losartan: "50 mg", atorvastatin: "40 mg" } },
  );
  add("W10 vaccine record", [
    [
      title("Immunization Record"),
      t(
        ["Vaccine", "Date given"],
        ["Influenza", "10/01/2026"],
        ["Tetanus and diphtheria toxoids", "03/02/2020"],
      ),
    ],
  ]);
  add(
    "W11 ES list",
    [
      [
        title("Lista de medicamentos"),
        p("losartán 50 mg 1 tableta al día", "metformina 500 mg 1 tableta dos veces al día"),
      ],
    ],
    { h: { losartan: "50 mg", metformin: "500 mg" } },
  );
  add(
    "W12 list + start/stop dates",
    [
      [
        title("Medication List"),
        t(
          ["Medication", "Directions", "Start", "Stop"],
          ["losartan 50 mg", "1 tablet daily", "01/02/2025", ""],
          ["amoxicillin 500 mg", "1 capsule 3 times a day", "12/01/2026", "12/10/2026"],
        ),
      ],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "W13 lab with medications taken",
    [
      [
        title("Laboratory Report"),
        h("Current medications"),
        p("warfarin 5 mg daily"),
        h("Results"),
        p("INR 2.4 12/14/2026 8:10 AM"),
      ],
    ],
    { h: { warfarin: "5 mg" } },
  );
  add(
    "W14 radiology with contrast given",
    [
      [
        title("CT Report"),
        h("Technique"),
        p("Iohexol 100 mL IV was given at 9:12 AM."),
        h("Findings"),
        p("No clot seen."),
        h("Impression"),
        p("Normal."),
      ],
    ],
    {},
  );
  return out;
};
