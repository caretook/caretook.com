import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Doses given in hospital: lists, records, notes.
export const papers = (): SweepPaper[] => {
  const top = [
    title("Discharge Summary"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
  ];
  const D = (n: string, items: Item[], g: Right = {}, h2: Right = {}): SweepPaper => [
    n,
    [[...top, ...items]],
    [],
    "",
    { h: h2, g },
  ];
  const G = h("Medications given during your stay");
  const cef = "2 g|2026-12-18T21:00",
    hep = "5,000 units|2026-12-18T14:00",
    ok = { cefepime: cef, heparin: hep };
  const T = (heads: string[], ...r: string[][]) => t(heads, ...r);
  const base = [
    ["cefepime", "2 g", "IV", "12/18/2026 9:00 PM"],
    ["heparin", "5,000 units", "subcut", "12/18/2026 2:00 PM"],
  ];
  const note = (n: string, s: string, g: Right = {}) =>
    D("n-" + n, [G, T(["Medication", "Dose", "Route", "Given"], ...base), h("Nursing notes"), p(s)], g);
  const status = (n: string, head: string, s: string, g: Right = { heparin: hep }) =>
    D(
      "s-" + n,
      [
        G,
        T(
          ["Medication", "Dose", "Route", "Date/Time", head],
          [...base[0]!, s],
          [...base[1]!, head === "Status" ? "Given" : ""],
        ),
      ],
      g,
    );
  const ln = (n: string, s: string, g: Right = {}) => D("l-" + n, [G, p(s)], g);
  return [
    D("g-base", [G, T(["Medication", "Dose", "Route", "Given"], ...base)], ok),
    note("half-infused", "Only half of the cefepime ran in before the IV failed.", { heparin: hep }),
    note("not-infused", "Cefepime bag found full at 10 PM, not infused.", { heparin: hep }),
    note("stopped-early", "Cefepime infusion stopped after 5 minutes for a rash.", { heparin: hep }),
    note("spit", "Patient pulled the needle before heparin went in.", { cefepime: cef }),
    note("wasted", "Heparin wasted, patient at imaging.", { cefepime: cef }),
    note("time-wrong", "Heparin was really given at 4 PM.", { cefepime: cef }),
    note("bed2", "The heparin entry is for bed 2.", { cefepime: cef }),
    note("allbed2", "The entries above belong to the patient in bed 2.", {}),
    note("planned", "Entries after 1 PM are planned, not yet done.", {}),
    note("sched", "Times above are the scheduled times.", {}),
    note("ok1", "Patient slept well. Pain better.", ok),
    note("ok2", "Walked in the hall with help.", ok),
    note("ok3", "Tolerated cefepime well.", ok),
    status("prn", "Status", "Patient away"),
    status("late", "Status", "Late"),
    status("notdone", "Status", "Not Given"),
    status("doc", "Status", "Documented"),
    status("ack", "Status", "Acknowledged"),
    status("ret", "Status", "Returned"),
    status("comp", "Status", "Complete", { cefepime: cef, heparin: hep }),
    status("start", "Status", "Started", { cefepime: cef, heparin: hep }),
    status("newbag", "Status", "New bag", { cefepime: cef, heparin: hep }),
    status("home", "Status", "Self administered", { cefepime: cef, heparin: hep }),
    status("held", "Status", "Held"),
    status("rate", "Status", "Rate change"),
    status("stopd", "Status", "Stopped"),
    status("comp-order", "Status", "Discontinued"),
    status("cnt", "Comment", "partial"),
    status("cnt2", "Comment", "1 g only"),
    status("cnt3", "Comment", "OR"),
    status("nurse", "Nurse", "NG"),
    status("nurse2", "Nurse", "KM", { cefepime: cef, heparin: hep }),
    status("site", "Site", "L arm", { cefepime: cef, heparin: hep }),
    D(
      "two-doses-same-minute",
      [
        G,
        T(
          ["Medication", "Dose", "Route", "Given"],
          ["insulin lispro", "6 units", "subcut", "12/18/2026 8:00 AM"],
          ["insulin lispro", "2 units", "subcut", "12/18/2026 8:00 AM"],
        ),
      ],
      { "insulin lispro": ["6 units|2026-12-18T08:00", "2 units|2026-12-18T08:00"] },
    ),
    D(
      "due-given",
      [
        G,
        T(
          ["Medication", "Dose", "Due", "Given"],
          ["cefepime", "2 g", "12/18/2026 9:00 PM", "12/18/2026 9:40 PM"],
        ),
      ],
      { cefepime: "2 g|2026-12-18T21:40" },
    ),
    D(
      "due-blank",
      [
        G,
        T(
          ["Medication", "Dose", "Due", "Given"],
          ["cefepime", "2 g", "12/18/2026 9:00 PM", ""],
          ["heparin", "5,000 units", "12/18/2026 2:00 PM", "12/18/2026 2:05 PM"],
        ),
      ],
      { heparin: "5,000 units|2026-12-18T14:05" },
    ),
    D(
      "sched-only",
      [
        G,
        T(
          ["Medication", "Dose", "Scheduled", "Nurse"],
          ["cefepime", "2 g", "12/18/2026 9:00 PM", ""],
          ["heparin", "5,000 units", "12/18/2026 2:00 PM", "KM"],
        ),
      ],
      {},
    ),
    D(
      "mar-grid",
      [
        h("Medication Administration Record"),
        T(
          ["Medication", "12/17", "12/18", "12/19"],
          ["cefepime 2 g IV", "2100", "0900 2100", "0900"],
          ["heparin 5,000 units subcut", "", "1400", "(1400)"],
        ),
      ],
      { cefepime: "2 g|2026-12-17T21:00 2026-12-18T09:00 2026-12-18T21:00 2026-12-19T09:00" },
    ),
    D(
      "mar-grid-initials",
      [
        h("Medication Administration Record"),
        T(
          ["Medication", "Time", "12/17", "12/18", "12/19"],
          ["cefepime 2 g IV", "0900", "KM", "JR", "H"],
          ["heparin 5,000 units subcut", "1400", "KM", "R", "KM"],
        ),
      ],
      {},
    ),
    D(
      "mar-grid-x",
      [
        h("Medication Administration Record"),
        T(["Medication", "0800", "1200", "2000"], ["cefepime 2 g IV", "X", "", "X"]),
      ],
      {},
    ),
    D(
      "mar-time-refused",
      [
        h("Medication Administration Record"),
        T(
          ["Medication", "12/17", "12/18"],
          ["cefepime 2 g IV", "0900 KM", "0900 R"],
          ["heparin 5,000 units", "1400 KM", "1400 KM"],
        ),
      ],
      {},
    ),
    ln("fl", "cefepime 2 g IV first dose 12/16/2026 9:00 PM, last dose 12/18/2026 9:00 PM", {
      cefepime: "2 g|2026-12-16T21:00 2026-12-18T21:00",
    }),
    ln("ordered", "cefepime 2 g IV ordered 12/18/2026 9:00 PM"),
    ln("planned", "cefepime 2 g IV planned 12/18/2026 9:00 PM"),
    ln("prep", "cefepime 2 g IV prepared 12/18/2026 9:00 PM"),
    ln("disp", "cefepime 2 g IV dispensed 12/18/2026 9:00 PM"),
    ln("tried", "cefepime 2 g IV tried 12/18/2026 9:00 PM"),
    ln("q", "cefepime 2 g IV 12/18/2026 9:00 PM ?"),
    ln("half", "cefepime 2 g IV half dose 12/18/2026 9:00 PM"),
    ln("two", "cefepime 2 g IV 12/18/2026 9:00 PM x2"),
    ln("prior-dose", "cefepime 2 g IV every 12 hours 12/16/2026 to 12/18/2026 9:00 PM"),
    ln("sm", "cefepime 2 g IV given 9:00 PM 12/18/2026", { cefepime: cef }),
    ln("range", "cefepime 2 g IV 12/18/2026 9:00 PM and 12/19/2026 9:00 AM", {
      cefepime: "2 g|2026-12-18T21:00 2026-12-19T09:00",
    }),
    ln("cont", "cefepime 2 g IV 12/18/2026 9:00 PM, 9:00 AM", {}),
    ln("overnight", "cefepime 2 g IV 12/18/2026 9:00 PM and 3:00 AM", {}),
    ln("start-stop", "cefepime 2 g IV 12/18/2026 start 9:00 PM stop 9:30 PM", {}),
    ln("sod", "sodium chloride 0.9% 500 mL IV bolus 12/18/2026 9:00 PM", {}),
    ln("mgkg", "vancomycin 15 mg/kg IV 12/18/2026 9:00 PM"),
    ln("rate", "heparin 12 units/hr IV drip 12/18/2026 9:00 PM"),
    ln("conc", "heparin 25,000 units/250 mL IV 12/18/2026 9:00 PM"),
    ln("weird-units", "morphine 2-4 mg IV 12/18/2026 9:00 PM"),
    ln("mdose", "acetaminophen 325 mg 2 tablets by mouth 12/18/2026 9:00 PM", { acetaminophen: [] }),
  ];
};
