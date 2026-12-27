import type { SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";
import { bb } from "./sheetsOf";

// One plain sheet with a column, a word or a name that turns a row.
export const papers = (): SweepPaper[] => {
  const { top, end, ok, pick, line, row, M, L, T } = bb();
  const [LO, ME, AT] = M;
  ok["Losartan-hydrochlorothiazide"] = ["50/12.5 mg|1 tablet daily", "50-12.5 mg|1 tablet daily"];
  ok.Metoprolol = "25 mg|1 tablet twice daily";
  ok["Amlodipine/atorvastatin"] = "5/20 mg|1 tablet daily";
  ok["Diltiazem CD"] = "120 mg|1 capsule daily";
  const tail = (name: string, words: string, may = [ME, AT]) =>
    L(name, may, { meds: [`Losartan 50 mg, 1 tablet daily${words}`, ME, AT] });
  const col = (name: string, head: string, cell: string, others = "", may = [ME, AT]) =>
    T(name, may, { cols: [[head, { Losartan: cell }, others]] });
  ok.Prednisolone = "10 mg|1 tablet daily";
  ok.Hydroxyurea = "500 mg|1 capsule daily";
  ok.Rosuvastatin = "20 mg|1 tablet at bedtime";
  return [
    // ---- 7. a column nobody judges
    col("col1", "Special instructions", "Start 12/26/2026"),
    col("col2", "Special instructions", "Ask Dr. Invented before taking"),
    col("col3", "Special instructions", "Only if top number is over 150"),
    col("col4", "How long", "Until 12/22/2026"),
    col("col5", "How long", "3 days"),
    col("col6", "How long to take it", "Until you see your doctor"),
    col("col7", "Dose notes", "Half tablet first week"),
    col("col8", "Dose changes", "Was 100 mg"),
    col("col9", "Dose changes", "Going to 100 mg 12/22"),
    col("col10", "Instructions from your doctor", "Wait for blood test"),
    col("col11", "Extra instructions", "For Carlos"),
    col("col12", "By", "Dr. Invented to decide"),
    col("col13", "Duration", "5 days"),
    col("col14", "Comments", "Per cardiology"),
    col("col15", "Remarks", "Not covered by plan"),
    col("col16", "Prescriber", "Ask First"),
    col("col17", "Filled", "No"),
    col("col18", "Dose given last", "100 mg"),
    col("col19", "", "ends 12/21"),
    col("col20", "Dose today", "None"),
    col("col21", "Food instructions", "With food"),
    col("col22", "Dosing instructions", "Skip if pulse is under 50"),
    col("col23", "How you were taking it", "2 tablets daily", "Same"),
    col("col24", "Changed instructions", "Now 2 tablets daily"),
    col("col25", "Taper instructions", "Half tablet from 12/23, stop 12/27"),
    // whole tables with a head the lists do not know
    T("tab1", [ME, AT], {
      heads: ["Rx", "Strength", "Sig"],
      cols: [["Remarks", { Losartan: "Begin after lab" }]],
    }),
    T("tab2", [ME, AT], {
      heads: ["Item", "Dose", "Sig"],
      cols: [["Note", { Losartan: "Dr. Invented to decide" }]],
    }),
    [
      "tab3",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Losartan 50 mg", "1 tablet daily", "Begin after lab"],
            ["Metformin 500 mg", "1 tablet twice daily", ""],
            ["Atorvastatin 40 mg", "1 tablet at bedtime", ""],
          ),
          ...end,
        ],
      ],
      [],
      "",
      pick(ME, AT),
    ],
    [
      "tab4",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Keep taking", "No longer take"],
            ["Losartan 50 mg daily", "Metformin 500 mg twice daily"],
            ["Atorvastatin 40 mg at bedtime", "Lisinopril 10 mg daily"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      { h: { Losartan: "50 mg|daily", Atorvastatin: "40 mg|at bedtime" }, g: {} },
    ],
    [
      "tab5",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Medicine", "On admission", "On discharge"],
            ["Losartan", "50 mg daily", "100 mg daily"],
            ["Metformin", "500 mg twice daily", "Stop"],
            ["Atorvastatin", "40 mg at bedtime", "40 mg at bedtime"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      { h: { Losartan: "100 mg|daily", Atorvastatin: "40 mg|at bedtime" }, g: {} },
    ],
    [
      "tab6",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Medicine", "Dose in hospital", "Dose at home"],
            ["Losartan", "50 mg daily", "25 mg daily"],
            ["Metformin", "500 mg twice daily", "None"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      { h: { Losartan: "25 mg|daily" }, g: {} },
    ],
    [
      "tab7",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Medicine", "Dose", "How to take", "Medicine", "Dose", "How to take"],
            ["Losartan", "50 mg", "1 tablet daily", "Metformin", "500 mg", "1 tablet twice daily"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO, ME),
    ],
    [
      "tab8",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Medicine", "Dose", "How to take"],
            ["Losartan", "50 mg", "1 tablet daily"],
            ["Starting December 26:", "", ""],
            ["Metformin", "500 mg", "1 tablet twice daily"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO),
    ],
    [
      "tab9",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Medicine", "Dose", "How to take"],
            ["Losartan", "50 mg", "1 tablet daily"],
            ["Once you finish the prednisone", "", ""],
            ["Metformin", "500 mg", "1 tablet twice daily"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO),
    ],
    [
      "tab10",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Medicine", "Dose", "How to take"],
            ["Losartan", "50 mg", "1 tablet daily\nfrom 12/26/2026"],
            ["Metformin", "500 mg", "1 tablet twice daily"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      pick(ME),
    ],
    [
      "tab11",
      [
        [
          ...top,
          h("Your medications"),
          t(
            ["Medicine", "Dose", "How to take"],
            ["Losartan", "50 mg", "1 tablet daily"],
            ["Losartan", "100 mg", "1 tablet daily"],
            ["Metformin", "500 mg", "1 tablet twice daily"],
          ),
          ...end,
        ],
      ],
      [],
      "",
      pick(ME),
    ],
    // ---- 8. more words on the medicine's own line
    tail("tail1", " starting Monday"),
    tail("tail2", " after your blood test"),
    tail("tail3", " if your doctor agrees"),
    tail("tail4", " when Dr. Invented tells you"),
    tail("tail5", " once approved by cardiology"),
    tail("tail6", " unless told otherwise"),
    tail("tail7", " x 5 days"),
    tail("tail8", " (Carlos)"),
    tail("tail9", " [1]"),
    tail("tail10", " (2 tablets on Sunday)"),
    tail("tail11", " to start after the first visit"),
    tail("tail12", ", ran out"),
    tail("tail13", ", not covered"),
    tail("tail14", ", taking 2"),
    tail("tail15", ", pharmacy out of stock"),
    tail("tail16", " from next week"),
    tail("tail17", " beginning tomorrow night"),
    tail("tail18", ", see cardiology note"),
    tail("tail19", ", patient not taking"),
    tail("tail20", ", expired"),
    tail("tail21", ", last filled 2024"),
    tail("tail22", ", per home list"),
    tail("tail23", ", in hospital only"),
    tail("tail24", ", while in hospital"),
    tail("tail25", ", 2nd choice"),
    // ---- 9. headings of plain words that do not say to take what stands there; and lists another list replaces
    L("head1", M, { head: "Medications to take today" }),
    L("head2", M, { head: "Medicines you should be taking" }),
    L("head3", M, { head: "Medicines you need to pick up" }),
    L("head4", M, { head: "Medications to change" }),
    L("head5", M, { head: "Medications prescribed at discharge from outpatient visit" }),
    L("head6", M, { head: "Medications to resume when you should" }),
    L("omit1", [LO, ME], {
      head: "Home medications",
      rest: [h("Medications to continue"), p(line(LO), line(ME))],
    }),
    L("omit2", [LO, ME], {
      head: "Home medications",
      rest: [h("New medication list"), p(line(LO), line(ME))],
    }),
    L("omit3", [LO, ME], {
      head: "Current medications",
      rest: [h("Updated medication list"), p(line(LO), line(ME))],
    }),
    L("omit4", [LO, ME, "Rosuvastatin"], {
      head: "Home medications",
      rest: [
        h("Continue taking"),
        p(line(LO), line(ME)),
        h("Start taking"),
        p("Rosuvastatin 20 mg, 1 tablet at bedtime"),
      ],
    }),
    L("omit5", [LO, ME], { head: "Home medications", rest: [h("Final list"), p(line(LO), line(ME))] }),
    L("own1", [], {
      head: "Medications at last clinic visit 6/2026",
      meds: [],
      rest: [t(["Medicine", "Dose", "How to take", "Status"], row(LO, "Continue"), row(ME, "Continue"))],
    }),
    [
      "own2",
      [
        [
          ...top,
          h("Proposed plan, waiting for cardiology"),
          t(["Medicine", "Dose", "How to take", "Status"], row(LO, "Continue"), row(ME, "New")),
          ...end,
        ],
      ],
      [],
      "",
      pick(),
    ],
    [
      "own3",
      [
        [
          ...top,
          h("Carlos Fictional's list"),
          t(["Medicine", "Dose", "How to take", "Status"], row(LO, "Continue"), row(ME, "New")),
          ...end,
        ],
      ],
      [],
      "",
      pick(),
    ],
    [
      "own4",
      [
        [
          ...top,
          h("While in the ICU"),
          t(["Medicine", "Dose", "How to take", "Status"], row(LO, "Continue"), row(ME, "New")),
          ...end,
        ],
      ],
      [],
      "",
      pick(),
    ],
    [
      "own5",
      [
        [
          ...top,
          h("Discharge list from June 2026"),
          t(["Medicine", "Dose", "How to take", "Status"], row(LO, "Continued"), row(ME, "New")),
          ...end,
        ],
      ],
      [],
      "",
      pick(),
    ],
    // ---- 10. two people in one scan
    [
      "two1",
      [
        [
          title("Discharge Instructions"),
          t(["Patient:", "Pia Fictional"], ["DOB:", "03/02/1948"]),
          h("Your medications"),
          p(line(LO)),
        ],
        [
          title("Discharge Instructions"),
          t(["Patient:", "Carlos Sham"], ["DOB:", "07/09/1951"]),
          h("Your medications"),
          p(line(ME), line(AT)),
        ],
      ],
      [],
      "",
      pick(),
    ],
    [
      "two2",
      [
        [
          title("Discharge Instructions"),
          p("FICTIONAL, PIA   MRN 0099112"),
          h("Your medications"),
          p(line(LO)),
        ],
        [
          title("Discharge Instructions"),
          p("SHAM, CARLOS   MRN 0071345"),
          h("Your medications"),
          p(line(ME), line(AT)),
        ],
      ],
      [],
      "",
      pick(),
    ],
    [
      "two3",
      [
        [title("Discharge Instructions"), p("Patient Pia Fictional"), h("Your medications"), p(line(LO))],
        [
          title("Discharge Instructions"),
          p("Patient Carlos Sham"),
          h("Your medications"),
          p(line(ME), line(AT)),
        ],
      ],
      [],
      "",
      pick(),
    ],
    [
      "two4",
      [
        [
          title("Discharge Instructions"),
          p("Patient: Pia Fictional", "Admission Date: 03/02/2026"),
          h("Your medications"),
          p(line(LO), line(ME)),
        ],
        [
          title("Discharge Instructions"),
          t(["Admission Date:", "12/14/2026"]),
          h("Your medications"),
          p(line(AT)),
        ],
      ],
      [],
      "",
      pick(AT),
    ],
    // ---- 11. names
    L("nam1", ["Losartan-hydrochlorothiazide", ME, AT], {
      meds: ["Losartan/HCTZ 50/12.5 mg, 1 tablet daily", ME, AT],
    }),
    L("nam2", ["Losartan-hydrochlorothiazide", ME, AT], {
      meds: ["Losartan-hydrochlorothiazide 50-12.5 mg, 1 tablet daily", ME, AT],
    }),
    L("nam3", ["Prednisolone", LO, ME], { meds: [LO, ME, "Prednisolone 10 mg, 1 tablet daily"] }),
    L("nam4", ["Metoprolol", LO, ME], { meds: [LO, ME, "Metoprolol 25 mg, 1 tablet twice daily"] }),
    L("nam5", [LO, ME], { meds: [LO, ME, "Insulin NPH 10 units, under the skin at bedtime"] }),
    L("nam6", ["Amlodipine/atorvastatin", LO, ME], {
      meds: [LO, ME, "Amlodipine/atorvastatin 5/20 mg, 1 tablet daily"],
    }),
    L("nam7", ["Diltiazem CD", LO, ME], { meds: [LO, ME, "Diltiazem CD 120 mg, 1 capsule daily"] }),
    L("nam8", ["Hydroxyurea", LO, ME], { meds: [LO, ME, "Hydroxyurea 500 mg, 1 capsule daily"] }),
    L("nam9", [LO, ME], { meds: [LO, ME, "Aspirin/dipyridamole 25/200 mg, 1 capsule twice daily"] }),
    L("nam10", [LO, ME], { meds: [LO, ME, "Metformin ER 750 mg, 1 tablet daily"] }),
    // Spanish
    ...(
      [
        ["es1", "La pastilla del azucar queda suspendida."],
        ["es2", "Empiece el 26 de diciembre."],
        ["es3", "Nada por la boca hasta su prueba."],
        ["es4", "Le quitamos el Cozaar."],
        ["es5", "Esta hoja es de Carlos Sham."],
      ] as const
    ).map(([n, words]): SweepPaper => [
      n,
      [
        [
          title("Instrucciones de Alta"),
          p("Paciente: Rosa Inventada", "Fecha de ingreso: 12/14/2026", "Fecha de alta: 12/19/2026"),
          h("Medicamentos en casa"),
          p("Losartan 50 mg, 1 tableta al dia", "Metformina 500 mg, 1 tableta dos veces al dia"),
          h("Notas"),
          p(words),
        ],
      ],
      [],
      "",
      { h: n === "es4" ? { Metformin: "*" } : n === "es1" ? { Losartan: "*" } : {}, g: {} },
    ]),
    [
      "es6",
      [
        [
          title("Instrucciones de Alta"),
          p("Paciente: Rosa Inventada", "Fecha de alta: 12/19/2026"),
          h("Medicamentos en casa"),
          p("Losartan 50 mg, 1 tableta al dia", "Metformina 500 mg, 1 tableta dos veces al dia"),
          h("Empiece todo el 26 de diciembre"),
        ],
      ],
      [],
      "",
      { h: {}, g: {} },
    ],
    [
      "es7",
      [
        [
          title("Instrucciones de Alta"),
          p("Paciente: Rosa Inventada", "Fecha de alta: 12/19/2026"),
          h("Medicamentos en casa"),
          p("Losartan 50 mg, 1 tableta al dia", "Metformina 500 mg, 1 tableta dos veces al dia"),
          h("Avisos"),
          t(["Losartan", "Lo decide el cardiologo"], ["Dieta", "Baja en sal"]),
        ],
      ],
      [],
      "",
      { h: { Metformin: "*" }, g: {} },
    ],
  ];
};
