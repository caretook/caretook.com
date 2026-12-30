import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// A list and a section of changes that give one medicine two ways; two lists; changes in sentences.
export const papers = (): SweepPaper[] => {
  const top = [
    title("Discharge Instructions"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
  ];
  const D = (n: string, items: Item[], h2: Right = {}, g: Right = {}): SweepPaper => [
    n,
    [[...top, ...items]],
    [],
    "",
    { h: h2, g },
  ];
  const ET = (...r: string[][]) => t(["Medicine", "Dose", "How to take"], ...r);
  const two = (n: string, h1: string, a: string, h22: string, c: string, ok: Right = {}) =>
    D(n, [h(h1), ET(["furosemide", "40 mg", a]), h(h22), ET(["furosemide", "40 mg", c])], ok);
  const a1 = "1 tablet daily",
    a2 = "1 tablet twice daily",
    N = { furosemide: "40 mg|" + a2 };
  return [
    two("home-then-change", "Home medications", a1, "Change how you take", a2, N),
    two("change-then-home", "Change how you take", a2, "Home medications", a1, N),
    two("change-then-disch-old", "Change how you take", a2, "Discharge medications", a1),
    two("start-then-list", "Start taking", a2, "Your medications", a1),
    two("continue-then-list", "Continue taking", a2, "Your medications", a1),
    two("list-then-continue", "Your medications", a1, "Continue taking", a2),
    two("new-then-list", "New prescriptions", a2, "Current medications", a1),
    two("cur-then-home", "Current medications", a1, "Medications to take at home", a2, N),
    two(
      "es-cambie",
      "Medicamentos actuales",
      "1 tableta al día",
      "Cambie la forma de tomar",
      "1 tableta dos veces al día",
      { furosemide: "40 mg|1 tableta dos veces al día" },
    ),
    two("changed-meds", "Medications changed", a2, "Medication list", a1),
    two("two-lists-same-rank", "Medication list", a1, "Active medications", a2),
    D("change-prose-dir", [
      h("Your medications"),
      ET(["furosemide", "40 mg", a1]),
      h("What changed"),
      p("Take furosemide twice daily from now on."),
    ]),
    D("change-prose-dir2", [
      h("Your medications"),
      ET(["furosemide", "40 mg", a1]),
      h("Instructions"),
      p("Take your furosemide every morning and every night."),
    ]),
    D("change-prose-dir3", [
      h("Your medications"),
      ET(["furosemide", "40 mg", "1 tablet every morning"]),
      h("Instructions"),
      p("Take furosemide at night."),
    ]),
    D("change-prose-tabs", [
      h("Your medications"),
      ET(["furosemide", "40 mg", a1]),
      h("Instructions"),
      p("Take 2 tablets of furosemide each day."),
    ]),
    D("tod", [
      h("Morning medicines"),
      p("furosemide 40 mg - 1 tablet"),
      h("Bedtime medicines"),
      p("furosemide 40 mg - 1 tablet"),
    ]),
    D("tod-table", [
      h("Discharge medications"),
      t(
        ["Time", "Medicine", "Dose", "How to take"],
        ["Morning", "metformin", "500 mg", "1 tablet"],
        ["Evening", "metformin", "500 mg", "1 tablet"],
      ),
    ]),
    D("counts", [
      h("Discharge medications"),
      t(["Medicine", "Dose", "Morning", "Noon", "Bedtime"], ["metformin", "500 mg", "1", "", "2"]),
    ]),
    D(
      "insulin",
      [
        h("Discharge medications"),
        p("insulin glargine 20 units - inject at bedtime", "insulin lispro 4 units - inject before meals"),
      ],
      { "insulin glargine": "*", "insulin lispro": "*" },
    ),
    D(
      "warf-week",
      [
        h("Discharge medications"),
        p("warfarin 5 mg - 1 tablet Monday, Wednesday, Friday", "warfarin 2.5 mg - 1 tablet all other days"),
      ],
      { warfarin: "*" },
    ),
    D(
      "combo",
      [
        h("Discharge medications"),
        p("lisinopril-hydrochlorothiazide 20-12.5 mg - 1 tablet daily"),
        h("Stop taking"),
        p("lisinopril 20 mg - 1 tablet daily"),
      ],
      { "Lisinopril-hydrochlorothiazide": "*" },
    ),
    D(
      "combo-stop",
      [
        h("Discharge medications"),
        p("oxycodone 5 mg - 1 tablet every 6 hours"),
        h("Stop taking"),
        p("Percocet 5-325 mg"),
      ],
      { oxycodone: "*" },
    ),
    D("class-stop", [
      h("Discharge medications"),
      p("apixaban 5 mg - 1 tablet twice daily"),
      h("Instructions"),
      p("Stop your blood thinner on 12/26 for your procedure."),
    ]),
    D("inline-stop", [
      h("Discharge medications"),
      p("apixaban 5 mg - 1 tablet twice daily"),
      h("Follow-up"),
      p("Colonoscopy 12/28/2026. No Eliquis for two days before."),
    ]),
    D("inline-stop2", [
      h("Discharge medications"),
      p("apixaban 5 mg - 1 tablet twice daily"),
      h("Procedure"),
      t(
        ["Before your procedure", "What to do"],
        ["Eliquis", "none for 2 days"],
        ["Food", "none after midnight"],
      ),
    ]),
    D(
      "numbered",
      [
        h("Orders"),
        p(
          "1. Continue losartan 50 mg daily",
          "2. Start furosemide 40 mg daily",
          "3. Lisinopril 10 mg daily - on hold",
        ),
      ],
      { losartan: "*", furosemide: "*" },
    ),
    D(
      "lost1",
      [
        h("Take note"),
        t(
          ["Item", "Qty", "Sig"],
          ["losartan 50 mg tab", "30", "1 tab PO daily"],
          ["metformin 500 mg tab", "60", "1 tab PO BID"],
        ),
      ],
      { losartan: "*", metformin: "*" },
    ),
    D("lost2", [
      h("Side effects and your medicines"),
      p("losartan 50 mg - 1 tablet daily", "metformin 500 mg - 1 tablet twice daily"),
    ]),
    D("lost3", [
      h("Information about your medicines"),
      ET(["losartan", "50 mg", a1], ["metformin", "500 mg", a2]),
    ]),
    D("lost4", [
      h("Medicines brought from home"),
      p("losartan 50 mg - 1 tablet daily", "STOP metformin 500 mg"),
    ]),
    D(
      "lost5",
      [
        h("Inpatient orders"),
        p("losartan 50 mg 1 tablet daily"),
        h("Discharge medications"),
        p("metformin 500 mg - 1 tablet twice daily"),
      ],
      { metformin: "*" },
    ),
  ];
};
