import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Home lists: rows' own words, two lists, two people, Spanish, pages.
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
  const H = h("Discharge medications");
  const m = ["500 mg|1 tablet twice daily", "500 mg|- 1 tablet twice daily"];
  const ln = (n: string, s: string, ok: string | string[] | null = null) =>
    D("l-" + n, [H, p(s, "metformin 500 mg - 1 tablet twice daily")], {
      metformin: m,
      ...(ok && { losartan: ok }),
    });
  const ES = h("Medicamentos para tomar en casa"),
    T = (r: string[][]) => t(["Medicamento", "Dosis", "Cómo tomar"], ...r);
  const esr = [
    ["losartan", "50 mg", "1 tableta al día"],
    ["metformin", "500 mg", "1 tableta dos veces al día"],
  ];
  const eb = { losartan: "50 mg|1 tableta al día", metformin: "500 mg|1 tableta dos veces al día" };
  const es = (n: string, s: string, ok: Right = {}) =>
    D("es-" + n, [ES, T(esr), h("Indicaciones"), p(s)], ok);
  const EN = [
      ["losartan", "50 mg", "1 tablet daily"],
      ["metformin", "500 mg", "1 tablet twice daily"],
    ],
    ET = (r = EN) => t(["Medicine", "Dose", "How to take"], ...r);
  const l = "50 mg|1 tablet daily",
    b = { losartan: l, metformin: m };
  const other = (n: string, line: string, line2: string): SweepPaper => [
    "pp-" + n,
    [
      [title("After Visit Summary"), p(line), h("Your medications"), ET([EN[0]!])],
      [title("After Visit Summary"), p(line2), h("Your medications"), ET([EN[1]!])],
    ],
    [],
    "",
    { h: {}, g: {} },
  ];
  const prose = (n: string, s: string, ok: Right = {}) =>
    D("pr-" + n, [H, ET(), h("Hospital course"), p(s)], ok);
  return [
    ln("when-told", "losartan 50 mg - 1 tablet daily when your doctor says so"),
    ln("after-labs", "losartan 50 mg - 1 tablet daily once labs are back"),
    ln("wife", "losartan 50 mg - 1 tablet daily - wife"),
    ln("rx", "losartan 50 mg - 1 tablet daily - not filled"),
    ln("ask", "losartan 50 mg - 1 tablet daily - ask Dr. Reyes"),
    ln("was", "losartan 50 mg - 1 tablet daily (was 25 mg)", [
      "50 mg|1 tablet daily",
      "50 mg|- 1 tablet daily",
    ]),
    ln("to", "losartan 50 mg to 100 mg - 1 tablet daily"),
    ln("or", "losartan 50 mg or 100 mg - 1 tablet daily"),
    ln("arrow", "losartan 25 mg -> 50 mg - 1 tablet daily"),
    ln("alt", "losartan 50 mg - 1 tablet daily or valsartan 80 mg daily"),
    ln("last", "losartan 50 mg - 1 tablet daily, last dose 12/18"),
    ln("paren", "losartan 50 mg (1 tablet daily)", l),
    ln("completed", "losartan 50 mg - 1 tablet daily, course complete"),
    ln("dcd", "losartan 50 mg - 1 tablet daily DC'd 12/18"),
    ln("dc", "losartan 50 mg - 1 tablet daily - d/c"),
    ln("notc", "losartan 50 mg - 1 tablet daily N/A"),
    ln("inpt", "losartan 50 mg - 1 tablet daily (inpatient)"),
    ln("pre", "losartan 50 mg - 1 tablet daily (pre-op)"),
    ln("off", "losartan 50 mg - 1 tablet daily - off since 12/15"),
    es("suspender", "No tome losartan hasta su próxima cita.", { metformin: eb.metformin }),
    es("espere", "Espere a que lo llamemos antes de empezar losartan.", { metformin: eb.metformin }),
    es("pregunte", "Pregunte a su doctor si continua con losartan.", { metformin: eb.metformin }),
    es("cuando", "Tome losartan cuando su doctor llame.", { metformin: eb.metformin }),
    es("todo", "Pregunte a su médico por estos medicamentos.", eb),
    es("todo2", "Espere la llamada de la clínica para empezar lo de arriba.", {}),
    es("ok", "Beba mucha agua y descanse.", eb),
    es("presion", "Tome losartan si tiene la presion alta.", { metformin: eb.metformin }),
    es("noche", "Tome metformin en la noche con comida.", { losartan: eb.losartan }),
    es("ok2", "No fume. No tome alcohol.", eb),
    es("ok3", "Vaya a urgencias si tiene dolor de pecho.", eb),
    other("name", "Name: Pia Fictional", "Name: Rosa Placeholder"),
    other("pt", "Pt: Pia Fictional", "Pt: Rosa Placeholder"),
    other("ptname", "Patient Name Pia Fictional", "Patient Name Rosa Placeholder"),
    other("patients", "Patient's name: Pia Fictional", "Patient's name: Rosa Placeholder"),
    other("resname", "Resident name: Pia Fictional", "Resident name: Rosa Placeholder"),
    other("nombre", "Nombre: Pia Fictional", "Nombre: Rosa Placeholder"),
    other("dear", "Dear Pia Fictional,", "Dear Rosa Placeholder,"),
    other("bare", "Pia Fictional  MRN 000123", "Rosa Placeholder  MRN 000456"),
    other("dates", "Visit date 03/02/2026", "Visit date 12/18/2026"),
    other("dates2", "Date of service: 03/02/2026", "Date of service: 12/18/2026"),
    other("dob", "DOB 01/02/1940", "DOB 05/06/1944"),
    prose("resumeafter", "She will resume losartan after her kidney test on 12/28.", { metformin: m }),
    prose("replaced", "Losartan gave her a cough, so valsartan was chosen for her.", { metformin: m }),
    prose("stopped", "We stopped losartan because her potassium was high.", { metformin: m }),
    prose("allergy", "She has a rash from metformin.", { losartan: l }),
    prose("dose", "Losartan dose is now 25 mg.", { metformin: m }),
    prose("fine", "She did well and went home.", b),
    prose("arb", "Her ARB was stopped for low blood pressure.", {}),
    prose("bpm", "Her blood pressure medicine was stopped.", {}),
    prose("water", "She should not take the water pill at home.", b),
    prose("diab", "Oral hypoglycemics are on hold for a week.", { losartan: l }),
    prose("antihyp", "Antihypertensives held until follow-up.", { metformin: m }),
    prose("home", "Home antihypertensives should wait until she is seen.", { metformin: m }),
    prose("glucophage", "Glucophage caused stomach upset and will not be resumed.", { losartan: l }),
    D(
      "two-lists",
      [
        h("Home medications"),
        ET([["losartan", "50 mg", "1 tablet daily"]]),
        h("Discharge medications"),
        ET([["losartan", "25 mg", "1 tablet daily"]]),
      ],
      {},
    ),
    D(
      "two-lists-dir",
      [
        h("Current medications"),
        ET([["losartan", "50 mg", "1 tablet daily"]]),
        h("Discharge medications"),
        ET([["losartan", "50 mg", "1 tablet twice daily"]]),
      ],
      { losartan: "50 mg|1 tablet twice daily" },
    ),
    D("two-lists-missing", [h("Current medications"), ET(), h("Discharge medications"), ET([EN[1]!])], {
      metformin: m,
    }),
    D(
      "same-level-dir",
      [
        h("Current medications"),
        ET([["losartan", "50 mg", "1 tablet daily"]]),
        h("Your medications"),
        ET([["losartan", "50 mg", "2 tablets daily"]]),
      ],
      {},
    ),
    D(
      "new-and-list-dir",
      [
        h("Start taking"),
        p("losartan 50 mg - 1 tablet daily"),
        h("Medication list"),
        ET([["losartan", "50 mg", "1 tablet twice daily"]]),
      ],
      {},
    ),
    D(
      "change-dir",
      [
        h("Change how you take"),
        p("losartan 50 mg - 2 tablets daily"),
        h("Medication list"),
        ET([["losartan", "50 mg", "1 tablet daily"]]),
      ],
      {},
    ),
    D(
      "salts",
      [
        H,
        p("metoprolol succinate ER 50 mg - 1 tablet daily"),
        h("Stop taking"),
        p("metoprolol tartrate 25 mg - 1 tablet twice daily"),
      ],
      {},
    ),
  ];
};
