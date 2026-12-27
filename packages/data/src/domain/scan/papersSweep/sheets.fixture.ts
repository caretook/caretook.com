import type { Item, Right, SweepPaper } from "./sweep";

import { h, more, p, t, title } from "../papers.fixture";

// Pages, dates, given columns, lists under headings of information, ordinary full papers.
export const papers = (): SweepPaper[] => {
  const vis = ["Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"];
  const top = [title("Discharge Instructions"), p(...vis)];
  const D = (n: string, items: Item[], h2: Right = {}, g: Right = {}): SweepPaper => [
    n,
    [[...top, ...items]],
    [],
    "",
    { h: h2, g },
  ];
  const G = h("Medications given"),
    c = "2 g|2026-12-18T21:00",
    GT = (heads: string[], ...r: string[][]) => t(["Medication", ...heads], ...r);
  const g = (n: string, items: Item[], x: Right = {}) => D("g-" + n, [G, ...items], {}, x);
  const ab = (n: string, head: string) =>
    D(
      "ab-" + n,
      [
        h(head),
        p(
          "losartan 50 mg - 1 tablet daily",
          "metformin 500 mg - 1 tablet twice daily",
          "STOP lisinopril 10 mg",
        ),
      ],
      { losartan: "*", metformin: "*" },
    );
  const ET = (...r: string[][]) => t(["Medicine", "Dose", "How to take"], ...r);
  const L = ["losartan", "50 mg", "1 tablet daily"],
    M = ["metformin", "500 mg", "1 tablet twice daily"],
    ok = { losartan: "50 mg|1 tablet daily", metformin: "500 mg|1 tablet twice daily" };
  const full = (n: string, ...tail: Item[]) =>
    D("full-" + n, [h("Diagnosis"), p("High blood pressure"), h("Your medications"), ET(L, M), ...tail], ok);
  return [
    g("given-no", [GT(["Dose", "Date/Time", "Given"], ["cefepime", "2 g", "12/18/2026 9:00 PM", "No"])]),
    g("given-yes", [GT(["Dose", "Date/Time", "Given"], ["cefepime", "2 g", "12/18/2026 9:00 PM", "Yes"])], {
      cefepime: c,
    }),
    g("given-n", [GT(["Dose", "Date/Time", "Given"], ["cefepime", "2 g", "12/18/2026 9:00 PM", "N"])]),
    g(
      "ordered-dose",
      [GT(["Ordered dose", "Given dose", "Date/Time"], ["cefepime", "2 g", "1 g", "12/18/2026 9:00 PM"])],
      { cefepime: "1 g|2026-12-18T21:00" },
    ),
    g("dayfirst", [p("cefepime 2 g IV 5/12/2026 9:00 PM")], {}),
    g("24h", [p("cefepime 2 g IV 12/18/2026 24:00")]),
    g("mid", [p("cefepime 2 g IV 12/18/2026 0000")], { cefepime: "2 g|2026-12-18T00:00" }),
    g("time-first", [GT(["Dose", "Given"], ["cefepime", "2 g", "2100 12/18, 0900 12/19"])], {
      cefepime: "2 g|2026-12-18T21:00 2026-12-19T09:00",
    }),
    g("time-first2", [GT(["Dose", "Given"], ["cefepime", "2 g", "2100 12/17 0900 12/18"])], {}),
    g("time-first3", [p("cefepime 2 g IV 9:00 PM 12/17/2026 9:00 AM 12/18/2026")], {}),
    g("time-first4", [GT(["Dose", "Given"], ["cefepime", "2 g", "9:00 PM 12/17/2026\n9:00 AM 12/18/2026"])], {
      cefepime: "2 g|2026-12-17T21:00 2026-12-18T09:00",
    }),
    g("day-list", [GT(["Dose", "Date", "Times"], ["cefepime", "2 g", "12/17/2026", "9:00 AM 9:00 PM"])], {
      cefepime: "2 g|2026-12-17T09:00 2026-12-17T21:00",
    }),
    g(
      "two-days",
      [GT(["Dose", "Dates", "Time"], ["cefepime", "2 g", "12/16/2026 - 12/18/2026", "9:00 PM"])],
      {},
    ),
    g(
      "two-days2",
      [GT(["Dose", "Dates", "Time"], ["cefepime", "2 g", "12/16/2026, 12/17/2026", "9:00 PM"])],
      {},
    ),
    g("daysub", [p("12/17/2026", "cefepime 2 g IV 9:00 PM", "12/18/2026", "cefepime 2 g IV 9:00 AM")], {}),
    [
      "g-pages",
      [
        [...top, G, GT(["Dose", "Given"], ["cefepime", "2 g", "12/18/2026 9:00 PM"])],
        [more(["cefepime", "2 g", "12/18/2026 9:00 PM"], ["heparin", "5,000 units", "12/18/2026 2:00 PM"])],
      ],
      ["Lakeside Hospital"],
      "Pia Fictional",
      { h: {}, g: { cefepime: c, heparin: "5,000 units|2026-12-18T14:00" } },
    ],
    [
      "g-pages-other",
      [
        [...top, G, GT(["Dose", "Given"], ["cefepime", "2 g", "12/18/2026 9:00 PM"])],
        [
          p("Name: Rosa Placeholder  Bed 4"),
          more(["cefepime", "2 g", "12/18/2026 9:00 PM"], ["heparin", "5,000 units", "12/18/2026 2:00 PM"]),
        ],
      ],
      ["Lakeside Hospital"],
      "",
      { h: {}, g: {} },
    ],
    ab("info", "Information about your medicines"),
    ab("about", "About your medicines"),
    ab("brought", "Medicines brought from home"),
    ab("bring", "Bring these medicines to your visit"),
    ab("safety", "Medication safety sheet"),
    ab("questions", "Medicine questions"),
    ab("howto", "How to take your medicines"),
    ab("traidos", "Medicamentos traídos de casa"),
    full("follow", h("Follow-up"), p("See Dr. Reyes in 1 week.")),
    full("pharm", h("Pharmacy"), p("Your prescriptions were sent to Riverside Pharmacy.")),
    full("q", h("Questions?"), p("If you have questions about your medicines, call 555-0100.")),
    full("why", h("When to call"), p("Call if you have a fever over 101, chest pain, or trouble breathing.")),
    full("safe", h("Medicine safety"), p("Keep all medicines out of reach of children.")),
    full("disp", h("Medicine safety"), p("Throw away medicines you no longer need.")),
    full("miss", h("Medicine tips"), p("If you miss a dose, take it as soon as you remember.")),
    full(
      "otc",
      h("Medicine tips"),
      p("Talk to your pharmacist before taking any over-the-counter medicine."),
    ),
    full("sign", h("Signature"), p("I have received and understand these instructions.")),
    full("nsaid", h("Instructions"), p("Avoid ibuprofen and other NSAIDs.")),
    full("alc", h("Instructions"), p("Do not drink alcohol while taking your medicines.")),
    full("allergies", h("Allergies"), p("Penicillin - rash")),
    full("bpck", h("Instructions"), p("Check your blood pressure every morning and write it down.")),
    full("sugar", h("Instructions"), p("Take your blood sugar log to your next visit.")),
    full("side", h("Instructions"), p("Losartan can make you dizzy. Stand up slowly.")),
    full("pillbox", h("Instructions"), p("Use a pill box to keep track of your pills.")),
    D("enox-kg", [h("Discharge medications"), p("enoxaparin 1 mg/kg - inject twice daily")]),
    D(
      "pct",
      [h("Discharge medications"), ET(["insulin glargine", "100 units/mL", "Inject 20 units at bedtime"])],
      { "insulin glargine": "*" },
    ),
  ];
};
