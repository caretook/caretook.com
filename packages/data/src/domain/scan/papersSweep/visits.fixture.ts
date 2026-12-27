import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// The last checks: a lone start column, one-sentence papers that a real sheet prints, and two people.
export const papers = (): SweepPaper[] => {
  const vis = ["Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"];
  const D = (n: string, items: Item[], h2: Right = {}, g: Right = {}): SweepPaper => [
    n,
    [[title("Discharge Instructions"), p(...vis), ...items]],
    [],
    "",
    { h: h2, g },
  ];
  const st = (n: string, hd: string, a: string, b: string) =>
    D(
      n,
      [
        h("Discharge medications"),
        t(
          ["Medicine", "Dose", "How to take", hd],
          ["losartan", "50 mg", "1 tablet daily", a],
          ["metformin", "500 mg", "1 tablet twice daily", b],
        ),
      ],
      { metformin: "*" },
    );
  const L = [
    h("Discharge medications"),
    t(
      ["Medicine", "Dose", "How to take"],
      ["losartan", "50 mg", "1 tablet daily"],
      ["metformin", "500 mg", "1 tablet twice daily"],
    ),
  ];
  const s = (n: string, x: string, ok: Right = {}) => D(n, [...L, h("Instructions"), p(x)], ok);
  const m = { metformin: "*" };
  return [
    st("start-both", "Start date", "12/28/2026", "12/19/2026"),
    st("start-one", "Start date", "12/28/2026", ""),
    st("start-on", "Start", "12/28/2026", ""),
    st("begin", "Begin", "12/28/2026", ""),
    st("stop-one", "Stop date", "12/18/2026", ""),
    s("one", "Your doctor will call you when it is time to start losartan.", m),
    s("two", "Ask about losartan at your next visit.", m),
    s("three", "Call your doctor before you start losartan.", m),
    s("four", "Keep taking losartan until your visit.", m),
    s("five", "Take losartan when your blood pressure is high.", m),
    s("six", "Your doctor will talk to you about losartan.", m),
    s("seven", "Please ask your doctor if you should take these medicines.", {}),
    s("eight", "Do not start any of these until we call you.", {}),
    s("nine", "Dr. Reyes will decide about your losartan.", m),
    s("ten", "We will start losartan when your blood pressure is high.", m),
    s("eleven", "Start losartan next visit.", m),
    D(
      "insulin-two",
      [
        h("Medications given during your stay"),
        t(
          ["Medication", "Dose", "Given"],
          ["insulin lispro", "6 units", "12/18/2026 8:00 AM"],
          ["insulin lispro", "2 units", "12/18/2026 8:00 AM"],
        ),
      ],
      {},
      { "insulin lispro": ["6 units|2026-12-18T08:00", "2 units|2026-12-18T08:00"] },
    ),
  ];
};
