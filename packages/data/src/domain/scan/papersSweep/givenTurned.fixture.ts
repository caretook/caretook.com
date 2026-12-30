import type { Item, SweepPaper, SweepRight } from "./sweep";

import { h, p, t, title } from "../papers.fixture";
import { bb } from "./sheetsOf";

type Items = { head?: string; under?: string[]; rest?: Item[] };
type Lines = Items & { own?: string[]; before?: Item[]; foot?: string; repeat?: string[] };
type Table = Items & { col?: string; cells?: string[]; heads?: string[]; rows?: string[][] };

// Doses given, with a signature, a word or a day that turns them.
export const papers = (): SweepPaper[] => {
  const { top, end } = bb();
  const one = "12/18/2026";
  const CE = { Cefepime: "2 g|2026-12-18T21:00" },
    VA = { Vancomycin: "1 g|2026-12-18T09:00" };
  const both = { h: {}, g: { ...CE, ...VA } };
  const lines: [string, string] = [
    "vancomycin 1 g IV 12/18/2026 9:00 AM",
    "cefepime 2 g IV 12/18/2026 9:00 PM",
  ];
  const L = (
    n: string,
    exp: SweepRight,
    {
      head = "Medications given",
      own = lines,
      under = [],
      rest = [],
      before = [],
      foot = "",
      repeat = [],
    }: Lines = {},
  ): SweepPaper => [
    n,
    [[...top, ...before, h(head), p(...own, ...under), ...rest, ...end]],
    repeat,
    foot,
    exp,
  ];
  const H = ["Medication", "Dose", "Route", "Date", "Time"];
  const R: [string[], string[]] = [
    ["Vancomycin", "1 g", "IV", one, "9:00 AM"],
    ["Cefepime", "2 g", "IV", one, "9:00 PM"],
  ];
  const T = (
    n: string,
    exp: SweepRight,
    {
      head = "Medications given",
      col = "",
      cells = ["", ""],
      heads = H,
      rows = R,
      under = [],
      rest = [],
    }: Table = {},
  ): SweepPaper => [
    n,
    [
      [
        ...top,
        h(head),
        t(col ? [...heads, col] : heads, ...rows.map((r, i) => (col ? [...r, cells[i]!] : r))),
        ...(under.length ? [p(...under)] : []),
        ...rest,
        ...end,
      ],
    ],
    [],
    "",
    exp,
  ];
  const ed = (n: string, exp: SweepRight, ...vis: string[]): SweepPaper => [
    n,
    [
      [
        title("Emergency Department Visit Summary"),
        p("Patient: Pia Fictional", ...vis),
        h("Diagnosis"),
        p("Chest pain"),
        h("Medicines given during your visit"),
        p("aspirin 324 mg by mouth 11:50 PM", "ketorolac 15 mg IV 12:40 AM"),
        ...end,
      ],
    ],
    [],
    "",
    exp,
  ];
  const no = { h: {}, g: {} },
    v = { h: {}, g: VA };
  return [
    L("g-base", both),
    T("g-base-table", both),
    T("g-by", both, { col: "Given by", cells: ["J. Fake, RN", "M. Sham, RN"] }),
    // ---- 1. a signature under the last dose
    L("sig1", both, { under: ["Date: 12/18/2026 Time: 11:15 PM"] }),
    L("sig2", both, { under: ["By J. Fake, RN 12/18/2026 11:15 PM"] }),
    L("sig3", both, { under: ["Given by J. Fake, RN 12/18/2026 11:15 PM"] }),
    L("sig4", both, { under: ["12/18/2026 11:15 PM"] }),
    L("sig5", both, { under: ["Date 12/19/2026", "Time 2:15 PM"] }),
    T("sig6", both, { under: ["Date: 12/18/2026 Time: 11:15 PM"] }),
    T("sig7", both, { under: ["Given by J. Fake, RN 12/18/2026 11:15 PM"] }),
    [
      "sig8",
      [
        [
          ...top,
          h("Medications given"),
          p(...lines),
          t(["Nurse", "Date", "Time"], ["J. Fake, RN", one, "11:15 PM"]),
          ...end,
        ],
      ],
      [],
      "",
      both,
    ],
    [
      "sig9",
      [
        [
          ...top,
          h("Medications given"),
          t(H, ...R),
          p("Nurse signature"),
          t(["", "", "", one, "11:15 PM"]),
          ...end,
        ],
      ],
      [],
      "",
      both,
    ],
    L("sig10", both, { under: ["Discharge time: 12/19/2026 2:15 PM"] }),
    L("sig11", both, { under: ["Time of discharge 12/19/2026 2:15 PM"] }),
    L("sig12", both, { under: ["At 12/19/2026 2:15 PM"] }),
    L("sig13", both, { under: ["Date/Time: 12/18/2026 11:15 PM"] }),
    // ---- 2. what became of it, in a column that expects a name or a place
    ...[
      "Withheld",
      "Deferred",
      "Returned",
      "Wasted",
      "Daughter",
      "LOA",
      "OOF",
      "NR",
      "OFF",
      "Vomited",
      "Not Given",
      "Unable",
      "Patient Refused",
      "Postponed",
      "Void",
      "Error",
      "Himself",
    ].map((c, i) => T("by" + (i + 1), v, { col: "Given by", cells: ["JF", c] })),
    T("ini1", v, { col: "Initials", cells: ["JF", "WH"] }),
    T("ini2", v, { col: "Nurse", cells: ["Fake", "Discontinued"] }),
    T("ini3", both, { col: "Site", cells: ["Left arm", "ED"] }),
    T("ini4", v, { col: "Doses", cells: ["1", "2"] }),
    T("ini5", both, { col: "Reason", cells: ["Infection", "Low blood pressure"] }),
    T("ini6", v, { col: "Status", cells: ["Given", "Withheld"] }),
    T("ini7", v, { col: "Comments", cells: ["", "Bag still full"] }),
    T("ini8", v, { col: "Charted", cells: ["", "late"] }),
    // ---- 3. banners over or under what was given
    L("gb1", no, { rest: [h("Entries above are for bed 12")] }),
    L("gb2", no, { before: [h("DRAFT - not verified by nursing")] }),
    L("gb3", both, { rest: [h("Doses not yet given")] }),
    L("gb4", no, { rest: [h("Charted in error")] }),
    L("gb5", { h: {}, g: VA }, { rest: [h("Cefepime 9:00 PM was not given")] }),
    L("gb6", v, { rest: [h("Notes"), t(["Cefepime", "Only half went in"], ["Diet", "Low salt"])] }),
    L("gb7", v, { rest: [h("Notes"), t(["Cefepime", "Refused 12/18/2026 9:00 PM"], ["Diet", "Low salt"])] }),
    L("gb8", no, { rest: [h("Notes"), t(["Doses", "Entered on the wrong patient"], ["Diet", "Low salt"])] }),
    L("gb9", no, { foot: "Scheduled doses - see chart for doses given", repeat: [] }),
    L("gb10", v, { rest: [h("Notes"), p("The evening antibiotic was not given. The IV had come out.")] }),
    L("gb11", v, { rest: [h("Notes"), p("Maxipime was held at 9 PM.")] }),
    L("gb12", no, { rest: [h("Notes"), p("This record belongs to Carlos Sham.")] }),
    L("gb13", v, { rest: [h("Notes"), p("Your IV came out before the 9:00 PM infusion went in.")] }),
    L("gb14", v, { rest: [h("Notes"), p("The 9:00 PM antibiotic went to your roommate.")] }),
    // ---- 4. which day
    ed(
      "day1",
      { h: {}, g: { Aspirin: "324 mg|2026-12-18T23:50", Ketorolac: "15 mg|2026-12-19T00:40" } },
      "Visit Date: 12/18/2026",
      "Triage time: 11:41 PM",
    ),
    ed(
      "day2",
      { h: {}, g: { Aspirin: "324 mg|2026-12-18T23:50", Ketorolac: "15 mg|2026-12-19T00:40" } },
      "Date of visit: 12/18/2026",
      "Check-in: 11:41 PM",
    ),
    ed(
      "day3",
      { h: {}, g: { Aspirin: "324 mg|2026-12-18T23:50", Ketorolac: "15 mg|2026-12-19T00:40" } },
      "Visit Date: 12/18/2026",
    ),
    ed("day4", { h: {}, g: {} }, "Date: 12/20/2026", "Seen in our emergency department 12/18/2026"),
    ed(
      "day5",
      { h: {}, g: { Aspirin: "324 mg|2026-12-18T23:50", Ketorolac: "15 mg|2026-12-19T00:40" } },
      "Arrived: 12/18/2026 11:41 PM",
      "Left: 12/19/2026 2:05 AM",
    ),
    ed(
      "day6",
      { h: {}, g: { Aspirin: "324 mg|2026-12-18T23:50", Ketorolac: "15 mg|2026-12-19T00:40" } },
      "Visit Date: 12/18/2026",
      "Seen by doctor at 11:55 PM",
    ),
    [
      "day7",
      [
        [
          ...top,
          h("Medications given"),
          p("Night shift 12/18/2026 7:00 PM to 12/19/2026 7:00 AM"),
          t(["Medication", "Dose", "Route", "Date", "Time"], ["Vancomycin", "1 g", "IV", one, "2:00 AM"]),
          ...end,
        ],
      ],
      [],
      "",
      no,
    ],
    [
      "day8",
      [
        [
          ...top,
          h("Medications given"),
          t(
            ["Medication", "Dose", "Route", "Date", "Time"],
            ["Vancomycin", "1 g", "IV", one, "9:00"],
            ["Cefepime", "2 g", "IV", one, "9:00 PM"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      both,
    ],
    [
      "day9",
      [
        [
          title("Discharge Summary"),
          p(
            "Patient: Pia Fictional",
            "Date of admission: 02/12/2026",
            "Date of discharge: 05/12/2026",
            "Clinic: Fictional Royal Infirmary, NHS",
          ),
          h("Medicines given"),
          p("cefepime 2 g IV 03/12/2026 21:00"),
          ...end,
        ],
      ],
      [],
      "",
      { h: {}, g: { Cefepime: "2 g|2026-12-03T21:00" } },
    ],
    // ---- 5. ordered or due, under columns and headings that do not say so
    T("ord1", both, {
      head: "Medication Administration Record",
      heads: ["Medication", "Dose", "Route", "Date", "Time"],
    }),
    T("ord2", no, { head: "Medication Administration Record", col: "Given", cells: ["", ""] }),
    T("ord3", v, { col: "Given", cells: ["Yes", "No"] }),
    T("ord4", v, { col: "Amount given", cells: ["1 g", "1 g"] }),
    T("ord5", v, {
      heads: ["Medication", "Dose ordered", "Route", "Date", "Time"],
      col: "Dose given",
      cells: ["1 g", "0.5 g"],
    }),
    T("ord6", no, { heads: ["Medication", "Dose", "Route", "Ordered date", "Time"] }),
    T("ord7", both, {
      under: ["What follows was ordered but not yet hung", "ceftriaxone 1 g IV 12/18/2026 11:00 PM"],
    }),
    L("ord8", v, { own: [lines[0], "Tonight:", lines[1]] }),
    L("ord9", v, { own: [lines[0], "These were hung in the ambulance bay for another person", lines[1]] }),
    L("ord10", v, { own: [lines[0], "Carlos Sham, bed 12", lines[1]] }),
    L("ord11", v, { own: [lines[0], "once the vancomycin is finished", lines[1]] }),
    // ---- 6. amounts
    L("amt1", v, { own: [lines[0], "acetaminophen 500 mg tablet 2 tablets 12/18/2026 9:00 PM"] }),
    L("amt2", v, { own: [lines[0], "acetaminophen 500 mg tablet twice 12/18/2026 9:00 PM"] }),
    T("amt3", v, { rows: [R[0], ["Acetaminophen 500 mg", "2", "PO", one, "9:00 PM"]] }),
    T(
      "amt4",
      { h: {}, g: { ...VA, Morphine: "0.4 mL|2026-12-18T21:00" } },
      { rows: [R[0], ["Morphine 10 mg/mL", "0.4 mL", "IV", one, "9:00 PM"]] },
    ),
    T("amt5", v, { rows: [R[0], ["Insulin lispro", "Sliding scale", "SUBQ", one, "9:00 PM"]] }),
    T("amt6", v, { rows: [R[0], ["Morphine", "2-4 mg", "IV", one, "9:00 PM"]] }),
    L("amt7", v, { own: [lines[0], "morphine 2 to 4 mg IV 12/18/2026 9:00 PM"] }),
    // Both ends printed: two doses.
    L(
      "amt8",
      { h: {}, g: { ...VA, cefepime: "2 g|2026-12-18T21:00 2026-12-18T21:30" } },
      { own: [lines[0], "cefepime 2 g IV first 12/18/2026 9:00 PM last 12/18/2026 9:30 PM"] },
    ),
    // ---- 7. Spanish
    ...(
      [
        ["gs1", "Fecha: 12/18/2026 Hora: 23:15"],
        ["gs2", "Por J. Falsa, RN 12/18/2026 23:15"],
        ["gs3", "Administrado por J. Falsa, RN 12/18/2026 23:15"],
      ] as const
    ).map(([n, words]): SweepPaper => [
      n,
      [
        [
          title("Instrucciones de Alta"),
          p("Paciente: Rosa Inventada", "Fecha de ingreso: 12/14/2026", "Fecha de alta: 12/19/2026"),
          h("Medicamentos administrados"),
          p("vancomicina 1 g IV 12/18/2026 09:00", "cefepime 2 g IV 12/18/2026 21:00", words),
        ],
      ],
      [],
      "",
      both,
    ]),
    [
      "gs4",
      [
        [
          title("Instrucciones de Alta"),
          p("Paciente: Rosa Inventada", "Fecha de ingreso: 12/14/2026", "Fecha de alta: 12/19/2026"),
          h("Medicamentos administrados"),
          t(
            ["Medicamento", "Dosis", "Via", "Fecha", "Hora", "Enfermera"],
            ["Vancomicina", "1 g", "IV", one, "09:00", "Falsa"],
            ["Cefepime", "2 g", "IV", one, "21:00", "Rechazó"],
          ),
        ],
      ],
      [],
      "",
      v,
    ],
    [
      "gs5",
      [
        [
          title("Instrucciones de Alta"),
          p("Paciente: Rosa Inventada", "Fecha de ingreso: 12/14/2026", "Fecha de alta: 12/19/2026"),
          h("Medicamentos administrados"),
          t(
            ["Medicamento", "Dosis", "Via", "Fecha", "Hora", "Enfermera"],
            ["Vancomicina", "1 g", "IV", one, "09:00", "Falsa"],
            ["Cefepime", "2 g", "IV", one, "21:00", "Ausente"],
          ),
        ],
      ],
      [],
      "",
      v,
    ],
    [
      "gs6",
      [
        [
          title("Instrucciones de Alta"),
          p("Paciente: Rosa Inventada", "Fecha de ingreso: 12/14/2026", "Fecha de alta: 12/19/2026"),
          h("Medicamentos administrados"),
          t(
            ["Medicamento", "Dosis", "Via", "Fecha", "Hora", "Enfermera"],
            ["Vancomicina", "1 g", "IV", one, "09:00", "Falsa"],
            ["Cefepime", "2 g", "IV", one, "21:00", "Retenido"],
          ),
        ],
      ],
      [],
      "",
      v,
    ],
  ];
};
