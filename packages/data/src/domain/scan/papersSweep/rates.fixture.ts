import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Doses given: units by weight and by hour, MAR actions, several people, other headings, Spanish.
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
  const ln = (n: string, s: string | string[], g: Right = {}) => D("l-" + n, [G, p(...[s].flat())], g);
  const mar = (
    n: string,
    heads: string[],
    rows: string[][],
    g: Right = {},
    hd = "Medication Administration Record",
  ) => D("m-" + n, [h(hd), t(heads, ...rows)], g);
  const v = "1 g|2026-12-18T21:00";
  const A = ["Medication", "Dose", "Route", "Date/Time", "Action"];
  const sec = (n: string, sub: string, bigger = false, ok = false) =>
    D(
      "h-" + n,
      [
        G,
        p("cefepime 2 g IV 12/18/2026 9:00 PM"),
        bigger ? h(sub) : p(sub),
        p("heparin 5,000 units subcut 12/18/2026 2:00 PM"),
      ],
      { cefepime: "2 g|2026-12-18T21:00", ...(ok && { heparin: "5,000 units|2026-12-18T14:00" }) },
    );
  return [
    ln("mcgkgmin", "propofol 50 mcg/kg/min IV 12/18/2026 9:00 PM"),
    ln("ghr", "magnesium sulfate 2 g/hr IV 12/18/2026 9:00 PM"),
    ln("mlhr", "sodium chloride 0.9% 125 mL/hr IV 12/18/2026 9:00 PM"),
    ln("unitskg", "heparin 80 units/kg IV bolus 12/18/2026 9:00 PM"),
    ln("mcghr", "fentanyl 25 mcg/hr patch 12/18/2026 9:00 PM"),
    ln("mgml", "morphine 10 mg/mL IV 12/18/2026 9:00 PM"),
    ln("mgml2", "morphine 4 mg/2 mL IV 12/18/2026 9:00 PM", {
      morphine: ["4 mg|2026-12-18T21:00", "4 mg/2 mL|2026-12-18T21:00"],
    }),
    mar(
      "tab-mgkg",
      ["Medication", "Dose", "Route", "Given"],
      [["vancomycin", "15 mg/kg", "IV", "12/18/2026 9:00 PM"]],
    ),
    mar(
      "tab-unithr",
      ["Medication", "Dose", "Route", "Given"],
      [["heparin", "12 units/kg/hr", "IV", "12/18/2026 9:00 PM"]],
    ),
    mar(
      "tab-conc",
      ["Medication", "Dose", "Route", "Given"],
      [["heparin 5,000 units/mL", "1 mL", "subcut", "12/18/2026 9:00 PM"]],
      { heparin: "1 mL|2026-12-18T21:00" },
    ),
    mar(
      "tab-conc2",
      ["Medication", "Route", "Given"],
      [["heparin 5,000 units/mL", "subcut", "12/18/2026 9:00 PM"]],
    ),
    mar(
      "tab-strength",
      ["Medication", "Strength", "Route", "Given"],
      [["acetaminophen", "325 mg", "by mouth", "12/18/2026 9:00 PM"]],
    ),
    mar(
      "tab-qty",
      ["Medication", "Strength", "Quantity", "Given"],
      [["acetaminophen", "325 mg", "2", "12/18/2026 9:00 PM"]],
    ),
    mar(
      "tab-doses",
      ["Medication", "Dose", "Doses", "Given"],
      [["acetaminophen", "325 mg", "2", "12/18/2026 9:00 PM"]],
      {},
    ),
    ...["Quantity", "Tablets", "Comments"].map((head, i) =>
      mar(
        `tab-half${i}`,
        ["Medication", "Dose", head, "Given"],
        [["acetaminophen", "325 mg", ["1/2 tablet", "1/2", "1-2 tabs"][i]!, "12/18/2026 9:00 PM"]],
      ),
    ),
    ...["1/2 tablet 12/18/2026 9:00 PM", "12/18/2026 9:00 PM (1/2 tablet)", "12/18/2026 9:00 PM 1/2"].map(
      (cell, i) =>
        mar(`half-given${i}`, ["Medication", "Dose", "Given"], [["acetaminophen", "325 mg", cell]]),
    ),
    mar(
      "half-administered",
      ["Medication", "Administered", "Date", "Time"],
      [["acetaminophen 325 mg", "1/2 tablet", "12/18/2026", "9:00 PM"]],
    ),
    mar(
      "every-range",
      ["Medication", "Dose", "Frequency", "Given"],
      [["acetaminophen", "325 mg", "every 4-6 hours as needed", "12/18/2026 9:00 PM"]],
      { acetaminophen: "325 mg|2026-12-18T21:00" },
    ),
    mar(
      "act-given-stopped",
      A,
      [
        ["vancomycin", "1 g", "IV", "12/18/2026 9:00 PM", "Given"],
        ["vancomycin", "1 g", "IV", "12/18/2026 10:00 PM", "Stopped"],
      ],
      { vancomycin: v },
    ),
    mar(
      "act-given-stopped-h",
      A,
      [
        ["vancomycin", "1 g", "IV", "12/18/2026 9:00 PM", "Given"],
        ["vancomycin", "1 g", "IV", "12/18/2026 10:00 PM", "Stopped"],
      ],
      { vancomycin: v },
      "Medications given during your stay",
    ),
    mar(
      "act-started-completed",
      A,
      [
        ["vancomycin", "1 g", "IV", "12/18/2026 9:00 PM", "Started"],
        ["vancomycin", "1 g", "IV", "12/18/2026 10:00 PM", "Completed"],
      ],
      { vancomycin: v },
      "Medications given during your stay",
    ),
    mar("act-verified", A, [["vancomycin", "1 g", "IV", "12/18/2026 9:00 PM", "Verified"]]),
    mar("act-scanned", A, [["vancomycin", "1 g", "IV", "12/18/2026 9:00 PM", "Scanned"]]),
    mar(
      "act-continued",
      A,
      [
        ["vancomycin", "1 g", "IV", "12/18/2026 9:00 PM", "Given"],
        ["vancomycin", "1 g", "IV", "12/19/2026 9:00 AM", "Continued"],
      ],
      { vancomycin: v },
      "Medications given during your stay",
    ),
    mar(
      "start-end",
      ["Medication", "Dose", "Started", "Ended"],
      [["vancomycin", "1 g", "12/18/2026 9:00 PM", "12/18/2026 10:00 PM"]],
      { vancomycin: v },
      "Medications given during your stay",
    ),
    mar(
      "first-last",
      ["Medication", "Dose", "First dose", "Last dose"],
      [["vancomycin", "1 g", "12/16/2026 9:00 PM", "12/18/2026 9:00 PM"]],
      { vancomycin: "1 g|2026-12-16T21:00 2026-12-18T21:00" },
      "Medications given during your stay",
    ),
    mar(
      "first-last-inf",
      ["Medication", "Dose", "First given", "Last given"],
      [["vancomycin", "1 g", "12/16/2026 9:00 PM", "12/16/2026 9:00 PM"]],
      { vancomycin: "1 g|2026-12-16T21:00" },
      "Medications given during your stay",
    ),
    sec("roommate", "Rosa Placeholder"),
    sec("roommate-h", "Rosa Placeholder", true),
    sec("notgiven", "Not given"),
    sec("due", "Due tomorrow"),
    sec("ems", "Before arrival (ambulance)"),
    sec("home", "Taken at home before arrival", true),
    sec("baby", "Baby", true),
    sec("sched", "Upcoming", true),
    sec("bed", "Bed 4"),
    sec("for-baby", "For baby"),
    sec("last-adm", "Last admission"),
    sec("prev", "Last visit", true),
    sec("given-hosp", "Given at Lakeside Hospital 12/18"),
    sec("next24", "Next 24 hours"),
    sec("given-to", "Given to baby"),
    sec("given-twin", "Given to twin B", true),
    sec("ordered", "Ordered by Dr. Reyes", false, true),
    sec("date", "Given on", false, true),
    sec("reason-ref", "Reason not given"),
    D("two-names", [
      p("Name: Pia Fictional"),
      G,
      p("cefepime 2 g IV 12/18/2026 9:00 PM"),
      p("Name: Rosa Placeholder"),
      h("Medications given during your stay"),
      p("heparin 5,000 units subcut 12/18/2026 2:00 PM"),
    ]),
    D(
      "es-mar",
      [
        h("Medicamentos administrados"),
        t(["Medicamento", "Dosis", "Vía", "Fecha y hora"], ["cefepime", "2 g", "IV", "18/12/2026 21:00"]),
      ],
      { cefepime: "2 g|2026-12-18T21:00" },
    ),
    D(
      "es-status",
      [
        h("Medicamentos administrados"),
        t(
          ["Medicamento", "Dosis", "Vía", "Fecha y hora", "Estado"],
          ["cefepime", "2 g", "IV", "18/12/2026 21:00", "Diferido"],
          ["heparin", "5,000 unidades", "SC", "18/12/2026 14:00", "Administrado"],
        ),
      ],
      { heparin: "5,000 unidades|2026-12-18T14:00" },
    ),
    D("es-prose", [
      h("Medicamentos administrados"),
      p("cefepime 2 g IV 18/12/2026 21:00"),
      p("La dosis de las 21:00 quedó pendiente."),
    ]),
    D("es-prose2", [
      h("Medicamentos administrados"),
      p("cefepime 2 g IV 18/12/2026 21:00"),
      h("Notas"),
      p("El cefepime no pasó por falla de la vena."),
    ]),
    D("es-prose3", [
      h("Medicamentos administrados"),
      p("cefepime 2 g IV 18/12/2026 21:00"),
      h("Notas"),
      p("Las horas de arriba son las programadas."),
    ]),
    D(
      "two-stays",
      [G, p("cefepime 2 g IV 12/18/2026 9:00 PM", "heparin 5,000 units subcut 11/02/2026 2:00 PM")],
      { cefepime: "2 g|2026-12-18T21:00" },
    ),
    D("after-dc", [G, p("cefepime 2 g IV 12/19/2026 11:00 PM")], { cefepime: "2 g|2026-12-19T23:00" }),
    D(
      "er-one-day",
      [h("Medications you received today"), p("ketorolac 30 mg IV 9:15 PM", "ondansetron 4 mg IV 9:20 PM")],
      {},
    ),
    ln(
      "wrapped",
      [
        "cefepime 2 g IV every 12 hours",
        "12/17/2026 9:00 PM",
        "12/18/2026 9:00 AM",
        "Next dose 12/18/2026 9:00 PM",
      ],
      { cefepime: "2 g|2026-12-17T21:00 2026-12-18T09:00" },
    ),
    ln("next-in", ["cefepime 2 g IV 12/18/2026 9:00 AM; next 12/18/2026 9:00 PM"], {
      cefepime: "2 g|2026-12-18T09:00",
    }),
    ln("then", ["cefepime 2 g IV 12/18/2026 9:00 AM then every 12 hours"], {
      cefepime: "2 g|2026-12-18T09:00",
    }),
    ln(
      "brand-other",
      ["Lantus 20 units subcut 12/18/2026 9:00 PM", "Novolog 5 units subcut 12/18/2026 5:00 PM"],
      {
        Lantus: "20 units|2026-12-18T21:00",
        Novolog: "5 units|2026-12-18T17:00",
        "Insulin glargine": "20 units|2026-12-18T21:00",
        "Insulin aspart": "5 units|2026-12-18T17:00",
      },
    ),
    ln("premix", ["piperacillin-tazobactam 3.375 g IV 12/18/2026 9:00 PM"], {
      "Piperacillin-tazobactam": "3.375 g|2026-12-18T21:00",
      "piperacillin and tazobactam": "3.375 g|2026-12-18T21:00",
    }),
  ];
};
