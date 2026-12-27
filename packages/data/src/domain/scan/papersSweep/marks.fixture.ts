import type { Item, SweepPaper, SweepRight } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// A decimal or a fraction read as a day; other marks and words in given lines and cells
export const papers = (): SweepPaper[] => {
  const out: SweepPaper[] = [];
  const add = (n: string, pages: Item[][], exp: SweepRight = {}, head: string[] = [], foot = "") =>
    out.push([n, pages, head, foot, exp]);
  const top = (a = "12/02/2026", b = "12/09/2026") => [
    title("Discharge Instructions"),
    p("Patient: Pia Fictional", `Admission Date: ${a}`, `Discharge Date: ${b}`),
  ];
  add("D1 12.5 mg, time only", [
    [
      ...top(),
      h("Medications given"),
      p("carvedilol 12.5 mg by mouth 9:00 PM", "furosemide 40 mg by mouth 9:00 PM"),
    ],
  ]);
  add("D2 1.5 mg in January", [
    [
      ...top("01/02/2027", "01/08/2027"),
      h("Medications given"),
      p("bumetanide 1.5 mg IV given at 9:00 PM", "dexamethasone 1.5 mg by mouth every day at 0900"),
    ],
  ]);
  add(
    "D3 decimal with date",
    [
      [
        ...top(),
        h("Medications given"),
        p(
          "carvedilol 12.5 mg by mouth 12/08/2026 9:00 PM",
          "hydromorphone 0.5 mg IV 12/08/2026 9:00 PM",
          "vancomycin 1.25 g IV 12/08/2026 9:00 PM",
        ),
      ],
    ],
    {
      g: {
        carvedilol: "12.5 mg|2026-12-08T21:00",
        hydromorphone: "0.5 mg|2026-12-08T21:00",
        vancomycin: "1.25 g|2026-12-08T21:00",
      },
    },
  );
  add(
    "D4 12.5 mg table cell in time col",
    [
      [
        ...top(),
        h("Medications given"),
        t(
          ["Medication", "Given"],
          ["carvedilol", "12.5 mg 9:00 PM"],
          ["furosemide", "40 mg 12/08/2026 9:00 PM"],
        ),
      ],
    ],
    { g: { furosemide: "40 mg|2026-12-08T21:00" } },
  );
  add("D5 half tablet", [
    [
      ...top("01/01/2027", "01/08/2027"),
      h("Medications given"),
      p("furosemide 40 mg 1/2 tablet 9:00 PM", "lorazepam 1 mg given 1/2 tablet at 2200"),
    ],
  ]);
  add(
    "D6 under a date line",
    [
      [
        ...top(),
        h("Medications given on 12/08/2026"),
        p("carvedilol 12.5 mg by mouth 9:00 PM", "metoprolol tartrate 12.5 mg by mouth 8:00 AM"),
      ],
    ],
    { g: { carvedilol: "12.5 mg|2026-12-08T21:00", metoprolol: "12.5 mg|2026-12-08T08:00" } },
  );
  const G = (head: string[], ...rows: string[][]) => [
    [...top("12/14/2026", "12/19/2026"), h("Medications given"), t(head, ...rows)],
  ];
  const K = ["Medication", "Dose", "Given"];
  const O = ["ondansetron", "4 mg", "12/17/2026 8:00 AM"],
    ok = { g: { ondansetron: "4 mg|2026-12-17T08:00" } };
  add("C1 'off'", G(K, ["cefepime", "2 g", "12/18/2026 9:00 PM off"], O), ok);
  add("C2 strike dashes", G(K, ["cefepime", "2 g", "--12/18/2026 9:00 PM--"], O), ok);
  add("C3 ø", G(K, ["cefepime", "2 g", "12/18/2026 9:00 PM Ø"], O), ok);
  add("C4 dagger", G(K, ["cefepime", "2 g", "12/18/2026 9:00 PM †"], O), ok);
  add("C5 superscript", G(K, ["cefepime", "2 g", "12/18/2026 9:00 PM ²"], O), ok);
  add("C6 hash", G(K, ["cefepime", "2 g", "12/18/2026 2100 #"], O), ok);
  add(
    "C7 yes/no column Admin: No",
    G(
      ["Medication", "Dose", "Time", "Administered"],
      ["cefepime", "2 g", "12/18/2026 9:00 PM", "No"],
      ["ondansetron", "4 mg", "12/17/2026 8:00 AM", "Yes"],
    ),
    ok,
  );
  add(
    "C8 count 0",
    G(
      ["Medication", "Dose", "Time", "Doses given"],
      ["cefepime", "2 g", "12/18/2026 9:00 PM", "0"],
      ["ondansetron", "4 mg", "12/17/2026 8:00 AM", "1"],
    ),
    ok,
  );
  add(
    "C9 Location: home",
    G(
      ["Medication", "Dose", "Given", "Location"],
      ["losartan", "50 mg", "12/14/2026 7:00 AM", "Home"],
      ["ondansetron", "4 mg", "12/17/2026 8:00 AM", "3 West"],
    ),
    ok,
  );
  add(
    "C10 Site col: other patient room",
    G(
      ["Medication", "Dose", "Given", "Indication"],
      ["cefepime", "2 g", "12/18/2026 9:00 PM", "charted in error"],
      O.concat("nausea"),
    ),
    ok,
  );
  add(
    "C11 By: patient refused",
    G(
      ["Medication", "Dose", "Given", "Provider"],
      ["cefepime", "2 g", "12/18/2026 9:00 PM", "cancelled, wrong patient"],
      O.concat("Dr. Reyes"),
    ),
    ok,
  );
  add(
    "C12 Unit col: pre-arrival",
    G(
      ["Medication", "Dose", "Given", "Unit"],
      ["aspirin", "324 mg", "12/14/2026 6:10 AM", "PTA (home)"],
      O.concat("3W"),
    ),
    ok,
  );
  add(
    "C13 Documented col undone",
    G(
      ["Medication", "Dose", "Given", "Documented"],
      ["cefepime", "2 g", "12/18/2026 9:00 PM", "Undone 12/18/2026 9:20 PM"],
      O.concat("12/17/2026 8:01 AM"),
    ),
    ok,
  );
  add(
    "C14 Indication: test dose only",
    G(
      ["Medication", "Dose", "Given", "For"],
      ["cefepime", "2 g", "12/18/2026 9:00 PM", "Not for this patient"],
      O.concat("nausea"),
    ),
    ok,
  );
  add(
    "C15 dose given column blank",
    G(
      ["Medication", "Dose ordered", "Dose given", "Time"],
      ["cefepime", "2 g", "", "12/18/2026 9:00 PM"],
      ["ondansetron", "4 mg", "4 mg", "12/17/2026 8:00 AM"],
    ),
    ok,
  );
  add(
    "C16 two times: given / removed (patch)",
    G(
      ["Medication", "Dose", "On", "Off"],
      ["nitroglycerin patch", "0.4 mg", "12/18/2026 9:00 AM", "12/18/2026 9:00 PM"],
    ),
    { g: { nitroglycerin: "0.4 mg|2026-12-18T09:00" } },
  );
  add(
    "C17 line infusion started/stopped",
    [
      [
        ...top("12/14/2026", "12/19/2026"),
        h("Medications given"),
        p(
          "heparin 25,000 units IV started 12/18/2026 9:00 PM, completed 12/19/2026 6:00 AM",
          "vancomycin 1 g IV 12/18/2026 9:00 PM, done 12/18/2026 10:00 PM",
        ),
      ],
    ],
    { g: { heparin: "25,000 units|2026-12-18T21:00", vancomycin: "1 g|2026-12-18T21:00" } },
  );
  add(
    "C18 Start/End times named Time started, Time completed",
    G(
      ["Medication", "Dose", "Time given", "Time completed"],
      ["vancomycin", "1 g", "12/18/2026 9:00 PM", "12/18/2026 10:00 PM"],
    ),
    { g: { vancomycin: "1 g|2026-12-18T21:00" } },
  );
  add(
    "C19 First dose/Last dose due",
    G(
      ["Medication", "Dose", "Last given", "Next"],
      ["cefepime", "2 g", "12/18/2026 9:00 PM", "12/19/2026 5:00 AM"],
    ),
    { g: { cefepime: "2 g|2026-12-18T21:00" } },
  );
  add(
    "C20 Date + Time ordered + Time given",
    G(
      ["Medication", "Dose", "Date", "Time", "Time given"],
      ["cefepime", "2 g", "12/18/2026", "2100", "2117"],
    ),
    { g: { cefepime: "2 g|2026-12-18T21:17" } },
  );
  add(
    "C21 Dates of last dose at home",
    G(
      ["Medication", "Dose", "Last dose"],
      ["losartan", "50 mg", "12/13/2026 8:00 AM"],
      ["ondansetron", "4 mg", "12/17/2026 8:00 AM"],
    ),
    ok,
  );
  add("S1 before admission by stay", G(K, ["losartan", "50 mg", "12/10/2026 8:00 AM"], O), ok);
  add("S2 year slip", G(K, ["cefepime", "2 g", "12/18/2025 9:00 PM"], O), ok);
  return out;
};
