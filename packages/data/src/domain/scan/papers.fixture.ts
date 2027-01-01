import type { PaperSaid } from "./paperParts";
import type { ScanLine } from "./scanText";

import { PAGE_DRUGS } from "./pages.fixture";

// Made-up papers from a visit or a hospital stay: no real person, hospital, clinic or prescription. Each is the
// lines a PDF's own text would give, page by page, with the parts and the rows that are right. The rules' tests
// read them; no index exports this, so the app never carries it.

/** A medicine for home, as the paper has it. A value left out isn't on the paper, or isn't scored. */
export type PaperHomeRow = {
  name: string;
  strength?: string;
  directions?: string;
  /** What the paper says to do; left out where it lists the medicine and says nothing of it. */
  said?: PaperSaid;
  /** The dose it had before, where the paper prints one. */
  was?: string;
};

/** A medicine given during the stay. `doses`: every moment the paper prints for it, as local "2026-12-18T21:00". */
export type PaperGivenRow = {
  name: string;
  amount?: string;
  doses: readonly string[];
  /** A first or last it prints can't be placed (no time, no day): the row is for a look. */
  doubt?: true;
};

export type FixturePaper = {
  id: string;
  /** What kind of paper, or `none`: one that isn't about anybody's care. */
  about: "discharge" | "emergency" | "afterVisit" | "orders" | "none";
  language: "en" | "es";
  lines: readonly ScanLine[];
  /** Its parts in order, as "kind: heading", a heading of changes as "medicineChanges/stop: heading". */
  parts: readonly string[];
  /** Medicines only a leaflet or advice names: they stand in no medicine part and make no row. */
  leaflet?: readonly string[];
  home: readonly PaperHomeRow[];
  given: readonly PaperGivenRow[];
  /** The days the stay ran, where the paper prints them. */
  stay?: { from: string; to: string };
};

/** The short list of medicine names these papers are read with. */
export const PAPER_DRUGS: readonly string[] = [
  ...PAGE_DRUGS,
  "Amoxicillin (Amoxil)",
  "Apixaban (Eliquis)",
  "Ceftriaxone (Rocephin)",
  "Cephalexin (Keflex)",
  "Enoxaparin (Lovenox)",
  "Heparin",
  "Ibuprofen (Advil, Motrin)",
  "Insulin lispro (Humalog)",
  "Ketorolac (Toradol)",
  "Morphine",
  "Naproxen (Aleve)",
  "Ondansetron (Zofran)",
  "Pantoprazole (Protonix)",
  "Prednisone",
  "Vancomycin",
];

export type Item =
  | { title: string }
  | { h: string }
  | { p: readonly string[] }
  | { t: readonly (readonly string[])[]; like?: readonly string[] };

export const title = (text: string): Item => ({ title: text });
export const h = (text: string): Item => ({ h: text });
export const p = (...lines: string[]): Item => ({ p: lines });
/** A table: a row an array of cells, a cell's wrapped lines parted by "\n". */
export const t = (...rows: string[][]): Item => ({ t: rows });
/** A table that goes on from the page before: its columns stand where that one's did (`like`: its widest cells). */
export const more = (like: string[], ...rows: string[][]): Item => ({ t: rows, like });

const ROW = 24;
const line = (x: number, y: number, text: string, page: number, height = 18): ScanLine => ({
  text,
  page,
  box: { x, y, width: text.length * (height / 1.8), height },
});

/**
 * A paper's pages as printed: body print 18 high and 10 wide a letter, headings taller, a table's cells under
 * each other, `head` at the top and `foot` at the bottom of every page (with its number).
 */
export function paper(
  pages: readonly (readonly Item[])[],
  head: readonly string[] = [],
  foot = "",
): ScanLine[] {
  return pages.flatMap((items, page) => {
    const lines: ScanLine[] = head.map((text, i) => line(0, i * ROW, text, page));
    let y = head.length * ROW + 12;
    for (const item of items) {
      if ("title" in item) {
        lines.push(line(0, y, item.title, page, 30));
        y += 44;
      } else if ("h" in item) {
        y += 8;
        lines.push(line(0, y, item.h, page, 22));
        y += 32;
      } else if ("p" in item) {
        for (const text of item.p) {
          lines.push(line(0, y, text, page));
          y += ROW;
        }
      } else {
        const cells = item.t.map((row) => row.map((cell) => (cell ? cell.split("\n") : [])));
        const sized = [...cells, ...(item.like ? [item.like.map((cell) => [cell])] : [])];
        const wide = sized[0]!.map((_, column) =>
          Math.max(...sized.flatMap((row) => (row[column] ?? []).map((text) => text.length))),
        );
        const left = wide.map((_, column) => wide.slice(0, column).reduce((sum, w) => sum + w * 10 + 40, 0));
        for (const row of cells) {
          row.forEach((cell, column) =>
            cell.forEach((text, k) => lines.push(line(left[column]!, y + k * ROW, text, page))),
          );
          y += ROW * Math.max(1, ...row.map((cell) => cell.length));
        }
        y += 6;
      }
    }
    if (foot)
      lines.push(line(0, Math.max(y + 40, 1500), `${foot} Page ${page + 1} of ${pages.length}`, page, 14));
    return lines;
  });
}

const DISCHARGE_TABLE: FixturePaper = {
  id: "DischargeTable",
  about: "discharge",
  language: "en",
  lines: paper(
    [
      [
        title("Discharge Instructions"),
        t(
          ["Patient: Ana Sampleton", "DOB: 04/02/1950"],
          ["Admitted: 12/18/2026 3:40 PM", "Discharged: 12/21/2026 11:15 AM"],
          ["Attending: Jordan Placeholder, MD", "Unit: 4 West"],
        ),
        h("Why you were in the hospital"),
        p(
          "You were treated for a kidney infection with antibiotics given by IV.",
          "Your blood pressure ran low, so one of your medicines is on hold.",
        ),
        h("Diagnoses"),
        p("Kidney infection (pyelonephritis)", "Low blood pressure, improved"),
        h("Your medication list"),
        t(
          ["Medicine", "Dose", "How to take it", "Status"],
          ["metoprolol", "25 mg", "1 tablet by mouth twice daily", "NEW"],
          ["lisinopril", "10 mg", "STOP taking until your follow-up visit", "STOPPED"],
        ),
      ],
      [
        more(
          ["metoprolol", "Dose", "STOP taking until your follow-up visit", "STOPPED"],
          ["furosemide", "40 mg\nwas 20 mg", "1 tablet by mouth every morning", "CHANGED"],
          ["atorvastatin", "20 mg", "1 tablet at bedtime", "Continue"],
          ["acetaminophen", "500 mg", "2 tablets every 6 hours if needed for pain", "Continue"],
        ),
        h("Medications given during your stay"),
        t(
          ["Medication", "Dose", "Route", "Frequency", "First given", "Last given"],
          ["ceftriaxone", "1 g", "IV", "every 24 hours", "12/18/2026 9:00 PM", "12/20/2026 9:00 PM"],
          ["ondansetron", "4 mg", "IV", "once", "12/19/2026 6:40 AM", ""],
          ["metoprolol", "25 mg", "by mouth", "every 12 hours", "12/20/2026 8:00 PM", "12/21/2026 8:00 AM"],
          ["heparin", "5,000 units", "under the skin", "every 8 hours", "12/18/2026", "12/20/2026"],
        ),
        h("Follow-up"),
        p(
          "See Dr. J. Okafor on Tuesday, January 5, 2027 at 10:30 AM.",
          "See Cardiology in 1 to 2 weeks. Call (555) 010-0142 to schedule.",
        ),
      ],
      [
        h("Care team"),
        p("Jordan Placeholder, MD - Attending", "Dr. Maya Lindqvist - Cardiology - (555) 010-0142"),
        h("About kidney infections"),
        p(
          "Most kidney infections start in the bladder. Drink plenty of water.",
          "Do not take ibuprofen or naproxen unless your doctor says so.",
          "Pain relievers such as acetaminophen 500 mg may help.",
        ),
        h("Return to the Emergency Department if"),
        p("You have a fever over 101 F, or pain in your side that gets worse."),
      ],
    ],
    ["Cedar Hill Example Hospital", "100 Sample Road, Faketown (555) 010-2000"],
    "Sampleton, Ana MRN EX-100200",
  ),
  parts: [
    "visit: Discharge Instructions",
    "other: Why you were in the hospital",
    "diagnoses: Diagnoses",
    "homeMedicines: Your medication list",
    "given: Medications given during your stay",
    "followUp: Follow-up",
    "careTeam: Care team",
    "other: About kidney infections",
    "other: Return to the Emergency Department if",
  ],
  leaflet: ["Ibuprofen", "Naproxen"],
  home: [
    { name: "Metoprolol", strength: "25 mg", directions: "1 tablet by mouth twice daily", said: "new" },
    { name: "Lisinopril", strength: "10 mg", said: "stop" },
    {
      name: "Furosemide",
      strength: "40 mg",
      directions: "1 tablet by mouth every morning",
      said: "change",
      was: "20 mg",
    },
    { name: "Atorvastatin", strength: "20 mg", directions: "1 tablet at bedtime", said: "continue" },
    {
      name: "Acetaminophen",
      strength: "500 mg",
      directions: "2 tablets every 6 hours if needed for pain",
      said: "continue",
    },
  ],
  given: [
    { name: "Ceftriaxone", amount: "1 g", doses: ["2026-12-18T21:00", "2026-12-20T21:00"] },
    { name: "Ondansetron", amount: "4 mg", doses: ["2026-12-19T06:40"] },
    { name: "Metoprolol", amount: "25 mg", doses: ["2026-12-20T20:00", "2026-12-21T08:00"] },
    { name: "Heparin", amount: "5,000 units", doses: [], doubt: true },
  ],
  stay: { from: "2026-12-18", to: "2026-12-21" },
};

const DISCHARGE_HEADINGS: FixturePaper = {
  id: "DischargeHeadings",
  about: "discharge",
  language: "en",
  lines: paper(
    [
      [
        title("Discharge Summary"),
        p("Patient: Leo Mockford", "Admission date: 11/02/2026", "Discharge date: 11/05/2026"),
        h("START taking these medications"),
        p(
          "apixaban 5 mg tablet",
          "Take 1 tablet by mouth twice daily",
          "cephalexin 500 mg capsule",
          "Take 1 capsule four times daily for 5 days",
        ),
        h("CHANGE how you take these medications"),
        p("metformin 1000 mg tablet", "Take 1 tablet twice daily with meals (was 500 mg twice daily)"),
        h("STOP taking these medications"),
        p("warfarin 5 mg tablet", "aspirin 81 mg tablet"),
        h("CONTINUE taking these medications"),
        p(
          "levothyroxine 50 mcg tablet",
          "Take 1 tablet every morning on an empty stomach",
          "omeprazole 20 mg capsule",
          "Take 1 capsule daily before breakfast",
        ),
      ],
      [
        h("Medications administered"),
        t(
          ["Medication", "Dose", "Route", "Given"],
          ["morphine", "2 mg", "IV", "11/02/2026 14:10"],
          ["morphine", "2 mg", "IV", "11/02/2026 18:25"],
          ["enoxaparin", "40 mg", "subcutaneous", "11/03/2026 09:00"],
          ["enoxaparin", "40 mg", "subcutaneous", "11/04/2026 09:00"],
        ),
        h("Appointments"),
        p("Anticoagulation clinic, Thursday 11/12/2026 at 9:15 AM"),
        h("Blood thinner safety"),
        p(
          "Blood thinners lower the chance of a clot and raise the chance of bleeding.",
          "Do not take ibuprofen or naproxen with a blood thinner unless you are told to.",
        ),
      ],
    ],
    ["Birchfield Sample Medical Center"],
    "Mockford, Leo Encounter EX-5512",
  ),
  parts: [
    "visit: Discharge Summary",
    "medicineChanges/new: START taking these medications",
    "medicineChanges/change: CHANGE how you take these medications",
    "medicineChanges/stop: STOP taking these medications",
    "medicineChanges/continue: CONTINUE taking these medications",
    "given: Medications administered",
    "followUp: Appointments",
    "other: Blood thinner safety",
  ],
  leaflet: ["Ibuprofen", "Naproxen"],
  home: [
    { name: "Apixaban", strength: "5 mg", directions: "Take 1 tablet by mouth twice daily", said: "new" },
    {
      name: "Cephalexin",
      strength: "500 mg",
      directions: "Take 1 capsule four times daily for 5 days",
      said: "new",
    },
    { name: "Metformin", strength: "1000 mg", said: "change", was: "500 mg" },
    { name: "Warfarin", strength: "5 mg", said: "stop" },
    { name: "Aspirin", strength: "81 mg", said: "stop" },
    {
      name: "Levothyroxine",
      strength: "50 mcg",
      directions: "Take 1 tablet every morning on an empty stomach",
      said: "continue",
    },
    {
      name: "Omeprazole",
      strength: "20 mg",
      directions: "Take 1 capsule daily before breakfast",
      said: "continue",
    },
  ],
  given: [
    { name: "Morphine", amount: "2 mg", doses: ["2026-11-02T14:10", "2026-11-02T18:25"] },
    { name: "Enoxaparin", amount: "40 mg", doses: ["2026-11-03T09:00", "2026-11-04T09:00"] },
  ],
  stay: { from: "2026-11-02", to: "2026-11-05" },
};

const EMERGENCY_VISIT: FixturePaper = {
  id: "EmergencyVisit",
  about: "emergency",
  language: "en",
  lines: paper(
    [
      [
        title("Emergency Department Discharge Instructions"),
        t(
          ["Patient: Omar Testwell", "DOB: 09/09/1962"],
          ["Arrived: 10/03/2026 9:47 PM", "Discharged: 10/04/2026 1:12 AM"],
          ["ED physician: Priya Madeup, MD", "Primary care: Lucan Fakely, MD"],
        ),
        h("Why you were seen"),
        p("Face pain and pressure, fever and thick nasal drainage for 12 days."),
        h("Diagnoses"),
        p(
          "Acute bacterial sinusitis (sinus infection)",
          "Ankle swelling, most likely a side effect of amlodipine",
        ),
        h("Medicine changes"),
        p("Amlodipine: lower your dose from 10 mg to 5 mg once daily."),
        h("Medicines given in the Emergency Department"),
        t(
          ["Medicine", "Dose", "Route", "Time given"],
          ["acetaminophen", "1,000 mg", "by mouth", "10/03/2026 10:05 PM"],
          ["ketorolac", "15 mg", "IV", "10/03 10:20 PM"],
          ["ondansetron", "4 mg", "IV", "11:40 PM"],
          ["morphine", "4 mg", "IV", "Not given"],
        ),
      ],
      [
        h("Your medicines after today"),
        t(
          ["Medicine", "Dose", "How to take it", "Status"],
          ["amoxicillin", "875 mg", "1 tablet twice daily for 7 days", "NEW"],
          ["amlodipine", "5 mg\nwas 10 mg", "1 tablet once daily", "CHANGED"],
          ["metformin", "500 mg", "1 tablet twice daily with meals", "Continue"],
          ["hydrochlorothiazide", "25 mg", "Do not take until you see your doctor", "ON HOLD"],
        ),
        h("Follow-up"),
        p("See Dr. Lucan Fakely on Monday, October 12, 2026 at 11:30 AM."),
        h("Return to the Emergency Department if"),
        p("You have swelling or redness around an eye, or a severe headache."),
        h("Education: Sinus infections"),
        p(
          "Most sinus infections are caused by viruses and get better without antibiotics.",
          "Medicines that can cause swelling include steroids such as prednisone 20 mg.",
          "Pain relievers such as ibuprofen 400 mg can raise blood pressure.",
        ),
      ],
    ],
    ["Stonebridge Example Medical Center, Emergency Department"],
    "Testwell, Omar ED-7731-0042",
  ),
  parts: [
    "visit: Emergency Department Discharge Instructions",
    "other: Why you were seen",
    "diagnoses: Diagnoses",
    "medicineChanges: Medicine changes",
    "given: Medicines given in the Emergency Department",
    "homeMedicines: Your medicines after today",
    "followUp: Follow-up",
    "other: Return to the Emergency Department if",
    "other: Education: Sinus infections",
  ],
  leaflet: ["Prednisone", "Ibuprofen"],
  home: [
    { name: "Amoxicillin", strength: "875 mg", directions: "1 tablet twice daily for 7 days", said: "new" },
    { name: "Amlodipine", strength: "5 mg", directions: "1 tablet once daily", said: "change", was: "10 mg" },
    {
      name: "Metformin",
      strength: "500 mg",
      directions: "1 tablet twice daily with meals",
      said: "continue",
    },
    { name: "Hydrochlorothiazide", strength: "25 mg", said: "hold" },
  ],
  given: [
    { name: "Acetaminophen", amount: "1,000 mg", doses: ["2026-10-03T22:05"] },
    { name: "Ketorolac", amount: "15 mg", doses: ["2026-10-03T22:20"] },
    { name: "Ondansetron", amount: "4 mg", doses: [], doubt: true },
  ],
  stay: { from: "2026-10-03", to: "2026-10-04" },
};

const AFTER_VISIT: FixturePaper = {
  id: "AfterVisit",
  about: "afterVisit",
  language: "en",
  lines: paper(
    [
      [
        title("After Visit Summary"),
        t(
          ["Patient: Dee Fictiva", "Visit date: 02/10/2026"],
          ["Provider: Anand Notreal, MD", "Printed: 02/11/2026 8:04 AM"],
        ),
        h("Reason for visit"),
        p("Blood pressure and diabetes check. Home readings have been running high."),
        h("Today's vitals"),
        t(
          ["Measure", "Today", "Last visit"],
          ["Blood pressure", "152/94", "136/84"],
          ["Weight", "181 lb", "179 lb"],
        ),
        h("Allergies"),
        t(["Allergy", "Reaction"], ["Penicillin", "Rash"]),
        h("Your diagnoses today"),
        p("High blood pressure (hypertension), not at goal", "Type 2 diabetes, stable"),
        h("What changed"),
        p("Lisinopril dose went UP from 10 mg to 20 mg once daily.", "No other medicine changes today."),
      ],
      [
        h("Your medication list"),
        t(
          ["Medicine", "Dose", "How to take it", "Status"],
          ["lisinopril", "20 mg\nwas 10 mg", "1 tablet by mouth once daily in the morning", "CHANGED"],
          ["metformin", "500 mg", "1 tablet twice daily with meals", "Continue"],
          ["atorvastatin", "20 mg", "1 tablet at bedtime", "Continue"],
        ),
        h("Follow-up"),
        p(
          "Return to see Dr. Notreal in 4 to 6 weeks to recheck blood pressure.",
          "Call (555) 010-4400 to schedule; no appointment has been made yet.",
        ),
        h("Understanding your blood pressure"),
        p(
          "Blood pressure is the force of blood pushing against the walls of your arteries.",
          "Medicines such as amlodipine 5 mg or losartan 50 mg are sometimes added.",
        ),
      ],
    ],
    ["Larkspur Example Family Medicine", "2200 Madeup Way, Suite 100 (555) 010-4400"],
    "Fictiva, Dee MRN EX-448213 Printed 02/11/2026",
  ),
  parts: [
    "visit: After Visit Summary",
    "other: Reason for visit",
    "other: Today's vitals",
    "allergies: Allergies",
    "diagnoses: Your diagnoses today",
    "medicineChanges: What changed",
    "homeMedicines: Your medication list",
    "followUp: Follow-up",
    "other: Understanding your blood pressure",
  ],
  leaflet: ["Amlodipine", "Losartan", "Penicillin"],
  home: [
    {
      name: "Lisinopril",
      strength: "20 mg",
      directions: "1 tablet by mouth once daily in the morning",
      said: "change",
      was: "10 mg",
    },
    {
      name: "Metformin",
      strength: "500 mg",
      directions: "1 tablet twice daily with meals",
      said: "continue",
    },
    { name: "Atorvastatin", strength: "20 mg", directions: "1 tablet at bedtime", said: "continue" },
  ],
  given: [],
};

const ORDERS: FixturePaper = {
  id: "Orders",
  about: "orders",
  language: "en",
  lines: paper(
    [
      [
        title("Doctor's Orders"),
        p("Patient: Cosima Placeholder", "Order date: 07/08/2026", "Ordering provider: Ada Sampleson, MD"),
        h("New prescriptions"),
        p(
          "sertraline 50 mg tablet - take 1 tablet every morning",
          "gabapentin 300 mg capsule - take 1 capsule at bedtime",
        ),
        h("Stop taking"),
        p("hydrocodone 5 mg tablet"),
        h("Laboratory orders"),
        t(["Test", "Specimen"], ["TSH", "Blood"], ["Lipid panel", "Blood"]),
        p("Fasting required: nothing to eat or drink except water for 10 hours."),
        h("Follow-up"),
        p("Return visit with Dr. Sampleson on Thursday, August 6, 2026 at 8:20 AM."),
      ],
    ],
    ["Juniper Example Internal Medicine"],
  ),
  parts: [
    "visit: Doctor's Orders",
    "medicineChanges/new: New prescriptions",
    "medicineChanges/stop: Stop taking",
    "other: Laboratory orders",
    "followUp: Follow-up",
  ],
  home: [
    { name: "Sertraline", strength: "50 mg", directions: "take 1 tablet every morning", said: "new" },
    { name: "Gabapentin", strength: "300 mg", directions: "take 1 capsule at bedtime", said: "new" },
    { name: "Hydrocodone", strength: "5 mg", said: "stop" },
  ],
  given: [],
};

const ALTA_HOSPITAL: FixturePaper = {
  id: "AltaHospital",
  about: "discharge",
  language: "es",
  lines: paper(
    [
      [
        title("Instrucciones de alta"),
        t(
          ["Paciente: Rosa Inventada", "Fecha de nacimiento: 03/05/1948"],
          ["Ingreso: 14/09/2026 16:20", "Alta: 17/09/2026 10:45"],
        ),
        h("Diagnósticos"),
        p("Neumonía", "Diabetes tipo 2"),
        h("Medicamentos al alta"),
        t(
          ["Medicamento", "Dosis", "Cómo tomarlo", "Estado"],
          ["amoxicilina", "500 mg", "1 cápsula cada 8 horas por 5 días", "NUEVO"],
          ["metformina", "850 mg\nantes 500 mg", "1 tableta dos veces al día", "CAMBIADO"],
          ["losartán", "50 mg", "1 tableta al día", "Continuar"],
          ["furosemida", "40 mg", "No tomar hasta su cita", "SUSPENDIDO"],
        ),
      ],
      [
        h("Medicamentos administrados en el hospital"),
        t(
          ["Medicamento", "Dosis", "Vía", "Frecuencia", "Primera dosis", "Última dosis"],
          ["ceftriaxona", "1 g", "IV", "cada 24 horas", "14/09/2026 18:00", "16/09/2026 18:00"],
          ["omeprazol", "40 mg", "oral", "una vez", "15/09/2026 07:30", ""],
        ),
        h("Citas de seguimiento"),
        p("Dra. Elena Ficticia, martes 22 de septiembre de 2026 a las 9:00"),
        h("Cuándo llamar al médico"),
        p("Si tiene fiebre de más de 38 grados o le falta el aire."),
      ],
    ],
    ["Hospital Ejemplo del Valle"],
    "Inventada, Rosa Expediente EX-9001",
  ),
  parts: [
    "visit: Instrucciones de alta",
    "diagnoses: Diagnósticos",
    "homeMedicines: Medicamentos al alta",
    "given: Medicamentos administrados en el hospital",
    "followUp: Citas de seguimiento",
    "other: Cuándo llamar al médico",
  ],
  home: [
    { name: "Amoxicillin", strength: "500 mg", directions: "1 cápsula cada 8 horas por 5 días", said: "new" },
    {
      name: "Metformin",
      strength: "850 mg",
      directions: "1 tableta dos veces al día",
      said: "change",
      was: "500 mg",
    },
    { name: "Losartan", strength: "50 mg", directions: "1 tableta al día", said: "continue" },
    { name: "Furosemide", strength: "40 mg", said: "hold" },
  ],
  given: [
    { name: "Ceftriaxone", amount: "1 g", doses: ["2026-09-14T18:00", "2026-09-16T18:00"] },
    { name: "Omeprazole", amount: "40 mg", doses: ["2026-09-15T07:30"] },
  ],
  stay: { from: "2026-09-14", to: "2026-09-17" },
};

const RESUMEN_VISITA: FixturePaper = {
  id: "ResumenVisita",
  about: "afterVisit",
  language: "es",
  lines: paper(
    [
      [
        title("Resumen de la visita"),
        p("Paciente: Luis Ejemplo", "Fecha de la visita: 03/11/2026"),
        h("Empiece a tomar"),
        p("atorvastatina 20 mg tableta", "Tome 1 tableta al acostarse"),
        h("Deje de tomar"),
        p("aspirina 81 mg tableta"),
        h("Continúe tomando"),
        p("levotiroxina 50 mcg tableta", "Tome 1 tableta cada mañana"),
        h("Seguimiento"),
        p("Regrese en 3 meses para revisar el colesterol."),
        h("Sobre el colesterol"),
        p("Algunas personas toman medicamentos como la warfarina 5 mg; pregunte antes de combinar."),
      ],
    ],
    ["Clínica Ejemplo San Fingido"],
  ),
  parts: [
    "visit: Resumen de la visita",
    "medicineChanges/new: Empiece a tomar",
    "medicineChanges/stop: Deje de tomar",
    "medicineChanges/continue: Continúe tomando",
    "followUp: Seguimiento",
    "other: Sobre el colesterol",
  ],
  leaflet: ["Warfarin"],
  home: [
    { name: "Atorvastatin", strength: "20 mg", directions: "Tome 1 tableta al acostarse", said: "new" },
    { name: "Aspirin", strength: "81 mg", said: "stop" },
    { name: "Levothyroxine", strength: "50 mcg", directions: "Tome 1 tableta cada mañana", said: "continue" },
  ],
  given: [],
};

const DISCHARGE_GRID: FixturePaper = {
  id: "DischargeGrid",
  about: "discharge",
  language: "en",
  lines: paper(
    [
      [
        title("Hospital Discharge Summary"),
        t(["Patient: Wes Notaperson", "Room: 512"], ["Admitted: 12/30/2026", "Discharged: 01/02/2027"]),
        h("Medication administration record"),
        t(
          ["Medication", "Dose", "12/30", "12/31", "01/01"],
          ["vancomycin", "1 g IV", "2100", "0900, 2100", "0900"],
          ["pantoprazole", "40 mg by mouth", "", "0800", "0800"],
          ["insulin lispro", "4 units", "Held", "Refused", "Not given"],
          ["prednisone", "40 mg by mouth", "1800", "Held", "0800"],
        ),
        p("Next dose due: prednisone 01/02/2027 0800"),
        h("Discharge medications"),
        p(
          "prednisone 20 mg tablet - take 1 tablet daily for 5 days",
          "pantoprazole 40 mg tablet - take 1 tablet every morning",
        ),
        h("Follow-up appointments"),
        p("Dr. Nia Madeupson, 01/09/2027 at 2:00 PM"),
      ],
    ],
    ["Thornwood Example General Hospital"],
  ),
  parts: [
    "visit: Hospital Discharge Summary",
    "given: Medication administration record",
    "homeMedicines: Discharge medications",
    "followUp: Follow-up appointments",
  ],
  home: [
    { name: "Prednisone", strength: "20 mg", directions: "take 1 tablet daily for 5 days" },
    { name: "Pantoprazole", strength: "40 mg", directions: "take 1 tablet every morning" },
  ],
  given: [
    {
      name: "Vancomycin",
      amount: "1 g",
      doses: ["2026-12-30T21:00", "2026-12-31T09:00", "2026-12-31T21:00", "2027-01-01T09:00"],
    },
    { name: "Pantoprazole", amount: "40 mg", doses: ["2026-12-31T08:00", "2027-01-01T08:00"] },
    { name: "Prednisone", amount: "40 mg", doses: ["2026-12-30T18:00", "2027-01-01T08:00"] },
  ],
  stay: { from: "2026-12-30", to: "2027-01-02" },
};

/** As pasted or read with no places: only a known heading parts it. */
const TYPED_DISCHARGE: FixturePaper = {
  id: "TypedDischarge",
  about: "discharge",
  language: "en",
  lines: [
    "Discharge Instructions",
    "Admitted: 05/01/2026",
    "Discharged: 05/03/2026",
    "Medications",
    "Lisinopril 10 mg tablet",
    "Take 1 tablet daily",
    "Stop taking",
    "Warfarin 5 mg tablet",
    "Follow-up",
    "Dr. Sample in 1 week",
  ].map((text) => ({ text })),
  parts: [
    "visit: Discharge Instructions",
    "homeMedicines: Medications",
    "medicineChanges/stop: Stop taking",
    "followUp: Follow-up",
  ],
  home: [
    { name: "Lisinopril", strength: "10 mg", directions: "Take 1 tablet daily" },
    { name: "Warfarin", strength: "5 mg", said: "stop" },
  ],
  given: [],
  stay: { from: "2026-05-01", to: "2026-05-03" },
};

const VISITOR_GUIDE: FixturePaper = {
  id: "VisitorGuide",
  about: "none",
  language: "en",
  lines: paper(
    [
      [
        title("Visitor and Parking Guide"),
        p("Effective July 1, 2026. This guide applies to all visitors and volunteers."),
        h("Visiting hours"),
        t(
          ["Area", "Hours"],
          ["Medical units", "9:00 AM to 8:30 PM"],
          ["Intensive care", "11:00 AM to 7:00 PM"],
        ),
        h("Medicines brought from home"),
        p(
          "Do not leave medicines such as warfarin or albuterol inhalers at the bedside.",
          "Give them to the nurse, who will record them.",
        ),
        h("Parking"),
        p("Garage A is free for the first 30 minutes."),
      ],
    ],
    ["Thornwood Example General Hospital"],
    "Guest Services GS-12",
  ),
  parts: [
    "other: Visitor and Parking Guide",
    "other: Visiting hours",
    "other: Medicines brought from home",
    "other: Parking",
  ],
  leaflet: ["Warfarin", "Albuterol"],
  home: [],
  given: [],
};

export const PAPERS: readonly FixturePaper[] = [
  DISCHARGE_TABLE,
  DISCHARGE_HEADINGS,
  EMERGENCY_VISIT,
  AFTER_VISIT,
  ORDERS,
  ALTA_HOSPITAL,
  RESUMEN_VISITA,
  DISCHARGE_GRID,
  TYPED_DISCHARGE,
  VISITOR_GUIDE,
];
