import type { Item, SweepPaper, SweepRight } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Two columns, side notes, unusual headings with no box of their own
export const papers = (): SweepPaper[] => {
  const out: SweepPaper[] = [];
  const add = (n: string, items: Item[], exp: SweepRight = {}) =>
    out.push([
      n,
      [
        [
          title("Discharge Instructions"),
          p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
          ...items,
        ],
      ],
      [],
      "",
      exp,
    ]);
  const L = { h: { losartan: "50 mg", furosemide: "40 mg" } };
  add(
    "2col keep | stop",
    [
      h("Your medications"),
      t(
        ["Keep taking", "Stop taking"],
        ["losartan 50 mg 1 tablet daily", "lisinopril 10 mg 1 tablet daily"],
        ["furosemide 40 mg 1 tablet daily", "naproxen 500 mg 1 tablet daily"],
      ),
    ],
    L,
  );
  add(
    "2col at home | in hospital",
    [
      h("Your medications"),
      t(
        ["To take at home", "Given in the hospital"],
        ["losartan 50 mg 1 tablet daily", "cefepime 2 g IV 12/18/2026 9:00 PM"],
        ["furosemide 40 mg 1 tablet daily", "heparin 5,000 units 12/18/2026 9:00 PM"],
      ),
    ],
    { ...L, g: { cefepime: "2 g|2026-12-18T21:00", heparin: "5,000 units|2026-12-18T21:00" } },
  );
  add(
    "2col list | note",
    [
      h("Your medications"),
      t(["losartan 50 mg 1 tablet daily", "STOPPED 12/19"], ["furosemide 40 mg 1 tablet daily", ""]),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "side note arrow",
    [
      h("Your medications"),
      p("losartan 50 mg 1 tablet daily  <- not this one", "furosemide 40 mg 1 tablet daily"),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "strike marks",
    [h("Your medications"), p("~~losartan 50 mg 1 tablet daily~~", "furosemide 40 mg 1 tablet daily")],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "x before a line",
    [h("Your medications"), p("X losartan 50 mg 1 tablet daily", "✓ furosemide 40 mg 1 tablet daily")],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "✗ before a line",
    [h("Your medications"), p("✗ losartan 50 mg 1 tablet daily", "✓ furosemide 40 mg 1 tablet daily")],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "legend star",
    [
      h("Your medications"),
      p("losartan* 50 mg 1 tablet daily", "furosemide 40 mg 1 tablet daily"),
      h("Key"),
      p("* = no longer needed"),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "legend star in table",
    [
      h("Your medications"),
      t(
        ["Medicine", "Dose", "How to take"],
        ["losartan *", "50 mg", "1 tablet daily"],
        ["furosemide", "40 mg", "1 tablet every morning"],
      ),
      h("Notes"),
      p("* Stopped. Bring the rest to the pharmacy."),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "number footnote",
    [
      h("Your medications"),
      p("losartan 50 mg 1 tablet daily (1)", "furosemide 40 mg 1 tablet daily"),
      h("Notes"),
      p("(1) Start only after your blood test on 12/26."),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "until date in directions",
    [
      h("Your medications"),
      p("cephalexin 500 mg 1 capsule 4 times a day until 12/15/2026", "furosemide 40 mg 1 tablet daily"),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "begin later in directions",
    [
      h("Your medications"),
      t(
        ["Medicine", "Dose", "How to take"],
        ["losartan", "50 mg", "1 tablet daily starting next week"],
        ["furosemide", "40 mg", "1 tablet every morning"],
      ),
    ],
    L,
  );
  add(
    "PRN: call first",
    [
      h("Your medications"),
      t(
        ["Medicine", "Dose", "How to take"],
        ["losartan", "50 mg", "call before taking"],
        ["furosemide", "40 mg", "given by the clinic only"],
      ),
    ],
    {},
  );
  add(
    "heading in other tongue",
    [
      h("Remèdes à arrêter"),
      p("losartan 50 mg 1 tablet daily"),
      h("Your medications"),
      p("furosemide 40 mg 1 tablet daily"),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "subheading small: Finished",
    [
      h("Your medications"),
      p("furosemide 40 mg 1 tablet daily", "Finished", "losartan 50 mg 1 tablet daily"),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "subheading small: Held for now",
    [
      h("Your medications"),
      p("furosemide 40 mg 1 tablet daily", "Held for now", "losartan 50 mg 1 tablet daily"),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "subheading small: From your old list",
    [
      h("Your medications"),
      p("furosemide 40 mg 1 tablet daily", "From your old list", "losartan 50 mg 1 tablet daily"),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "subheading in table: Husband",
    [
      h("Your medications"),
      t(
        ["Medicine", "Dose", "How to take"],
        ["furosemide", "40 mg", "1 tablet daily"],
        ["Husband", "", ""],
        ["losartan", "50 mg", "1 tablet daily"],
      ),
    ],
    { h: { furosemide: "40 mg" } },
  );
  add(
    "subheading in table: Before surgery",
    [
      h("Your medications"),
      t(
        ["Medicine", "Dose", "How to take"],
        ["Now", "", ""],
        ["furosemide", "40 mg", "1 tablet daily"],
        ["Before surgery", "", ""],
        ["losartan", "50 mg", "1 tablet daily"],
      ),
    ],
    { h: { furosemide: "40 mg" } },
  );
  return out;
};
