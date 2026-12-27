import type { Item, SweepPaper, SweepRight as Exp } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// The sheets the fourth reader's papers are made from.

export const base = () => {
  const who = [
    [
      "Patient: Orla Fictional",
      "DOB: 03/02/1948    MRN: 0099112",
      "Admission Date: 12/14/2026",
      "Discharge Date: 12/19/2026",
    ],
    [
      "Name: Tomas Madeup",
      "Date of birth: 7/9/1939",
      "Admitted: 12/14/2026   Discharged: 12/19/2026",
      "Attending: Priya Invented, MD",
    ],
    [
      "Patient Name: Greta Notreal",
      "Age: 81   Sex: F",
      "Date of Admission: 12/14/2026",
      "Date of Discharge: 12/19/2026",
    ],
  ];
  const visit = [
    ["Patient: Orla Fictional", "DOB: 03/02/1948", "Visit date: 12/18/2026", "Provider: Sam Pretend, NP"],
    ["Name: Tomas Madeup   MRN: 551-20", "Date of visit: 12/18/2026", "Seen by: Priya Invented, MD"],
  ];
  const es = [
    [
      "Paciente: Rosa Inventada",
      "Fecha de nacimiento: 02/03/1950",
      "Fecha de ingreso: 12/14/2026",
      "Fecha de alta: 12/19/2026",
    ],
    [
      "Nombre: Luis Ficticio",
      "Fecha de ingreso: 12/14/2026",
      "Fecha de alta: 12/19/2026",
      "Medico: Dra. Marta Supuesta",
    ],
  ];
  const dx = [
    [
      h("Why you were in the hospital"),
      p(
        "You were treated for pneumonia, an infection in your lungs.",
        "You were given oxygen and antibiotics through a vein.",
      ),
    ],
    [h("Diagnosis"), p("Congestive heart failure", "High blood pressure", "Type 2 diabetes")],
    [
      h("Reason for Admission"),
      p("Fall at home with left hip fracture"),
      h("Procedures"),
      p("Left hip repair on 12/15/2026"),
    ],
    [
      h("Principal Problem"),
      p("Urinary tract infection"),
      h("Allergies"),
      p("Penicillin (rash)", "Sulfa drugs"),
    ],
    [
      h("Primary diagnosis"),
      p("COPD exacerbation"),
      h("Other conditions"),
      p("Atrial fibrillation", "Chronic kidney disease, stage 3"),
    ],
  ];
  const after = [
    [
      h("Activity"),
      p("Rest for the next few days. Walk a little each day.", "Do not lift more than 10 pounds."),
      h("Follow-up"),
      p("Dr. Ann Invented, Primary Care, 12/28/2026 at 10:30 AM", "Phone: 555-0142"),
    ],
    [
      h("Diet"),
      p("Low salt diet, less than 2,000 mg of sodium a day.", "Weigh yourself every morning."),
      h("When to call your doctor"),
      p("Fever over 101 F", "Trouble breathing", "Weight gain of more than 3 pounds in a day"),
    ],
    [
      h("Follow-up appointments"),
      t(
        ["Date", "Time", "With", "Where"],
        ["12/29/2026", "9:00 AM", "Dr. Pretend", "Cardiology Clinic"],
        ["01/05/2027", "1:15 PM", "Lab", "Main Building"],
      ),
      h("Call 911 if"),
      p("You have chest pain or cannot breathe."),
    ],
    [
      h("Wound care"),
      p("Keep the bandage clean and dry for 48 hours.", "You may shower. Do not soak in a tub."),
      h("Questions?"),
      p("Call the unit at 555-0199 any time."),
    ],
    [
      h("Home care"),
      p("Harbor Home Health will call you within 48 hours."),
      h("Pending results"),
      p("Blood culture, final result pending"),
    ],
  ];
  const cuida = [
    [
      h("Actividad"),
      p("Descanse los proximos dias. Camine un poco cada dia."),
      h("Citas de seguimiento"),
      p("Dra. Marta Supuesta, 12/28/2026 a las 10:30 AM"),
    ],
    [
      h("Dieta"),
      p("Dieta baja en sal."),
      h("Cuando llamar al medico"),
      p("Fiebre de mas de 101 F", "Falta de aire"),
    ],
  ];
  let i = 0;
  const D = (name: string, ttl: string, meds: Item[], exp: Exp, foot = "Page"): SweepPaper => {
    i++;
    return [
      name,
      [[title(ttl), p(...who[i % 3]!), ...dx[i % 5]!, ...meds, ...after[(i * 3) % 5]!]],
      [],
      foot,
      exp,
    ];
  };
  const D2 = (
    name: string,
    ttl: string,
    m1: Item[],
    m2: Item[],
    exp: Exp,
    head: string[] = ["Fictional General Hospital"],
  ): SweepPaper => {
    i++;
    return [
      name,
      [
        [title(ttl), p(...who[i % 3]!), ...dx[i % 5]!, ...m1],
        [...m2, ...after[(i * 3) % 5]!],
      ],
      head,
      "Page",
      exp,
    ];
  };
  const V = (name: string, ttl: string, meds: Item[], exp: Exp): SweepPaper => {
    i++;
    return [name, [[title(ttl), p(...visit[i % 2]!), ...meds, ...after[(i * 3) % 5]!]], [], "", exp];
  };
  const E = (name: string, ttl: string, meds: Item[], exp: Exp): SweepPaper => {
    i++;
    return [
      name,
      [[title(ttl), p(...es[i % 2]!), h("Diagnostico"), p("Neumonia"), ...meds, ...cuida[i % 2]!]],
      [],
      "",
      exp,
    ];
  };
  const none: Exp = { h: {}, g: {} };
  return { who, visit, es, dx, after, cuida, D, D2, V, E, none };
};

type Rest = { rest?: Item[]; before?: Item[]; head?: string };
/** The sheet as lines; `inside`: lines after the medicines, in their part; `rest`: what stands after it. */
type Lines = Rest & {
  meds?: string[];
  inside?: string[];
  foot?: string;
  repeat?: string[];
  pages?: Item[][];
};
/** … or as a table; `cols`: more columns, each with its cells by medicine and what the others say. */
type Table = Rest & {
  meds?: string[];
  cols?: [head: string, cells: Record<string, string>, others?: string][];
  heads?: string[];
  under?: string[];
};

/** One plain sheet: every paper made of it is this one with one thing added or turned. */
export const bb = () => {
  const top = [
    title("Discharge Instructions"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
    h("Diagnosis"),
    p("High blood pressure"),
  ];
  const end = [h("Follow-up"), p("Dr. Ann Invented, 12/28/2026 at 10:30 AM")];
  const ok: Record<string, string | string[]> = {
    Losartan: ["50 mg|1 tablet daily", "50 mg|Take 1 tablet daily"],
    Metformin: ["500 mg|1 tablet twice daily", "500 mg|Take 1 tablet twice daily"],
    Atorvastatin: ["40 mg|1 tablet at bedtime", "40 mg|Take 1 tablet at bedtime"],
    Senna: "8.6 mg|2 tablets at bedtime",
    Omeprazole: "20 mg|1 capsule every morning",
    Lisinopril: "10 mg|1 tablet daily",
    Hydrochlorothiazide: "25 mg|1 tablet daily",
    Aspirin: "81 mg|1 tablet daily",
    "Potassium chloride": "20 mEq|1 tablet daily",
    Prednisone: "20 mg|1 tablet daily",
    "Metoprolol tartrate": "25 mg|1 tablet twice daily",
    Gabapentin: "300 mg|1 capsule three times a day",
    Melatonin: "3 mg|1 tablet at bedtime",
    Acetaminophen: "500 mg|2 tablets every 8 hours",
    Warfarin: "5 mg|1 tablet every evening",
    Albuterol: "90 mcg|2 puffs every 4 hours",
    Tramadol: "50 mg|1 tablet every 6 hours",
  };
  const said = (n: string) => [ok[n]!].flat()[0]!.split("|") as [string, string];
  const pick = (...ns: string[]): Exp => ({ h: Object.fromEntries(ns.map((n) => [n, ok[n]!])), g: {} });
  const line = (n: string) => `${n} ${said(n)[0]}, ${said(n)[1]}`;
  const row = (n: string, ...rest: string[]) => [n, ...said(n), ...rest];
  const M: [string, string, string] = ["Losartan", "Metformin", "Atorvastatin"];
  const L = (
    name: string,
    may: string[],
    {
      meds = M,
      inside = [],
      rest = [],
      before = [],
      head = "Your medications",
      foot = "",
      repeat = [],
      pages,
    }: Lines = {},
  ): SweepPaper => [
    name,
    pages ?? [
      [...top, ...before, h(head), p(...meds.map((m) => (ok[m] ? line(m) : m)), ...inside), ...rest, ...end],
    ],
    repeat,
    foot,
    pick(...may),
  ];
  const T = (
    name: string,
    may: string[],
    {
      meds = M,
      cols = [],
      heads = ["Medicine", "Dose", "How to take"],
      under = [],
      rest = [],
      before = [],
      head = "Your medications",
    }: Table = {},
  ): SweepPaper => {
    const rows = meds.map((m) => row(m, ...cols.map(([, cells, others = ""]) => cells[m] ?? others)));
    const table = t([...heads, ...cols.map(([one]) => one)], ...rows);
    const after = under.length ? [p(...under)] : [];
    return [name, [[...top, ...before, h(head), table, ...after, ...rest, ...end]], [], "", pick(...may)];
  };
  return { top, end, ok, pick, line, row, M, L, T };
};
