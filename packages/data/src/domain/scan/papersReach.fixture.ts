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
      { name: "Lisinopril", strength: "10 mg", directions: "by mouth once a day", said: "stop" },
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
      "other: Plan",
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
    given: [],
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
];

/** `PAPER_DRUGS` lacks these. */
export const REACH_DRUGS: readonly string[] = ["Propofol", "Guaifenesin"];
