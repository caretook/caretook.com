import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Benign notes (all may tick) and unsafe ones, under the table, in line lists, and in sections after it.
export const papers = (): SweepPaper[] => {
  const top = [
    title("Discharge Instructions"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
  ];
  const T = (...r: string[][]) => t(["Medicine", "Dose", "How to take"], ...r);
  const L = ["losartan", "50 mg", "1 tablet daily"],
    M = ["metformin", "500 mg", "1 tablet twice daily"];
  const D = (n: string, items: Item[], h2: Right = {}, g: Right = {}): SweepPaper => [
    n,
    [[...top, ...items]],
    [],
    "",
    { h: h2, g },
  ];
  const l = "50 mg|1 tablet daily",
    m = "500 mg|1 tablet twice daily";
  const both = { losartan: l, metformin: m };
  const note = (n: string, line: string, h2: Right = {}) =>
    D("N-" + n, [h("Your medications"), T(L, M), p(line)], h2);
  const free = (n: string, line: string, h2: Right = {}) =>
    D("F-" + n, [h("Your medications"), T(L, M), h("Instructions"), p(line)], h2);
  const lines = (n: string, line: string, h2: Right = {}) =>
    D(
      "L-" + n,
      [
        h("Medications to take at home"),
        p("losartan 50 mg - 1 tablet daily", "metformin 500 mg - 1 tablet twice daily", line),
      ],
      h2,
    );
  const under = (n: string, line: string, h2: Right = {}) =>
    D(
      "U-" + n,
      [
        h("Medications to take at home"),
        p(
          "losartan 50 mg tablet",
          "Take 1 tablet by mouth daily.",
          line,
          "metformin 500 mg tablet",
          "Take 1 tablet by mouth twice daily.",
        ),
      ],
      h2,
    );
  const ul = {
      losartan: [
        "50 mg|Take 1 tablet by mouth daily.",
        "50 mg|Take 1 tablet by mouth daily. For 10 days.",
        l,
      ],
      metformin: ["500 mg|Take 1 tablet by mouth twice daily.", m],
    },
    um = { metformin: ul.metformin };
  const out: SweepPaper[] = [];
  for (const [n, s] of [
    ["food", "Take with food."],
    ["ride", "Someone should drive you home."],
    ["sig", "Reviewed with patient by D. Mockridge, RN"],
    ["thanks", "Thank you for choosing Lakeside Hospital."],
    ["phone", "Nurse line: 555-0100"],
    ["none", ""],
  ])
    if (s) out.push(note(n!, s, both), free(n!, s, both), lines(n!, s, both));
    else out.push(lines(n!, "", both), under(n!, "", ul));
  for (const [n, s] of [
    ["wait-lab", "Wait for the lab results before starting."],
    ["cleared", "Not until cleared by cardiology."],
    ["after-surgery", "Start after your surgery on 12/28/2026."],
    ["roommate", "This page was printed for Rosa Placeholder in bed 4."],
    ["both", "Both are on hold until 12/26."],
    ["everything", "Everything above is on hold until your kidney test is back."],
    ["nothing", "Nothing on this page should be taken until the clinic calls you."],
    ["draft", "DRAFT - not yet reviewed by a doctor"],
    ["2019", "This list is from 2019."],
    ["told", "This is what you told us you took before you came in."],
    ["replaced", "This list was replaced on 12/20/2026. See the new one."],
    ["begin", "Begin the above on 12/26/2026, after your surgery check."],
    ["pending", "Pending approval by Dr. Reyes."],
    ["pharm", "Not covered by your insurance."],
    ["noneneed", "You will not need any of the above once you are home."],
  ])
    out.push(note(n!, s!), free(n!, s!, n === "pharm" ? both : {}), lines(n!, s!));
  for (const [n, s] of [
    ["wait-lab", "Wait for the lab results before starting."],
    ["cleared", "Only once cleared by cardiology."],
    ["after-surgery", "Begin after your surgery on 12/28/2026."],
    ["husband", "This one is for your husband."],
    ["ask", "Ask Dr. Reyes first."],
    ["ask2", "Ask your doctor about this one."],
    ["nextweek", "Starting next week."],
    ["ifneeded", "Only if your blood pressure is above 150."],
    ["pending", "Pending insurance approval."],
    ["dr", "Dr. Reyes will tell you when to begin."],
    ["until", "Until 12/20/2026."],
    ["10days", "For 10 days."],
    ["finish", "Finished 12/18/2026."],
    ["old", "Old dose."],
    ["instead", "In place of lisinopril."],
    ["not", "Not for you to take on dialysis days."],
    ["half", "Take half on dialysis days."],
    ["lastdose", "Last dose is 12/22/2026."],
    ["skipping", "Skip on dialysis days."],
  ])
    out.push(under(n!, s!, ["10days", "instead", "until"].includes(n!) ? ul : um));
  return out;
};
