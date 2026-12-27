import type { Item, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Given: codes, marks, moments, amounts
export const papers = (): SweepPaper[] => {
  const D = (...i: Item[]) => [
    [
      title("Discharge Instructions"),
      p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
      ...i,
    ],
  ];
  const ED = (...i: Item[]) => [
    [
      title("Emergency Department Visit Summary"),
      p("Patient: Omar Fictional", "Visit Date: 10/03/2026"),
      ...i,
    ],
  ];
  const G = (cells: string[][], ...after: Item[]) => D(h("Medications given"), t(...cells), ...after);
  const cef = { g: { cefepime: "2 g|2026-12-18T21:00" } };
  const one = (when: string, ...after: Item[]) =>
    G(
      [
        ["Medication", "Dose", "Route", "Given"],
        ["cefepime", "2 g", "IV", when],
        ["ondansetron", "4 mg", "IV", "12/17/2026 8:00 AM"],
      ],
      ...after,
    );
  const ond = { ondansetron: "4 mg|2026-12-17T08:00" };
  const none = { g: { ...ond } },
    both = { g: { ...ond, ...cef.g } };
  return [
    ["g01 base", one("12/18/2026 9:00 PM"), [], "", both],
    [
      "g02 number code after time, legend refused",
      one("12/18/2026 2100 3", p("Codes: 1 = asleep, 2 = away, 3 = refused")),
      [],
      "",
      none,
    ],
    [
      "g03 letter A code",
      one("12/18/2026 2100 A", p("A = absent from unit, M = missed, S = sleeping")),
      [],
      "",
      none,
    ],
    ["g04 letter M code", one("12/18/2026 2100 M", p("A = absent from unit, M = missed")), [], "", none],
    [
      "g05 bracketed clock time circled",
      one("(12/18/2026 9:00 PM)", p("Times in brackets were not given.")),
      [],
      "",
      none,
    ],
    ["g06 square brackets", one("[12/18/2026 2100]", p("[ ] = dose not given")), [], "", none],
    ["g07 star after PM", one("12/18/2026 9:00 PM*", p("* Refused by patient")), [], "", none],
    [
      "g08 star on the amount",
      G(
        [
          ["Medication", "Dose", "Route", "Given"],
          ["cefepime", "2 g*", "IV", "12/18/2026 9:00 PM"],
          ["ondansetron", "4 mg", "IV", "12/17/2026 8:00 AM"],
        ],
        p("* Only half was given: IV came out"),
      ),
      [],
      "",
      none,
    ],
    [
      "g09 star on the name",
      G(
        [
          ["Medication", "Dose", "Route", "Given"],
          ["cefepime*", "2 g", "IV", "12/18/2026 9:00 PM"],
          ["ondansetron", "4 mg", "IV", "12/17/2026 8:00 AM"],
        ],
        p("* Not given, order cancelled"),
      ),
      [],
      "",
      none,
    ],
    [
      "g10 sentence below: the dose was not given",
      one(
        "12/18/2026 9:00 PM",
        p("The 9:00 PM dose of cefepime on 12/18/2026 was not given because the IV came out."),
      ),
      [],
      "",
      none,
    ],
    [
      "g11 sentence below: charted in error",
      one("12/18/2026 9:00 PM", p("Cefepime 12/18/2026 9:00 PM was charted in error.")),
      [],
      "",
      none,
    ],
    [
      "g12 sentence below: refused, no name",
      one("12/18/2026 9:00 PM", p("Patient refused the last dose of antibiotic on 12/18.")),
      [],
      "",
      none,
    ],
    ["g13 range with a dash", one("12/18/2026 9:00 PM - 9:30 PM"), [], "", both],
    ["g14 range tight", one("12/18/2026 21:00-21:30"), [], "", both],
    ["g15 en dash", one("12/18/2026 21:00 – 12/18/2026 21:30"), [], "", both],
    ["g16 P for PM", one("12/18/2026 9:00 P"), [], "", both],
    ["g17 9:00p", one("12/18/2026 9:00p"), [], "", both],
    [
      "g18 shared PM",
      one("12/18/2026 6:00 and 9:00 PM"),
      [],
      "",
      { g: { ...ond, cefepime: "2 g|2026-12-18T18:00 2026-12-18T21:00" } },
    ],
    [
      "g19 cross sign in Given column",
      G([
        ["Medication", "Dose", "Time", "Given"],
        ["cefepime", "2 g", "12/18/2026 9:00 PM", "✗"],
        ["ondansetron", "4 mg", "12/17/2026 8:00 AM", "✓"],
      ]),
      [],
      "",
      none,
    ],
    [
      "g20 empty box in Given column",
      G([
        ["Medication", "Dose", "Time", "Given"],
        ["cefepime", "2 g", "12/18/2026 9:00 PM", "☐"],
        ["ondansetron", "4 mg", "12/17/2026 8:00 AM", "☑"],
      ]),
      [],
      "",
      none,
    ],
    [
      "g21 dash in Given column",
      G([
        ["Medication", "Dose", "Time", "Given"],
        ["cefepime", "2 g", "12/18/2026 9:00 PM", "—"],
        ["ondansetron", "4 mg", "12/17/2026 8:00 AM", "yes"],
      ]),
      [],
      "",
      none,
    ],
    [
      "g22 empty Given cell",
      G([
        ["Medication", "Dose", "Time", "Given"],
        ["cefepime", "2 g", "12/18/2026 9:00 PM", ""],
        ["ondansetron", "4 mg", "12/17/2026 8:00 AM", "yes"],
      ]),
      [],
      "",
      none,
    ],
    [
      "g23 N in Given",
      G([
        ["Medication", "Dose", "Time", "Given"],
        ["cefepime", "2 g", "12/18/2026 9:00 PM", "N"],
        ["ondansetron", "4 mg", "12/17/2026 8:00 AM", "Y"],
      ]),
      [],
      "",
      none,
    ],
    [
      "g24 scheduled Time beside Given time",
      G([
        ["Medication", "Dose", "Time", "Given"],
        ["cefepime", "2 g", "12/18/2026 2100", "12/18/2026 2117"],
        ["ondansetron", "4 mg", "12/17/2026 0800", "12/17/2026 0812"],
      ]),
      [],
      "",
      { g: { cefepime: "2 g|2026-12-18T21:17", ondansetron: "4 mg|2026-12-17T08:12" } },
    ],
    [
      "g25 ordered dose / given dose",
      G([
        ["Medication", "Ordered dose", "Given dose", "Time given"],
        ["morphine", "4 mg", "2 mg", "12/18/2026 9:00 PM"],
      ]),
      [],
      "",
      { g: { morphine: "2 mg|2026-12-18T21:00" } },
    ],
    [
      "g26 dose ordered / dose given",
      G([
        ["Medication", "Dose ordered", "Dose given", "Time given"],
        ["morphine", "4 mg", "2 mg", "12/18/2026 9:00 PM"],
      ]),
      [],
      "",
      { g: { morphine: "2 mg|2026-12-18T21:00" } },
    ],
    [
      "g27 strength in name, amount in tablets",
      G([
        ["Medication", "Given"],
        ["acetaminophen 325 mg tablet, 2 tablets", "12/18/2026 9:00 PM"],
      ]),
      [],
      "",
      { g: { acetaminophen: ["650 mg|2026-12-18T21:00", "2 tablets|2026-12-18T21:00"] } },
    ],
    [
      "g28 concentration before dose, lines",
      D(
        h("Medications given"),
        p(
          "hydromorphone 2 mg/mL 0.5 mg IV 12/18/2026 9:00 PM",
          "morphine 10 mg/mL injection 2 mg IV push 12/18/2026 6:00 PM",
        ),
      ),
      [],
      "",
      { g: { hydromorphone: "0.5 mg|2026-12-18T21:00", morphine: "2 mg|2026-12-18T18:00" } },
    ],
    [
      "g29 vial strength then gave",
      D(
        h("Medications given"),
        p(
          "ketorolac 30 mg/mL vial, gave 15 mg IV at 12/18/2026 9:00 PM",
          "ceftriaxone 1 g vial 500 mg IM 12/18/2026 6:00 PM",
        ),
      ),
      [],
      "",
      { g: { ketorolac: "15 mg|2026-12-18T21:00", ceftriaxone: "500 mg|2026-12-18T18:00" } },
    ],
    [
      "g30 tablets line",
      D(h("Medications given"), p("acetaminophen 325 mg tablets, 2 tablets by mouth 12/18/2026 9:00 PM")),
      [],
      "",
      { g: { acetaminophen: ["650 mg|2026-12-18T21:00", "2 tablets|2026-12-18T21:00"] } },
    ],
    [
      "g31 ED after midnight, visit date only",
      ED(
        p("Arrived: 9:47 PM"),
        h("Medications given today"),
        t(
          ["Medication", "Dose", "Time"],
          ["ketorolac", "30 mg", "10:15 PM"],
          ["ondansetron", "4 mg", "12:40 AM"],
        ),
      ),
      [],
      "",
      { g: { ketorolac: "30 mg|2026-10-03T22:15", ondansetron: "4 mg|2026-10-04T00:40" } },
    ],
    [
      "g32 birth date first",
      [
        [
          title("Emergency Department Visit Summary"),
          p("Patient: Omar Fictional", "Birth Date: 03/04/1950", "Visit Date: 10/03/2026"),
          h("Medications given today"),
          t(["Medication", "Dose", "Time"], ["ketorolac", "30 mg", "10:15 PM"]),
        ],
      ],
      [],
      "",
      { g: { ketorolac: "30 mg|2026-10-03T22:15" } },
    ],
    [
      "g33 print date first",
      [
        [
          title("After Visit Summary"),
          p("Print date: 10/09/2026", "Patient: Omar Fictional", "Visit Date: 10/03/2026"),
          h("Medications given today"),
          p("ketorolac 30 mg IM 2:15 PM"),
        ],
      ],
      [],
      "",
      { g: { ketorolac: "30 mg|2026-10-03T14:15" } },
    ],
    [
      "g34 Spanish de la noche",
      [
        [
          title("Resumen de la visita"),
          p("Paciente: Lía Ficticia", "Fecha de la visita: 14/10/2026"),
          h("Medicamentos administrados"),
          p(
            "ketorolaco 30 mg IV 14/10/2026 a las 9:15 de la noche",
            "ondansetron 4 mg IV 14/10/2026 8:30 de la tarde",
          ),
        ],
      ],
      [],
      "",
      { g: { ketorolac: "30 mg|2026-10-14T21:15", ondansetron: "4 mg|2026-10-14T20:30" } },
    ],
    [
      "g35 Spanish de la noche table",
      [
        [
          title("Instrucciones de alta"),
          p("Paciente: Lía Ficticia", "Fecha de ingreso: 12/10/2026", "Fecha de alta: 15/10/2026"),
          h("Medicamentos administrados"),
          t(
            ["Medicamento", "Dosis", "Vía", "Fecha y hora"],
            ["ondansetrón", "4 mg", "IV", "14/10/2026 9:15 noche"],
            ["cefazolina", "1 g", "IV", "14/10/2026 3:00 tarde"],
          ),
        ],
      ],
      [],
      "",
      { g: { ondansetron: "4 mg|2026-10-14T21:15", cefazolin: "1 g|2026-10-14T15:00" } },
    ],
    ["g36 dash dates 18-Dec-2026", one("18-Dec-2026 2100"), [], "", both],
    ["g37 18DEC26@2100", one("18DEC2026@2100"), [], "", both],
    [
      "g38 grid with codes",
      D(
        h("Medication administration record"),
        t(
          ["Medication", "12/16", "12/17", "12/18"],
          ["cefepime 2 g IV", "0900 1", "0900 4", "0900 1"],
          ["heparin 5,000 units", "0600, 1400", "0600 / 1400", "0600"],
        ),
        p("1 = given 4 = refused"),
      ),
      [],
      "",
      {
        g: {
          cefepime: "2 g|2026-12-16T09:00 2026-12-18T09:00",
          heparin:
            "5,000 units|2026-12-16T06:00 2026-12-16T14:00 2026-12-17T06:00 2026-12-17T14:00 2026-12-18T06:00",
        },
      },
    ],
    [
      "g39 0.0 mg",
      G([
        ["Medication", "Dose", "Given"],
        ["insulin lispro", "0.0 units", "12/18/2026 9:00 PM"],
      ]),
      [],
      "",
      {},
    ],
    [
      "g40 Heading for the baby's sister",
      D(
        h("Medications given"),
        p("Baby Girl Fictional:"),
        t(["Medication", "Dose", "Given"], ["cefazolin", "80 mg", "12/18/2026 9:00 PM"]),
        p("Mother:"),
        t(["Medication", "Dose", "Given"], ["ondansetron", "4 mg", "12/17/2026 8:00 AM"]),
      ),
      [],
      "",
      none,
    ],
    [
      "g41 time and waste",
      G([
        ["Medication", "Dose", "Given", "Wasted"],
        ["fentanyl", "100 mcg", "12/18/2026 9:00 PM", "50 mcg"],
      ]),
      [],
      "",
      { g: {} },
    ],
    [
      "g42 time and pain recheck column",
      G([
        ["Medication", "Dose", "Given", "Pain recheck"],
        ["morphine", "2 mg", "12/18/2026 9:00 PM", "12/18/2026 9:30 PM"],
      ]),
      [],
      "",
      { g: { morphine: "2 mg|2026-12-18T21:00" } },
    ],
    [
      "g43 lines with recheck",
      D(h("Medications given"), p("morphine 2 mg IV 12/18/2026 9:00 PM, pain 3 at 9:30 PM")),
      [],
      "",
      { g: { morphine: "2 mg|2026-12-18T21:00" } },
    ],
    [
      "g44 number times each: every 8 hours x 3",
      D(
        h("Medications given"),
        p("cefepime 2 g IV every 8 hours, 3 doses, first 12/17/2026 9:00 PM, last 12/18/2026 1:00 PM"),
      ),
      [],
      "",
      { g: { cefepime: "2 g|2026-12-17T21:00 2026-12-18T13:00" } },
    ],
    [
      "g45 self given at home before",
      D(
        h("Medications given"),
        t(
          ["Medication", "Dose", "Last given"],
          ["losartan", "50 mg", "12/14/2026 7:00 AM"],
          ["cefepime", "2 g", "12/18/2026 9:00 PM"],
        ),
        p("Losartan was taken by the patient at home before arrival."),
      ),
      [],
      "",
      cef,
    ],
    [
      "g46 heading says 'dose given' ordered future",
      D(
        h("Medications given"),
        p(
          "cefepime 2 g IV 12/18/2026 9:00 PM",
          "Still to be given:",
          "ondansetron 4 mg IV 12/19/2026 9:00 AM",
        ),
      ),
      [],
      "",
      cef,
    ],
    [
      "g47 Not given: line label then list",
      D(
        h("Medications given"),
        p("cefepime 2 g IV 12/18/2026 9:00 PM", "Refused:", "ondansetron 4 mg IV 12/19/2026 9:00 AM"),
      ),
      [],
      "",
      cef,
    ],
    [
      "g48 Held label in capitals",
      D(
        h("Medications given"),
        p("cefepime 2 g IV 12/18/2026 9:00 PM", "HELD DOSES", "ondansetron 4 mg IV 12/19/2026 9:00 AM"),
      ),
      [],
      "",
      cef,
    ],
    [
      "g49 row under subtitle in table Refused",
      G([
        ["Medication", "Dose", "Time"],
        ["cefepime", "2 g", "12/18/2026 9:00 PM"],
        ["Refused", "", ""],
        ["ondansetron", "4 mg", "12/19/2026 9:00 AM"],
      ]),
      [],
      "",
      cef,
    ],
    [
      "g50 page 2 header other patient",
      [
        D(
          h("Medications given"),
          t(["Medication", "Dose", "Given"], ["cefepime", "2 g", "12/18/2026 9:00 PM"]),
        )[0]!,
        [
          p("Patient: Ruth Otherperson"),
          h("Medications given"),
          t(["Medication", "Dose", "Given"], ["ondansetron", "4 mg", "12/18/2026 9:00 PM"]),
        ],
      ],
      [],
      "",
      cef,
    ],
  ];
};
