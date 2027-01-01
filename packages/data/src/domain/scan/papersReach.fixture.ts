import type { FixturePaper } from "./papers.fixture";

import { h, p, paper, t, title } from "./papers.fixture";

// Made-up papers for the layouts a blind set found nothing in: tables whose columns stand in any order, choices
// ticked beside a medicine, what a clinic gave today under headings of its own, and medicines or a stop told in
// sentences. Written for the rules (a fitted set), read with `PAPER_DRUGS`. Nobody and no place in them is real.

export const PAPERS_REACH: readonly FixturePaper[] = [
  {
    id: "ReachActionFirst",
    about: "orders",
    language: "en",
    lines: paper([
      [
        title("Physician Orders"),
        p("Patient: Theo Mockridge", "Date: 11/09/2026 2:15 PM"),
        t(
          ["Action", "How often", "Drug", "Dose", "Route"],
          ["Start", "twice a day", "apixaban", "5 mg", "by mouth"],
          ["Hold", "once a day", "lisinopril", "10 mg", "by mouth"],
          ["Continue", "at bedtime", "atorvastatin", "20 mg", "by mouth"],
          ["D/C", "every 8 hours", "ibuprofen", "600 mg", "by mouth"],
        ),
        h("Follow-up"),
        p("Lab check in 2 weeks."),
      ],
    ]),
    parts: ["visit: Physician Orders", "homeMedicines: Physician Orders", "followUp: Follow-up"],
    home: [
      { name: "Apixaban", strength: "5 mg", directions: "by mouth twice a day", said: "new" },
      { name: "Lisinopril", strength: "10 mg", directions: "by mouth once a day", said: "hold" },
      { name: "Atorvastatin", strength: "20 mg", directions: "by mouth at bedtime", said: "continue" },
      { name: "Ibuprofen", strength: "600 mg", directions: "by mouth every 8 hours", said: "stop" },
    ],
    given: [],
  },
  {
    id: "ReachTickedLines",
    about: "discharge",
    language: "en",
    lines: paper([
      [
        title("Going home after your procedure"),
        p("Name: Oona Testerly", "Procedure date: 10/21/2026"),
        h("Medicines used for your sedation"),
        p("propofol 120 mg IV", "ondansetron 4 mg IV at 10/21/2026 9:05 AM"),
        h("Your regular medicines"),
        p(
          "metoprolol 25 mg  [x] Resume today  [ ] Stop  [ ] New",
          "warfarin 5 mg  [ ] Resume today  [x] Stop  [ ] New",
          "pantoprazole 40 mg  [ ] Resume today  [ ] Stop  [x] New",
          "furosemide 20 mg  [ ] Resume today  [ ] Stop  [ ] New",
        ),
        h("When to call"),
        p("Call if you have bleeding or a fever."),
      ],
    ]),
    parts: [
      "other: Going home after your procedure",
      "given: Medicines used for your sedation",
      "homeMedicines: Your regular medicines",
      "other: When to call",
    ],
    home: [
      { name: "Metoprolol", strength: "25 mg", said: "continue" },
      { name: "Warfarin", strength: "5 mg", said: "stop" },
      { name: "Pantoprazole", strength: "40 mg", said: "new" },
      { name: "Furosemide", strength: "20 mg" },
    ],
    given: [
      { name: "Propofol", amount: "120 mg", doses: [], doubt: true },
      { name: "Ondansetron", amount: "4 mg", doses: ["2026-10-21T09:05"] },
    ],
  },
  {
    id: "ReachTickedColumns",
    about: "afterVisit",
    language: "en",
    lines: paper([
      [
        title("After Visit Summary"),
        p("Patient: Bram Pretendson", "Visit: 09/14/2026"),
        h("Medication plan"),
        t(
          ["Medicine", "Dose", "How to take", "Keep", "Stop", "New"],
          ["amlodipine", "5 mg", "1 tablet every morning", "X", "", ""],
          ["naproxen", "500 mg", "1 tablet twice a day", "", "X", ""],
          ["gabapentin", "100 mg", "1 capsule at bedtime", "", "", "X"],
        ),
      ],
    ]),
    parts: ["visit: After Visit Summary", "homeMedicines: Medication plan"],
    home: [
      { name: "Amlodipine", strength: "5 mg", directions: "1 tablet every morning", said: "continue" },
      { name: "Naproxen", strength: "500 mg", directions: "1 tablet twice a day", said: "stop" },
      { name: "Gabapentin", strength: "100 mg", directions: "1 capsule at bedtime", said: "new" },
    ],
    given: [],
  },
  {
    id: "ReachFrequencyFirst",
    about: "discharge",
    language: "en",
    lines: paper([
      [
        title("Transfer Summary"),
        p("Resident: Ilse Fabricant", "Admitted: 08/02/2026", "Transferred: 08/06/2026"),
        h("Medicines to go on with"),
        t(
          ["Frequency", "Last given", "Medication", "Strength", "Route"],
          ["every morning", "08/06/2026 8:10 AM", "furosemide", "40 mg", "by mouth"],
          ["twice a day", "08/06/2026 8:10 AM", "metoprolol", "50 mg", "by mouth"],
          ["at bedtime", "08/05/2026 9:00 PM", "atorvastatin", "20 mg", "by mouth"],
        ),
        h("Care team"),
        p("Rowan Placeholder, NP"),
      ],
    ]),
    parts: ["visit: Transfer Summary", "homeMedicines: Medicines to go on with", "careTeam: Care team"],
    home: [
      { name: "Furosemide", strength: "40 mg", directions: "by mouth every morning" },
      { name: "Metoprolol", strength: "50 mg", directions: "by mouth twice a day" },
      { name: "Atorvastatin", strength: "20 mg", directions: "by mouth at bedtime" },
    ],
    given: [],
    stay: { from: "2026-08-02", to: "2026-08-06" },
  },
  {
    id: "ReachDoneInOffice",
    about: "afterVisit",
    language: "en",
    lines: paper([
      [
        title("Visit Summary"),
        p("Patient: Noor Imaginary", "Visit date: 07/08/2026"),
        h("Done in the office"),
        t(
          ["Medicine", "Amount", "Time"],
          ["ketorolac", "30 mg", "07/08/2026 10:20 AM"],
          ["ondansetron", "4 mg", "07/08/2026 10:25 AM"],
        ),
        h("Medications"),
        t(
          ["Medicine", "Dose", "Directions"],
          ["prednisone", "10 mg", "1 tablet daily with food"],
          ["amlodipine", "5 mg", "1 tablet daily"],
        ),
        h("Next steps"),
        p("Stop taking amlodipine until your blood pressure is checked again."),
      ],
    ]),
    parts: [
      "visit: Visit Summary",
      "given: Done in the office",
      "homeMedicines: Medications",
      "followUp: Next steps",
    ],
    home: [
      { name: "Prednisone", strength: "10 mg", directions: "1 tablet daily with food" },
      { name: "Amlodipine", strength: "5 mg", directions: "1 tablet daily", said: "stop" },
    ],
    given: [
      { name: "Ketorolac", amount: "30 mg", doses: ["2026-07-08T10:20"] },
      { name: "Ondansetron", amount: "4 mg", doses: ["2026-07-08T10:25"] },
    ],
  },
  {
    id: "ReachInfusion",
    about: "afterVisit",
    language: "en",
    lines: paper([
      [
        title("After Visit Summary"),
        p("Patient: Piet Notreal", "Visit: 06/17/2026"),
        h("Given during today's infusion"),
        p(
          "vancomycin 1 g IV, started 06/17/2026 1:00 PM",
          "acetaminophen 650 mg by mouth, 06/17/2026 12:30 PM",
        ),
        h("Treatment in clinic"),
        p("heparin 500 units IV, 06/17/2026 2:40 PM"),
        h("At home"),
        p("Rest today and drink water."),
      ],
    ]),
    parts: [
      "visit: After Visit Summary",
      "given: Given during today's infusion",
      "given: Treatment in clinic",
      "other: At home",
    ],
    home: [],
    given: [
      { name: "Vancomycin", amount: "1 g", doses: ["2026-06-17T13:00"] },
      { name: "Acetaminophen", amount: "650 mg", doses: ["2026-06-17T12:30"] },
      { name: "Heparin", amount: "500 units", doses: ["2026-06-17T14:40"] },
    ],
  },
  {
    id: "ReachProse",
    about: "discharge",
    language: "en",
    lines: paper([
      [
        title("Discharge Summary"),
        p("Patient: Greta Unreal", "Admitted: 05/03/2026", "Discharged: 05/07/2026"),
        h("Hospital course"),
        p(
          "You came in with a chest infection and were treated with ceftriaxone",
          "2 g by IV for three days. Your breathing got better each day.",
        ),
        h("Plan"),
        p(
          "At home, start cephalexin 500 mg four times a day for 5 days, and",
          "continue metoprolol 25 mg twice a day. We raised your furosemide from",
          "20 mg to 40 mg once a day. Stop taking lisinopril until your kidney",
          "blood test is back. You may use acetaminophen 500 mg every 6 hours as",
          "needed for pain.",
        ),
        h("About chest infections"),
        p("Do not take naproxen 220 mg with alcohol.", "Guaifenesin 400 mg may loosen a cough."),
      ],
    ]),
    parts: [
      "visit: Discharge Summary",
      "other: Hospital course",
      "followUp: Plan",
      "other: About chest infections",
    ],
    leaflet: ["Naproxen"],
    home: [
      { name: "Cephalexin", strength: "500 mg", directions: "four times a day for 5 days", said: "new" },
      { name: "Metoprolol", strength: "25 mg", directions: "twice a day", said: "continue" },
      { name: "Furosemide", strength: "40 mg", directions: "once a day", said: "change", was: "20 mg" },
      { name: "Lisinopril", said: "stop" },
      { name: "Acetaminophen", strength: "500 mg", directions: "every 6 hours as needed for pain" },
    ],
    given: [{ name: "Ceftriaxone", amount: "2 g", doses: [], doubt: true }],
    stay: { from: "2026-05-03", to: "2026-05-07" },
  },
  {
    id: "ReachIndicaciones",
    about: "orders",
    language: "es",
    lines: paper([
      [
        title("Indicaciones de la consulta"),
        p("Paciente: Lidia Ficticia", "Fecha: 04/22/2026"),
        h("Aplicado en el consultorio"),
        p("ketorolac 30 mg intramuscular, 04/22/2026 11:15"),
        h("Medicamentos"),
        t(
          ["Acción", "Frecuencia", "Medicamento", "Dosis"],
          ["Iniciar", "cada 12 horas", "cephalexin", "500 mg"],
          ["Suspender", "cada 8 horas", "ibuprofen", "400 mg"],
          ["Continuar", "una vez al día", "amlodipine", "5 mg"],
        ),
      ],
    ]),
    parts: [
      "visit: Indicaciones de la consulta",
      "given: Aplicado en el consultorio",
      "homeMedicines: Medicamentos",
    ],
    home: [
      { name: "Cephalexin", strength: "500 mg", directions: "cada 12 horas", said: "new" },
      { name: "Ibuprofen", strength: "400 mg", directions: "cada 8 horas", said: "stop" },
      { name: "Amlodipine", strength: "5 mg", directions: "una vez al día", said: "continue" },
    ],
    given: [{ name: "Ketorolac", amount: "30 mg", doses: ["2026-04-22T11:15"] }],
  },
  {
    // Each choice a line of its own, its box before the word: an unticked one is no row.
    id: "ReachBoxLines",
    about: "orders",
    language: "en",
    lines: paper([
      [
        title("Physician Orders"),
        p("Patient: Milo Pretend", "Date: 02/11/2027 9:20 AM"),
        p(
          "[x] Continue: metoprolol 25 mg by mouth twice a day",
          "[ ] Start: apixaban 5 mg by mouth twice a day",
          "[x] Stop: ibuprofen 600 mg",
          "[ ] Hold: lisinopril 10 mg",
          "[x] Start: pantoprazole 40 mg by mouth once a day",
        ),
        h("Follow-up"),
        p("[ ] Lab check in 2 weeks", "[x] See your own doctor in 1 week"),
      ],
    ]),
    parts: ["visit: Physician Orders", "homeMedicines: Physician Orders", "followUp: Follow-up"],
    home: [
      { name: "Metoprolol", strength: "25 mg", directions: "by mouth twice a day", said: "continue" },
      { name: "Ibuprofen", strength: "600 mg", said: "stop" },
      { name: "Pantoprazole", strength: "40 mg", directions: "by mouth once a day", said: "new" },
    ],
    given: [],
  },
  {
    // The choices under each medicine, a line each.
    id: "ReachBoxesUnder",
    about: "discharge",
    language: "en",
    lines: paper([
      [
        title("Discharge Instructions"),
        p("Patient: Una Invented", "Discharged: 01/16/2027"),
        h("Your medicines"),
        p(
          "metoprolol 25 mg twice a day",
          "[x] Continue",
          "[ ] Stop",
          "naproxen 500 mg twice a day",
          "[ ] Continue",
          "[x] Stop",
        ),
        h("Next steps"),
        p("See your doctor in 1 week."),
      ],
    ]),
    parts: ["visit: Discharge Instructions", "homeMedicines: Your medicines", "followUp: Next steps"],
    home: [
      { name: "Metoprolol", strength: "25 mg", directions: "twice a day", said: "continue" },
      { name: "Naproxen", strength: "500 mg", directions: "twice a day", said: "stop" },
    ],
    given: [],
  },
  {
    // The table stands under a line of allergies, with no heading of its own.
    id: "ReachUnderAllergies",
    about: "orders",
    language: "en",
    lines: paper([
      [
        title("Transfer Orders"),
        p("Resident: Hal Fabricated", "Date: 03/04/2027", "Allergies: penicillin (hives)"),
        t(
          ["Action", "Medication", "Dose", "Route", "Frequency"],
          ["CONTINUE", "furosemide", "40 mg", "by mouth", "every morning"],
          ["STOP", "naproxen", "500 mg", "by mouth", "twice a day"],
          ["NEW", "apixaban", "5 mg", "by mouth", "twice a day"],
        ),
        h("Care team"),
        p("Rowan Placeholder, NP"),
      ],
    ]),
    parts: ["visit: Transfer Orders", "allergies: Allergies", "careTeam: Care team"],
    home: [
      { name: "Furosemide", strength: "40 mg", directions: "by mouth every morning", said: "continue" },
      { name: "Naproxen", strength: "500 mg", directions: "by mouth twice a day", said: "stop" },
      { name: "Apixaban", strength: "5 mg", directions: "by mouth twice a day", said: "new" },
    ],
    given: [],
  },
  {
    // A table under a heading of changes, one under how to take them, and an old dose beside the new.
    id: "ReachOldAndNew",
    about: "discharge",
    language: "en",
    lines: paper([
      [
        title("Discharge Instructions"),
        p("Patient: Ivo Nobody", "Discharged: 04/09/2027"),
        h("Medication changes"),
        t(
          ["Medication", "Old dose", "New dose"],
          ["furosemide", "20 mg once a day", "40 mg once a day"],
          ["lisinopril", "10 mg once a day", "STOP"],
          ["apixaban", "none", "5 mg twice a day"],
        ),
        h("How to take your medicines"),
        t(
          ["When to take", "Medicine", "Strength"],
          ["every morning", "metoprolol", "50 mg"],
          ["at bedtime", "atorvastatin", "20 mg"],
        ),
      ],
    ]),
    parts: [
      "visit: Discharge Instructions",
      "medicineChanges: Medication changes",
      "homeMedicines: How to take your medicines",
    ],
    home: [
      { name: "Furosemide", strength: "40 mg", directions: "once a day", said: "change", was: "20 mg" },
      { name: "Lisinopril", strength: "10 mg", directions: "once a day", said: "stop" },
      { name: "Apixaban", strength: "5 mg", directions: "twice a day", said: "new" },
      { name: "Metoprolol", strength: "50 mg", directions: "every morning" },
      { name: "Atorvastatin", strength: "20 mg", directions: "at bedtime" },
    ],
    given: [],
  },
  {
    // What was given, under words no list of headings has, and in sentences; stops told after the name.
    id: "ReachToldGiven",
    about: "emergency",
    language: "en",
    lines: paper([
      [
        title("Visit Summary"),
        p("Patient: Fern Imaginary", "Visit date: 05/12/2027"),
        h("Medicines we gave you"),
        p("ondansetron 4 mg by mouth 05/12/2027 3:10 PM", "acetaminophen 650 mg by mouth 05/12/2027 3:15 PM"),
        h("What happened"),
        p(
          "You came in with back pain. You were given ketorolac 30 mg IV at",
          "4:05 PM and felt better. We also gave you 2 mg of morphine.",
          "Your lisinopril was stopped because your blood pressure was low.",
        ),
        h("Stop taking"),
        p("ibuprofen, naproxen"),
      ],
    ]),
    parts: [
      "visit: Visit Summary",
      "given: Medicines we gave you",
      "other: What happened",
      "medicineChanges/stop: Stop taking",
    ],
    home: [
      { name: "Ibuprofen", said: "stop" },
      { name: "Naproxen", said: "stop" },
      { name: "Lisinopril", said: "stop" },
    ],
    given: [
      { name: "Ondansetron", amount: "4 mg", doses: ["2027-05-12T15:10"] },
      { name: "Acetaminophen", amount: "650 mg", doses: ["2027-05-12T15:15"] },
      { name: "Ketorolac", amount: "30 mg", doses: ["2027-05-12T16:05"], doubt: true },
      { name: "Morphine", amount: "2 mg", doses: [], doubt: true },
    ],
  },
  {
    // What was given, the time first; then a numbered list for home under words in no larger print.
    id: "ReachNumberedHome",
    about: "emergency",
    language: "en",
    lines: paper([
      [
        title("Emergency Department Discharge Instructions"),
        p("Patient: Wes Unreal", "Arrived: 08/21/2027", "Discharged: 08/21/2027"),
        h("Medications given in the emergency department"),
        t(
          ["Time", "Medication", "Amount", "Route"],
          ["08/21/2027 2:05 PM", "ketorolac", "15 mg", "IV"],
          ["08/21/2027 2:10 PM", "ondansetron", "4 mg", "IV"],
        ),
        p(
          "Take at home",
          "1. Naproxen 500 mg - 1 tablet twice a day with food (NEW)",
          "2. Pantoprazole 40 mg - 1 tablet every morning (NEW)",
          "3. Lisinopril 10 mg - 1 tablet daily (HOLD)",
        ),
      ],
    ]),
    parts: [
      "visit: Emergency Department Discharge Instructions",
      "given: Medications given in the emergency department",
      "homeMedicines: Take at home",
    ],
    home: [
      { name: "Naproxen", strength: "500 mg", said: "new" },
      { name: "Pantoprazole", strength: "40 mg", said: "new" },
      { name: "Lisinopril", strength: "10 mg", said: "hold" },
    ],
    given: [
      { name: "Ketorolac", amount: "15 mg", doses: ["2027-08-21T14:05"] },
      { name: "Ondansetron", amount: "4 mg", doses: ["2027-08-21T14:10"] },
    ],
  },
  {
    // A table of the stay with a column of what became of each.
    id: "ReachGivenStatus",
    about: "discharge",
    language: "en",
    lines: paper([
      [
        title("Discharge Summary"),
        p("Patient: Lena Notanyone", "Admitted: 06/01/2027", "Discharged: 06/04/2027"),
        h("Medications you received during your stay"),
        t(
          ["Medication", "Dose", "Route", "Frequency", "First dose", "Last dose", "Status"],
          [
            "vancomycin",
            "1 g",
            "IV",
            "every 12 hours",
            "06/01/2027 9:00 PM",
            "06/03/2027 9:00 AM",
            "Stopped",
          ],
          [
            "metoprolol",
            "25 mg",
            "by mouth",
            "twice a day",
            "06/02/2027 8:00 AM",
            "06/04/2027 8:00 AM",
            "Continue",
          ],
          ["morphine", "2 mg", "IV", "as needed", "", "", "Not given"],
        ),
        h("How often to take your medicines"),
        t(
          ["How often", "Last given", "Medicine and dose"],
          ["twice a day", "06/04/2027 8:00 AM", "metoprolol 25 mg"],
          ["at bedtime", "06/03/2027 9:00 PM", "atorvastatin 20 mg"],
        ),
      ],
    ]),
    parts: [
      "visit: Discharge Summary",
      "given: Medications you received during your stay",
      "homeMedicines: How often to take your medicines",
    ],
    home: [
      { name: "Metoprolol", strength: "25 mg", directions: "twice a day" },
      { name: "Atorvastatin", strength: "20 mg", directions: "at bedtime" },
    ],
    given: [
      { name: "Vancomycin", amount: "1 g", doses: ["2027-06-01T21:00", "2027-06-03T09:00"] },
      { name: "Metoprolol", amount: "25 mg", doses: ["2027-06-02T08:00", "2027-06-04T08:00"] },
    ],
    stay: { from: "2027-06-01", to: "2027-06-04" },
  },
  {
    // A column of notes that says to stop, last in a table; a timed note under a table of doses.
    id: "ReachNotesLast",
    about: "afterVisit",
    language: "en",
    lines: paper([
      [
        title("After Visit Summary"),
        p("Patient: Otis Pretend", "Visit date: 09/30/2027"),
        h("Medications given in clinic"),
        t(
          ["Time", "Medication", "Dose", "Route"],
          ["9:15 AM", "ceftriaxone", "1 g", "IM"],
          ["9:20 AM", "acetaminophen", "650 mg", "by mouth"],
        ),
        p("Blood pressure checked again in clinic at 10:05 AM and it was better."),
        h("Your medicines"),
        t(
          ["When", "Medicine", "Strength", "Amount", "Notes"],
          ["once a day", "pantoprazole", "40 mg", "1 tablet", "Stop"],
          ["twice a day", "metoprolol", "25 mg", "1 tablet", "Continue"],
          ["at bedtime", "gabapentin", "100 mg", "1 capsule", "New"],
        ),
        h("Before your next visit"),
        p("Bring this paper with you."),
      ],
    ]),
    parts: [
      "visit: After Visit Summary",
      "given: Medications given in clinic",
      "homeMedicines: Your medicines",
      "other: Before your next visit",
    ],
    home: [
      { name: "Pantoprazole", strength: "40 mg", said: "stop" },
      { name: "Metoprolol", strength: "25 mg", said: "continue" },
      { name: "Gabapentin", strength: "100 mg", said: "new" },
    ],
    given: [
      { name: "Ceftriaxone", amount: "1 g", doses: ["2027-09-30T09:15"] },
      { name: "Acetaminophen", amount: "650 mg", doses: ["2027-09-30T09:20"] },
    ],
  },
  {
    id: "ReachHoldReason",
    about: "discharge",
    language: "en",
    lines: paper([
      [
        title("Discharge Instructions"),
        p("Patient: Pia Fictional", "Discharged: 10/02/2027"),
        h("Medications"),
        p(
          "1. Metoprolol 25 mg tablet - 1 tablet twice a day",
          "2. Lisinopril 10 mg tablet - HOLD. Do not take until your follow-up visit.",
        ),
        h("Follow-up"),
        p("See your doctor in 1 week."),
      ],
    ]),
    parts: ["visit: Discharge Instructions", "homeMedicines: Medications", "followUp: Follow-up"],
    home: [
      { name: "Metoprolol", strength: "25 mg" },
      { name: "Lisinopril", strength: "10 mg", said: "hold" },
    ],
    given: [],
  },
];

/** `PAPER_DRUGS` lacks these. */
export const REACH_DRUGS: readonly string[] = ["Propofol", "Guaifenesin"];
