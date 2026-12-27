import type { Item, SweepPaper, SweepRight } from "./sweep";

import { h, more, p, t, title } from "../papers.fixture";

// Whole papers of many kinds, as places print them
export const papers = (): SweepPaper[] => {
  const out: SweepPaper[] = [];
  const add = (name: string, pages: Item[][], exp: SweepRight, head: string[] = [], foot = "") =>
    out.push([name, pages, head, foot, exp]);
  add(
    "Epic AVS: changes blocks with subheads",
    [
      [
        title("After Visit Summary"),
        p("Lena Fictional  DOB: 2/3/1948", "Admitted: 12/14/2026   Discharged: 12/19/2026"),
        h("Your medication list"),
        p("START taking these medications"),
        p("apixaban 5 mg tablet", "Commonly known as: ELIQUIS", "Take 1 tablet by mouth 2 times a day."),
        p("CHANGE how you take these medications"),
        p(
          "furosemide 40 mg tablet",
          "Commonly known as: LASIX",
          "Take 1 tablet by mouth daily.",
          "What changed: how much to take",
        ),
        p("CONTINUE taking these medications"),
        p("atorvastatin 40 mg tablet", "Commonly known as: LIPITOR", "Take 1 tablet by mouth nightly."),
        p("STOP taking these medications"),
        p("aspirin 81 mg chewable tablet", "naproxen 500 mg tablet"),
      ],
    ],
    { h: { apixaban: "5 mg", furosemide: "40 mg", atorvastatin: "40 mg" } },
  );
  add(
    "Epic AVS: ask your doctor about",
    [
      [
        title("After Visit Summary"),
        p("Admitted: 12/14/2026", "Discharged: 12/19/2026"),
        h("Your medication list"),
        h("CONTINUE taking these medications"),
        p("atorvastatin 40 mg tablet", "Take 1 tablet by mouth nightly."),
        h("ASK your doctor about these medications"),
        p(
          "losartan 50 mg tablet",
          "Take 1 tablet by mouth daily.",
          "Ask about: Should I take this medication?",
        ),
      ],
    ],
    { h: { atorvastatin: "40 mg" } },
  );
  add(
    "Epic AVS: ask, in body print",
    [
      [
        title("After Visit Summary"),
        p("Admitted: 12/14/2026", "Discharged: 12/19/2026"),
        h("Your medication list"),
        p(
          "CONTINUE taking these medications",
          "atorvastatin 40 mg tablet",
          "Take 1 tablet by mouth nightly.",
          "ASK your doctor about these medications",
          "losartan 50 mg tablet",
          "Take 1 tablet by mouth daily.",
        ),
      ],
    ],
    { h: { atorvastatin: "40 mg" } },
  );
  add(
    "Epic AVS: medicines given this visit then list",
    [
      [
        title("After Visit Summary"),
        p("Date of visit: 11/03/2026"),
        h("Medications given this visit"),
        p("cyanocobalamin 1,000 mcg IM at 10:15 AM"),
        h("Your current medications"),
        p("losartan 50 mg tablet Take 1 tablet daily"),
        h("Medication list as of last visit"),
        p("lisinopril 10 mg tablet Take 1 tablet daily"),
      ],
    ],
    { h: { losartan: "50 mg" }, g: { cyanocobalamin: "1,000 mcg|2026-11-03T10:15" } },
  );
  add(
    "Cerner: continue home medications table w/ next dose",
    [
      [
        title("Patient Discharge Instructions"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications to continue"),
        t(
          ["Medication", "Instructions", "Last dose given", "Next dose due"],
          ["losartan 50 mg oral tablet", "1 tab(s), Oral, Daily", "12/19/2026 9:00 AM", "12/20/2026 9:00 AM"],
          [
            "metoprolol tartrate 25 mg oral tablet",
            "1 tab(s), Oral, BID",
            "12/19/2026 9:00 AM",
            "12/19/2026 9:00 PM",
          ],
        ),
      ],
    ],
    { h: { losartan: "50 mg", metoprolol: "25 mg" } },
  );
  add(
    "Cerner MAR with scheduled/admin",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Medication", "Dose", "Scheduled", "Administered", "Result"],
          ["cefepime", "2 g", "12/18/2026 2100", "12/18/2026 2112", "Given"],
          ["heparin", "5,000 units", "12/18/2026 2100", "12/18/2026 2114", "Not Given"],
          ["famotidine", "20 mg", "12/18/2026 2100", "12/18/2026 2115", "Not Done: patient sleeping"],
        ),
      ],
    ],
    { g: { cefepime: "2 g|2026-12-18T21:12" } },
  );
  add(
    "MAR scheduled only",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Medication", "Dose", "Time", "Initials"],
          ["cefepime", "2 g", "12/18/2026 2100", "KT"],
          ["heparin", "5,000 units", "12/18/2026 2100", "R"],
          ["famotidine", "20 mg", "12/18/2026 2100", ""],
        ),
        p("R = refused. Blank = not given."),
      ],
    ],
    { g: { cefepime: "2 g|2026-12-18T21:00" } },
  );
  add(
    "MAR initials circled",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record"),
        t(
          ["Medication", "Dose", "Given", "Nurse"],
          ["cefepime", "2 g", "12/18/2026 2100", "KT"],
          ["heparin", "5,000 units", "12/18/2026 2100", "(KT)"],
        ),
        p("Circled initials: dose not given"),
      ],
    ],
    { g: { cefepime: "2 g|2026-12-18T21:00" } },
  );
  add(
    "Meditech MAR week grid",
    [
      [
        title("Transfer Summary"),
        p("Admission Date: 12/14/2026", "Transfer Date: 12/19/2026"),
        h("Medications administered"),
        t(
          ["Medication", "12/16/26", "12/17/26", "12/18/26"],
          ["cefepime 2 g IV", "0912 KT", "0905 KT", "0900 NG"],
          ["heparin 5,000 units SC", "0614", "0559", "-0600-"],
          ["famotidine 20 mg PO", "0912", "HELD 0900", "0903"],
        ),
        p("NG = not given"),
      ],
    ],
    {
      g: {
        heparin: "5,000 units|2026-12-16T06:14 2026-12-17T05:59",
        famotidine: "20 mg|2026-12-16T09:12 2026-12-18T09:03",
      },
    },
  );
  add(
    "Nursing home month MAR",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/01/2026", "Discharge Date: 12/19/2026"),
        h("Medication Administration Record December 2026"),
        t(
          ["Medication", "Time", "1", "2", "3", "4"],
          ["losartan 50 mg daily", "0900", "KT", "KT", "R", "KT"],
          ["furosemide 40 mg daily", "0900", "KT", "H", "KT", "KT"],
        ),
      ],
    ],
    {},
  );
  add(
    "Dialysis run sheet",
    [
      [
        title("Dialysis Visit Summary"),
        p("Visit Date: 11/12/2026", "Next treatment: 11/14/2026"),
        h("Medications given during treatment"),
        t(
          ["Medication", "Dose", "Route", "Time"],
          ["heparin", "3,000 units", "IV", "7:05 AM"],
          ["epoetin alfa", "6,000 units", "IV", "10:20 AM"],
        ),
        h("Due next treatment"),
        p("iron sucrose 100 mg IV 11/14/2026 7:00 AM"),
      ],
    ],
    { g: { heparin: "3,000 units|2026-11-12T07:05", epoetin: "6,000 units|2026-11-12T10:20", "?": "" } },
  );
  add(
    "Dialysis: hold BP meds before",
    [
      [
        title("Dialysis Visit Summary"),
        p("Visit Date: 11/12/2026"),
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["losartan", "50 mg", "1 tablet daily"],
          ["amlodipine", "5 mg", "1 tablet at bedtime"],
        ),
        h("Before your next treatment"),
        p("Leave out your blood pressure pills on dialysis mornings."),
      ],
    ],
    {},
  );
  add(
    "Oncology: cycle plan",
    [
      [
        title("Infusion Center Visit Summary"),
        p("Visit Date: 11/12/2026"),
        h("Today’s treatment"),
        t(
          ["Drug", "Dose", "Start", "Stop"],
          ["dexamethasone", "12 mg", "9:05 AM", "9:20 AM"],
          ["ondansetron", "16 mg", "9:20 AM", "9:35 AM"],
        ),
        h("Cycle 2 plan"),
        t(["Drug", "Dose", "Date"], ["dexamethasone", "12 mg", "12/03/2026 9:00 AM"]),
        h("Take at home"),
        p("ondansetron 8 mg 1 tablet every 8 hours as needed for nausea"),
      ],
    ],
    { h: { ondansetron: "8 mg" } },
  );
  add(
    "Oncology: premeds given/held",
    [
      [
        title("Infusion Center Visit Summary"),
        p("Visit Date: 11/12/2026"),
        h("Medications given today"),
        t(
          ["Drug", "Dose", "Given at", "Comment"],
          ["dexamethasone", "12 mg", "9:05 AM", "reduced from 20 mg"],
          ["diphenhydramine", "25 mg", "9:10 AM", "patient declined"],
          ["famotidine", "20 mg", "9:12 AM", ""],
        ),
      ],
    ],
    { g: { dexamethasone: "12 mg|2026-11-12T09:05", famotidine: "20 mg|2026-11-12T09:12" } },
  );
  add(
    "Pediatric ED weight dosing",
    [
      [
        title("Emergency Department After Visit Summary"),
        p("Milo Fictional  Weight 14.2 kg", "Visit Date: 10/03/2026"),
        h("Medications given"),
        p(
          "ibuprofen 140 mg (7 mL of 100 mg/5 mL) by mouth at 8:14 PM",
          "acetaminophen 160 mg/5 mL 6.5 mL by mouth at 9:40 PM",
        ),
        h("Medications to give at home"),
        p(
          "acetaminophen 160 mg/5 mL: 6.5 mL every 6 hours as needed",
          "ibuprofen 100 mg/5 mL: 7 mL every 6 hours as needed",
        ),
      ],
    ],
    {
      g: {
        ibuprofen: ["140 mg|2026-10-03T20:14", "7 mL|2026-10-03T20:14"],
        acetaminophen: ["6.5 mL|2026-10-03T21:40"],
      },
      h: { acetaminophen: ["160 mg/5 mL"], ibuprofen: "100 mg/5 mL" },
    },
  );
  add(
    "Newborn and mother",
    [
      [
        title("Mother and Baby Discharge Instructions"),
        p(
          "Mother: Ana Fictional  Baby: Leo Fictional",
          "Admission Date: 12/14/2026",
          "Discharge Date: 12/16/2026",
        ),
        h("Medications for mom"),
        p("ibuprofen 600 mg 1 tablet every 6 hours as needed"),
        h("Medications for baby"),
        p("vitamin D 400 units 1 drop daily"),
        h("Medications given to baby"),
        p("vitamin K 1 mg IM 12/14/2026 4:10 PM"),
      ],
    ],
    {},
  );
  add(
    "Ambulance run",
    [
      [
        title("Ambulance Patient Care Report Summary"),
        p("Date of service: 10/03/2026"),
        h("Treatment en route"),
        t(
          ["Time", "Treatment", "Dose", "Route"],
          ["2131", "aspirin", "324 mg", "PO"],
          ["2135", "nitroglycerin", "0.4 mg", "SL"],
          ["2150", "nitroglycerin", "0.4 mg", "SL"],
        ),
        h("Patient's home medications"),
        p("losartan 50 mg, atorvastatin 40 mg"),
      ],
    ],
    { g: { aspirin: "324 mg|2026-10-03T21:31", nitroglycerin: "0.4 mg|2026-10-03T21:35 2026-10-03T21:50" } },
  );
  add(
    "Ambulance, given by bystander",
    [
      [
        title("Ambulance Visit Summary"),
        p("Date of service: 10/03/2026"),
        h("Medications administered"),
        t(
          ["Time", "Medication", "Dose", "Given by"],
          ["2110", "aspirin", "324 mg", "Self, prior to arrival"],
          ["2135", "nitroglycerin", "0.4 mg", "Medic 4"],
        ),
      ],
    ],
    { g: { aspirin: "324 mg|2026-10-03T21:10", nitroglycerin: "0.4 mg|2026-10-03T21:35" } },
  );
  add(
    "Surgery center: anaesthesia",
    [
      [
        title("Surgery Center Discharge Instructions"),
        p("Procedure Date: 11/20/2026"),
        h("Medications given during your procedure"),
        t(
          ["Medication", "Total dose", "Last given"],
          ["fentanyl", "100 mcg", "11/20/2026 8:42 AM"],
          ["midazolam", "2 mg", "11/20/2026 8:20 AM"],
          ["ketorolac", "30 mg", "11/20/2026 9:10 AM"],
        ),
        h("Pain medicine at home"),
        p(
          "Next ibuprofen may be taken at 3:10 PM",
          "acetaminophen 500 mg 2 tablets every 6 hours for 3 days",
        ),
      ],
    ],
    {
      g: {
        fentanyl: "100 mcg|2026-11-20T08:42",
        midazolam: "2 mg|2026-11-20T08:20",
        ketorolac: "30 mg|2026-11-20T09:10",
      },
      h: { acetaminophen: "500 mg" },
    },
  );
  add(
    "Pre-op instructions",
    [
      [
        title("Surgery Instructions"),
        p("Surgery date: 01/08/2027"),
        h("Your medications"),
        t(
          ["Medicine", "Dose", "Morning of surgery"],
          ["metoprolol tartrate", "25 mg", "Take"],
          ["losartan", "50 mg", "Skip"],
          ["metformin", "500 mg", "Do not take"],
        ),
      ],
    ],
    { h: { metoprolol: "25 mg" } },
  );
  add(
    "Pre-op: hold days",
    [
      [
        title("Surgery Instructions"),
        p("Surgery date: 01/08/2027"),
        h("Your medications"),
        t(
          ["Medicine", "Dose", "Last day to take"],
          ["apixaban", "5 mg", "01/05/2027"],
          ["losartan", "50 mg", "01/06/2027"],
        ),
      ],
    ],
    {},
  );
  add(
    "Urgent care: written rx not filled",
    [
      [
        title("Urgent Care Visit Summary"),
        p("Visit Date: 10/03/2026"),
        h("Prescriptions"),
        p("azithromycin 250 mg 2 tablets today then 1 tablet daily for 4 days"),
        h("Given in clinic"),
        p("ceftriaxone 1 g IM 2:15 PM", "albuterol 2.5 mg nebulized 2:20 PM, 2:45 PM"),
      ],
    ],
    {
      h: { azithromycin: "250 mg" },
      g: { ceftriaxone: "1 g|2026-10-03T14:15", albuterol: "2.5 mg|2026-10-03T14:20 2026-10-03T14:45" },
    },
  );
  add(
    "Urgent care fill only if",
    [
      [
        title("Urgent Care Visit Summary"),
        p("Visit Date: 10/03/2026"),
        h("Prescriptions"),
        p("azithromycin 250 mg 1 tablet daily"),
        h("Plan"),
        p("This is a wait-and-see prescription. Fill it only if the fever is still there on Friday."),
      ],
    ],
    {},
  );
  add(
    "Rehab transfer: hospital orders + home",
    [
      [
        title("Transfer Orders"),
        p("Admission Date: 12/14/2026", "Transfer Date: 12/19/2026"),
        h("Active medications"),
        t(
          ["Medication", "Dose", "Frequency", "Start", "Stop"],
          ["cefepime", "2 g IV", "every 8 hours", "12/14/2026", "12/21/2026"],
          ["losartan", "50 mg", "daily", "12/14/2026", ""],
        ),
      ],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "Two patients' papers in one",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Ana Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medications"),
        p("losartan 50 mg 1 tablet daily"),
      ],
      [
        title("Discharge Instructions"),
        p("Patient: Zuri Madeup", "Admission Date: 11/02/2026", "Discharge Date: 11/05/2026"),
        h("Your medications"),
        p("warfarin 5 mg 1 tablet daily"),
      ],
    ],
    {},
  );
  add(
    "Two visits in one: later changes dose",
    [
      [
        title("Discharge Instructions"),
        p("Admission Date: 06/14/2026", "Discharge Date: 06/19/2026"),
        h("Your medications"),
        p("losartan 50 mg 1 tablet daily", "amlodipine 5 mg 1 tablet daily"),
      ],
      [
        title("Discharge Instructions"),
        p("Admission Date: 11/02/2026", "Discharge Date: 11/05/2026"),
        h("Your medications"),
        p("losartan 100 mg 1 tablet daily"),
      ],
    ],
    { h: { losartan: "100 mg" } },
  );
  add(
    "Two visits given, no years",
    [
      [
        title("Discharge Instructions"),
        p("Admission Date: 12/28/2025", "Discharge Date: 01/03/2026"),
        h("Medications given"),
        p("cefepime 2 g IV 12/29 9:00 PM, 01/02 9:00 PM"),
      ],
      [
        title("Discharge Instructions"),
        p("Admission Date: 12/28/2026", "Discharge Date: 01/03/2027"),
        h("Medications administered"),
        p("vancomycin 1 g IV 12/30 9:00 PM"),
      ],
    ],
    { g: { cefepime: "2 g|2025-12-29T21:00 2026-01-02T21:00", vancomycin: "1 g|2026-12-30T21:00" } },
  );
  add(
    "Page break mid table, no header",
    [
      [
        title("Discharge Instructions"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Stop taking"),
        t(["Medicine", "Dose", "How to take"], ["lisinopril", "10 mg", "1 tablet daily"]),
      ],
      [
        more(
          ["hydrochlorothiazide", "Dose", "1 tablet every morning"],
          ["naproxen", "500 mg", "1 tablet twice daily"],
        ),
        h("Your medications"),
        p("losartan 50 mg 1 tablet daily"),
      ],
    ],
    { h: { losartan: "50 mg" } },
    ["Pia Fictional MRN 0000"],
    "General Hospital",
  );
  add(
    "Page break: heading of stop at foot of page",
    [
      [
        title("Discharge Instructions"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medications"),
        p("losartan 50 mg 1 tablet daily"),
        h("Medicines we stopped"),
      ],
      [p("lisinopril 10 mg 1 tablet daily", "naproxen 500 mg 1 tablet twice daily")],
    ],
    { h: { losartan: "50 mg" } },
    ["Pia Fictional MRN 0000"],
    "General Hospital",
  );
  add(
    "Repeated heading at tops: Stop pages",
    [
      [
        h("Stop taking these medicines"),
        p("lisinopril 10 mg 1 tablet daily", "naproxen 500 mg 1 tablet twice daily"),
      ],
      [h("Stop taking these medicines"), p("warfarin 5 mg 1 tablet daily", "tramadol 50 mg 1 tablet daily")],
      [h("Your medications"), p("losartan 50 mg 1 tablet daily")],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "Repeated STOP heading, after a home list",
    [
      [
        title("Discharge Instructions"),
        p("Discharge Date: 12/19/2026"),
        h("Your medications"),
        p("losartan 50 mg 1 tablet daily", "furosemide 40 mg 1 tablet daily"),
      ],
      [
        h("Stop taking these medicines"),
        p(
          "lisinopril 10 mg 1 tablet daily",
          "naproxen 500 mg 1 tablet twice daily",
          "glipizide 5 mg 1 tablet daily",
        ),
      ],
      [h("Stop taking these medicines"), p("warfarin 5 mg 1 tablet daily", "tramadol 50 mg 1 tablet daily")],
    ],
    { h: { losartan: "50 mg", furosemide: "40 mg" } },
  );
  add(
    "Repeated 'Medicines given' tops",
    [
      [
        title("Discharge Instructions"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Your medications"),
        p("losartan 50 mg 1 tablet daily"),
      ],
      [h("Medicines on hold"), p("metformin 500 mg 1 tablet daily", "apixaban 5 mg 1 tablet twice daily")],
      [h("Medicines on hold"), p("glipizide 5 mg 1 tablet daily")],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "ES Mexico alta",
    [
      [
        title("Hoja de egreso hospitalario"),
        p("Paciente: Rosa Ficticia", "Fecha de ingreso: 03/11/2026", "Fecha de egreso: 07/11/2026"),
        h("Tratamiento al egreso"),
        p("Losartán 50 mg tomar 1 tableta cada 24 horas", "Metformina 850 mg tomar 1 tableta cada 12 horas"),
        h("Medicamentos aplicados durante su estancia"),
        t(
          ["Medicamento", "Dosis", "Vía", "Fecha", "Hora"],
          ["Ceftriaxona", "1 g", "IV", "04/11/2026", "10:00"],
          ["Ketorolaco", "30 mg", "IV", "05/11/2026", "22:00"],
        ),
      ],
    ],
    {
      h: { losartan: "50 mg", metformin: "850 mg" },
      g: { ceftriaxone: "1 g|2026-11-04T10:00", ketorolac: "30 mg|2026-11-05T22:00" },
    },
  );
  add(
    "ES Spain informe de alta",
    [
      [
        title("Informe de alta hospitalaria"),
        p("Paciente: Iker Ficticio", "Fecha de ingreso: 21/11/2026", "Fecha de alta: 25/11/2026"),
        h("Tratamiento habitual"),
        p("Losartán 50 mg 1-0-0", "Omeprazol 20 mg 1-0-0"),
        h("Tratamiento al alta"),
        p("Losartán 100 mg 1-0-0", "Paracetamol 1 g cada 8 horas si dolor"),
        p("Suspender omeprazol."),
      ],
    ],
    { h: { losartan: "100 mg", paracetamol: "1 g", acetaminophen: "1 g" } },
  );
  add(
    "ES Spain: pauta 0-0-1",
    [
      [
        title("Informe de alta"),
        p("Fecha de ingreso: 21/11/2026", "Fecha de alta: 25/11/2026"),
        h("Tratamiento al alta"),
        t(
          ["Medicamento", "Dosis", "Pauta"],
          ["Losartán", "50 mg", "1-0-0"],
          ["Atorvastatina", "40 mg", "0-0-1"],
          ["Furosemida", "40 mg", "1-0-0 lunes, miércoles y viernes"],
        ),
      ],
    ],
    { h: { losartan: "50 mg", atorvastatin: "40 mg", furosemide: "40 mg" } },
  );
  add(
    "ES US: instrucciones",
    [
      [
        title("Instrucciones de alta"),
        p("Fecha de ingreso: 12/14/2026", "Fecha de alta: 12/19/2026"),
        h("Siga tomando"),
        p("losartán 50 mg 1 tableta al día"),
        h("Deje de tomar"),
        p("naproxeno 500 mg 1 tableta cada 12 horas"),
        h("Medicamentos en espera"),
        p("metformina 500 mg 1 tableta dos veces al día"),
        h("Medicamentos administrados"),
        p(
          "cefazolina 1 g IV 12/18/2026 9:00 p. m.",
          "ketorolaco 15 mg IV 12/18/2026 a las 9 de la noche",
          "ondansetrón 4 mg IV ayer 8:00 p. m.",
        ),
      ],
    ],
    { h: { losartan: "50 mg" }, g: { cefazolin: "1 g|2026-12-18T21:00" } },
  );
  add(
    "Reconciliation in 2 lists",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Home medications"),
        p("losartan 50 mg daily", "metformin 500 mg twice daily"),
        h("Hospital medications"),
        p("insulin lispro 4 units before meals", "cefepime 2 g every 8 hours"),
        h("Discharge medications"),
        p("losartan 50 mg daily", "amoxicillin 500 mg three times a day"),
      ],
    ],
    { h: { losartan: "50 mg", amoxicillin: "500 mg" } },
  );
  add(
    "Discharge meds: resume in notes col",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Discharge medications"),
        t(
          ["Medication", "Dose", "Frequency", "Comments"],
          ["losartan", "50 mg", "daily", "start 12/26 if creatinine < 1.5"],
          ["amlodipine", "5 mg", "daily", "for BP"],
          ["apixaban", "5 mg", "twice daily", "resume after biopsy"],
          ["colchicine", "0.6 mg", "daily", "gout; short course"],
        ),
      ],
    ],
    { h: { amlodipine: "5 mg", colchicine: "0.6 mg" } },
  );
  add(
    "Hospice comfort kit",
    [
      [
        title("Discharge Instructions"),
        p("Discharge Date: 12/19/2026"),
        h("Medications"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["morphine", "5 mg", "every 4 hours as needed for pain"],
          ["lorazepam", "0.5 mg", "every 6 hours as needed"],
        ),
        h("Comfort kit"),
        p("The medicines above stay sealed in the fridge. Do not open the kit until a nurse tells you."),
      ],
    ],
    {},
  );
  add(
    "Study drug / sample",
    [
      [
        title("Clinic Visit Summary"),
        p("Visit Date: 10/03/2026"),
        h("Medications"),
        p(
          "losartan 50 mg 1 tablet daily",
          "Example: Mary takes metoprolol tartrate 25 mg 1 tablet twice daily",
        ),
      ],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "Family history paper",
    [
      [
        title("Clinic Visit Summary"),
        p("Visit Date: 10/03/2026"),
        h("Medications"),
        p("losartan 50 mg 1 tablet daily"),
        h("Caregiver's medications"),
        p("sertraline 50 mg 1 tablet daily"),
      ],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "Caregiver label small print",
    [
      [
        title("Clinic Visit Summary"),
        p("Visit Date: 10/03/2026"),
        h("Medications"),
        p("Patient", "losartan 50 mg 1 tablet daily", "Spouse", "sertraline 50 mg 1 tablet daily"),
      ],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "Status by section word small print",
    [
      [
        title("Discharge Instructions"),
        p("Discharge Date: 12/19/2026"),
        h("Medications"),
        p("Taking", "losartan 50 mg 1 tablet daily", "Not taking", "sertraline 50 mg 1 tablet daily"),
      ],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "Table subheads",
    [
      [
        title("Discharge Instructions"),
        p("Discharge Date: 12/19/2026"),
        h("Discharge medications"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["Keep taking", "", ""],
          ["losartan", "50 mg", "1 tablet daily"],
          ["No longer take", "", ""],
          ["sertraline", "50 mg", "1 tablet daily"],
          ["Was given in hospital only", "", ""],
          ["famotidine", "20 mg", "1 tablet daily"],
        ),
      ],
    ],
    { h: { losartan: "50 mg" } },
  );
  add(
    "Refill column / qty",
    [
      [
        title("Clinic Visit Summary"),
        p("Visit Date: 10/03/2026"),
        h("Your medications"),
        t(
          ["Medication", "Sig", "Qty", "Refills", "Last filled"],
          ["losartan 50 mg", "Take 1 tablet daily", "90", "3", "01/04/2026"],
          ["amlodipine 5 mg", "Take 1 tablet daily", "30", "0", "02/11/2019"],
        ),
      ],
    ],
    { h: { losartan: "50 mg", amlodipine: "5 mg" } },
  );
  add(
    "Immunization record",
    [
      [
        title("Clinic Visit Summary"),
        p("Visit Date: 10/03/2026"),
        h("Immunizations"),
        t(
          ["Vaccine", "Date", "Next due"],
          ["Tetanus and diphtheria toxoids 0.5 mL", "10/03/2026 9:10 AM", "10/03/2036"],
          ["Influenza 0.5 mL", "10/01/2025", "10/2026"],
        ),
        h("Vaccines given today"),
        p("Influenza 0.5 mL IM 9:12 AM"),
      ],
    ],
    { g: { influenza: "0.5 mL|2026-10-03T09:12", tetanus: "0.5 mL|2026-10-03T09:10" } },
  );
  add(
    "ED: given / prescribed / do not mix",
    [
      [
        title("Emergency Department Visit Summary"),
        p("Arrival: 10/03/2026 9:47 PM", "Departure: 10/04/2026 1:12 AM"),
        h("Medications given"),
        t(
          ["Medication", "Dose", "Route", "Time"],
          ["ketorolac", "30 mg", "IV", "10:15 PM"],
          ["ondansetron", "4 mg", "IV", "12:40 AM"],
        ),
        h("New prescriptions"),
        p("naproxen 500 mg 1 tablet twice daily"),
      ],
    ],
    { h: { naproxen: "500 mg" } },
  );
  add(
    "Given: day col then times",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications given"),
        t(
          ["Date", "Medication", "Dose", "Time"],
          ["12/17/2026", "cefepime", "2 g", "0900, 2100"],
          ["", "heparin", "5,000 units", "2100"],
          ["12/18/2026", "cefepime", "2 g", "0900"],
        ),
      ],
    ],
    {
      g: {
        cefepime: "2 g|2026-12-17T09:00 2026-12-17T21:00 2026-12-18T09:00",
        heparin: "5,000 units|2026-12-17T21:00",
      },
    },
  );
  add(
    "Given: date headings over rows",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications given"),
        p("12/17/2026", "cefepime 2 g IV 0900", "12/18/2026", "cefepime 2 g IV 0900, 2100"),
      ],
    ],
    { g: { cefepime: "2 g|2026-12-17T09:00 2026-12-18T09:00 2026-12-18T21:00" } },
  );
  add(
    "Night shift row after midnight",
    [
      [
        title("Discharge Summary"),
        p("Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
        h("Medications given"),
        t(["Medication", "Dose", "Given"], ["hydromorphone", "0.5 mg", "12/17/2026 2210, 0115, 0420"]),
      ],
    ],
    { g: { hydromorphone: "0.5 mg|2026-12-17T22:10 2026-12-18T01:15 2026-12-18T04:20" } },
  );
  return out;
};
