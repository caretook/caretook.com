import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Following up causes found: later start, reasons, people by name, how the weight and the hour are printed.
export const papers = (): SweepPaper[] => {
  const vis = ["Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"];
  const D = (n: string, items: Item[], h2: Right = {}, g: Right = {}): SweepPaper => [
    n,
    [[title("Discharge Instructions"), p(...vis), ...items]],
    [],
    "",
    { h: h2, g },
  ];
  const H = h("Discharge medications"),
    M = "500 mg|1 tablet twice daily";
  const two = (n: string, heads: string[], a: string[], b: string[], ok: Right = { metformin: M }) =>
    D(
      n,
      [
        H,
        t(
          ["Medicine", "Dose", "How to take", ...heads],
          ["losartan", "50 mg", "1 tablet daily", ...a],
          ["metformin", "500 mg", "1 tablet twice daily", ...b],
        ),
      ],
      ok,
    );
  const g = (n: string, s: string, x: Right = {}) =>
    D("g-" + n, [h("Medications given in the emergency department"), p(s)], {}, x);
  return [
    two("start-stop", ["Start", "Stop"], ["12/28/2026", ""], ["12/19/2026", ""]),
    two(
      "start-stop2",
      ["Start date", "Stop date"],
      ["12/01/2026", "12/16/2026"],
      ["12/19/2026", "01/19/2027"],
    ),
    two("started", ["Started"], ["12/28/2026"], ["12/19/2026"]),
    two("first-dose", ["First dose"], ["12/28/2026"], ["12/19/2026"]),
    two("date", ["Date"], ["12/28/2026"], ["12/19/2026"]),
    two("reason-nephro", ["Reason"], ["wait for kidney doctor"], ["diabetes"]),
    two("reason-self", ["Reason"], ["for your roommate"], ["diabetes"]),
    two("reason-trial", ["Indication"], ["study drug, start at visit 2"], ["diabetes"]),
    two("reason-ok", ["Reason"], ["high blood pressure"], ["diabetes"], {
      losartan: "50 mg|1 tablet daily",
      metformin: M,
    }),
    two("reason-ok2", ["Reason"], ["protects your kidneys"], ["blood sugar"], {
      losartan: "50 mg|1 tablet daily",
      metformin: M,
    }),
    two("route-ask", ["Route"], ["ask nurse"], ["by mouth"]),
    two("freq-ask", ["Frequency"], ["when cardiology says"], ["twice daily"], { metformin: "*" }),
    two("freq-tbd", ["Frequency"], ["per kidney clinic"], ["twice daily"], { metformin: "*" }),
    g("ketor-kg", "ketorolac 0.5 mg/kg IV 12/14/2026 9:15 PM"),
    g("dilt-hr", "diltiazem 10 mg/hr IV 12/14/2026 9:15 PM"),
    g("insulin-hr", "insulin lispro 4 units/hr IV drip 12/14/2026 9:15 PM"),
    g("amox", "amoxicillin 400 mg/5 mL by mouth 12/14/2026 9:15 PM"),
    g("epi", "epinephrine 1 mg/mL IM 12/14/2026 9:15 PM"),
    g("ok", "ketorolac 30 mg IV 12/14/2026 9:15 PM", { ketorolac: "30 mg|2026-12-14T21:15" }),
    D(
      "weight-real-amt",
      [
        h("Medications given in the emergency department"),
        t(
          ["Medication", "Dose", "Amount given", "Time"],
          ["vancomycin", "15 mg/kg", "1,250 mg", "12/14/2026 9:15 PM"],
        ),
      ],
      {},
      { vancomycin: "1,250 mg|2026-12-14T21:15" },
    ),
  ];
};
