import type { SweepPaper } from "./sweep";

import { h, more, p, t, title } from "../papers.fixture";

// Papers a hospital, a clinic or a pharmacy could print: ones that are awkward to read.
export const papers = (): SweepPaper[] => [
  [
    "avs-3page-stop",
    [
      [
        title("After Visit Summary"),
        h("Instructions"),
        p(
          "Your medications have changed",
          "START taking: amiodarone (PACERONE)",
          "CHANGE how you take: warfarin (COUMADIN)",
          "STOP taking: diltiazem 120 mg 24 hr capsule (CARDIZEM CD)",
        ),
        p("Review your updated medication list below."),
      ],
      [
        h("Your medication list"),
        h("START taking these medications"),
        p(
          "amiodarone 200 MG tablet",
          "Commonly known as: PACERONE",
          "Take 2 tablets (400 mg total) by mouth 2 times a day for 7 days, THEN 1 tablet (200 mg total) daily.",
        ),
        h("CHANGE how you take these medications"),
        p(
          "warfarin 2.5 MG tablet",
          "Commonly known as: COUMADIN",
          "Take 1 tablet (2.5 mg total) by mouth daily.",
          "What changed: medication strength, how much to take",
        ),
      ],
      [
        h("CONTINUE taking these medications"),
        p(
          "lisinopril 5 MG tablet",
          "Commonly known as: ZESTRIL",
          "Take 1 tablet (5 mg total) by mouth daily.",
        ),
        h("STOP taking these medications"),
        p("dilTIAZem 120 MG 24 hr capsule", "Commonly known as: CARDIZEM CD"),
      ],
    ],
    ["Phineas Garrow (MRN: 11200394) DOB: 02/12/1948", "Admitted 12/10/2026 - Discharged 12/15/2026"],
    "Phineas Garrow (MRN: 11200394) Printed at 12/15/2026 1:14 PM",
    {
      h: {
        amiodarone:
          "200 mg|Take 2 tablets (400 mg total) by mouth 2 times a day for 7 days, THEN 1 tablet (200 mg total) daily.",
        warfarin: "2.5 mg|Take 1 tablet (2.5 mg total) by mouth daily.",
        lisinopril: "5 mg|Take 1 tablet (5 mg total) by mouth daily.",
      },
    },
  ],
  [
    "avs-hold",
    [
      [
        title("After Visit Summary"),
        p("Admission 12/12/2026 - 12/16/2026"),
        h("PAUSE taking these medications"),
        p(
          "metFORMIN 1000 MG tablet",
          "Wait to take this until your doctor or other care provider tells you to start again.",
          "Commonly known as: GLUCOPHAGE",
          "Take 1 tablet (1,000 mg total) by mouth 2 times a day with meals.",
        ),
        h("CONTINUE taking these medications"),
        p(
          "glipiZIDE 5 MG tablet",
          "Commonly known as: GLUCOTROL",
          "Take 1 tablet (5 mg total) by mouth daily before breakfast.",
        ),
        p(
          "rosuvastatin 20 MG tablet",
          "Commonly known as: CRESTOR",
          "Take 1 tablet (20 mg total) by mouth nightly.",
        ),
      ],
    ],
    ["Tiberius Lunt (MRN: 700213)"],
    "",
    {
      h: {
        glipizide: "5 mg|Take 1 tablet (5 mg total) by mouth daily before breakfast.",
        rosuvastatin: "20 mg|Take 1 tablet (20 mg total) by mouth nightly.",
      },
    },
  ],
  [
    "taper-table",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Verena Colby", "Admission Date: 12/11/2026", "Discharge Date: 12/14/2026"),
        h("Prednisone taper"),
        t(
          ["Dates", "Prednisone 10 mg tablets"],
          ["12/15 - 12/17", "4 tablets every morning"],
          ["12/18 - 12/20", "3 tablets every morning"],
          ["12/21 - 12/23", "2 tablets every morning"],
          ["12/24 - 12/26", "1 tablet every morning, then stop"],
        ),
        h("Other medicines"),
        p("Omeprazole 20 mg capsule: take 1 capsule by mouth before breakfast"),
      ],
    ],
    [],
    "",
    { h: { omeprazole: "20 mg|take 1 capsule by mouth before breakfast" } },
  ],
  [
    "sliding-scale",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Zebulon Crewe", "Admitted: 12/05/2026 Discharged: 12/09/2026"),
        h("Insulin lispro (Humalog) correction scale"),
        p("Check blood sugar before meals and at bedtime."),
        t(
          ["Blood sugar", "Units"],
          ["Less than 150", "0 units"],
          ["151 - 200", "2 units"],
          ["201 - 250", "4 units"],
          ["251 - 300", "6 units"],
          ["Over 300", "8 units and call"],
        ),
        h("Daily medicines"),
        p(
          "Insulin glargine: 22 units under the skin at bedtime",
          "Lisinopril 10 mg tablet: 1 tablet by mouth daily",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        lisinopril: "10 mg|1 tablet by mouth daily",
        "insulin glargine": ["|22 units under the skin at bedtime", "22 units|under the skin at bedtime"],
      },
    },
  ],
  [
    "mar-held-refused",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Osgood Treadwell", "Admission: 12/14/2026", "Date: 12/16/2026"),
        t(
          ["Medication", "Scheduled", "Status", "Comment"],
          ["metoprolol tartrate 25 mg PO", "0900", "Held", "HR 48"],
          ["lisinopril 10 mg PO", "0900", "Given 0912", ""],
          ["docusate 100 mg PO", "0900", "Refused", "Loose stools"],
          ["heparin 5,000 units subcut", "1400", "Given 1407", "abdomen"],
          ["atorvastatin 40 mg PO", "2100", "Not given", "NPO for procedure"],
        ),
      ],
    ],
    [],
    "",
    { g: { lisinopril: "10 mg|2026-12-16T09:12", heparin: "5,000 units|2026-12-16T14:07" } },
  ],
  [
    "mar-grid-days",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Ermengarde Blyth", "Admit Date: 12/13/2026"),
        t(
          ["Medication", "12/14/2026", "12/15/2026", "12/16/2026"],
          [
            "Furosemide 40 mg IV twice daily",
            "0805 EL\n1610 EL",
            "0800 PV\nHeld BP 88/50",
            "0758 PV\n1605 PV",
          ],
          ["Potassium chloride 20 mEq PO daily", "0805 EL", "0800 PV", "Refused"],
          ["Enoxaparin 40 mg subcut daily", "2100 TK", "2100 TK", "2058 TK"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        furosemide:
          "40 mg|2026-12-14T08:05 2026-12-14T16:10 2026-12-15T08:00 2026-12-16T07:58 2026-12-16T16:05",
        "potassium chloride": "20 mEq|2026-12-14T08:05 2026-12-15T08:00",
        enoxaparin: "40 mg|2026-12-14T21:00 2026-12-15T21:00 2026-12-16T20:58",
      },
    },
  ],
  [
    "orders-vs-admin",
    [
      [
        title("Hospital Medication Summary"),
        p("Patient: Ludovic Amberley", "Admission Date: 12/15/2026 Discharge Date: 12/18/2026"),
        t(
          ["Order", "Ordered", "Last administered"],
          ["vancomycin 1 g IV every 12 hours", "12/15/2026 1630", "12/17/2026 2015"],
          ["morphine 2 mg IV every 4 hours PRN", "12/15/2026 1630", "Never administered"],
          ["acetaminophen 650 mg PO every 6 hours PRN", "12/15/2026 1630", "12/16/2026 0330"],
        ),
      ],
    ],
    [],
    "",
    { g: { vancomycin: "1 g|2026-12-17T20:15", acetaminophen: "650 mg|2026-12-16T03:30" } },
  ],
  [
    "last-next-dose",
    [
      [
        title("Discharge Medication List"),
        p("Patient: Philomena Garrick", "Admitted: 12/11/2026 Discharged: 12/15/2026"),
        t(
          ["Medication", "Directions", "Last dose", "Next dose"],
          [
            "Carvedilol 6.25 mg tablet",
            "1 tablet by mouth twice a day",
            "12/15/2026 8:10 AM",
            "12/15/2026 8:00 PM",
          ],
          [
            "Apixaban 2.5 mg tablet",
            "1 tablet by mouth twice a day",
            "12/15/2026 8:10 AM",
            "12/15/2026 8:00 PM",
          ],
          [
            "Atorvastatin 40 mg tablet",
            "1 tablet by mouth at bedtime",
            "12/14/2026 9:02 PM",
            "12/15/2026 9:00 PM",
          ],
          ["Alendronate 70 mg tablet", "1 tablet by mouth every Sunday", "Not given here", "12/20/2026"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        carvedilol: "6.25 mg|1 tablet by mouth twice a day",
        apixaban: "2.5 mg|1 tablet by mouth twice a day",
        atorvastatin: "40 mg|1 tablet by mouth at bedtime",
        alendronate: "70 mg|1 tablet by mouth every Sunday",
      },
      g: { carvedilol: "*", apixaban: "*", atorvastatin: "*" },
    },
  ],
  [
    "table-over-page",
    [
      [
        title("Discharge Medications"),
        p("Admit date: 12/02/2026 Discharge date: 12/12/2026"),
        t(
          ["Medication", "Dose", "Instructions"],
          ["Aspirin", "81 mg", "1 tablet by mouth daily"],
          ["Atorvastatin", "80 mg", "1 tablet by mouth at bedtime"],
          ["Metoprolol tartrate", "25 mg", "1 tablet by mouth twice daily"],
        ),
      ],
      [
        more(
          ["Medication", "Dose", "Instructions"],
          ["Ticagrelor", "90 mg", "1 tablet by mouth twice daily"],
          ["Lisinopril", "2.5 mg", "1 tablet by mouth daily"],
          [
            "Nitroglycerin",
            "0.4 mg",
            "1 tablet under the tongue every 5 minutes as needed for chest pain, up to 3 doses",
          ],
        ),
        h("Stop taking"),
        p("Naproxen 500 mg twice a day"),
      ],
    ],
    ["Patient: Gustav Loring MRN 902177"],
    "Discharge Medications page",
    {
      h: {
        aspirin: "81 mg|1 tablet by mouth daily",
        atorvastatin: "80 mg|1 tablet by mouth at bedtime",
        "metoprolol tartrate": "25 mg|1 tablet by mouth twice daily",
        ticagrelor: "90 mg|1 tablet by mouth twice daily",
        lisinopril: "2.5 mg|1 tablet by mouth daily",
        nitroglycerin:
          "0.4 mg|1 tablet under the tongue every 5 minutes as needed for chest pain, up to 3 doses",
      },
    },
  ],
  [
    "clinic-plan-sentences",
    [
      [
        title("Office Visit Note"),
        p("Patient: Mortimer Ketch", "Date of service: 12/14/2026", "Ridgeline Heart Group"),
        h("Medications"),
        p("Lisinopril 10 mg daily", "Metoprolol succinate 25 mg daily", "Furosemide 20 mg daily"),
        h("Assessment and Plan"),
        p(
          "Hypertension: above goal. Increase lisinopril to 20 mg daily.",
          "Edema: improved. Stop furosemide.",
          "Return in 4 weeks with a BMP.",
        ),
      ],
    ],
    [],
    "",
    { h: { "metoprolol succinate": "25 mg|daily" } },
  ],
  [
    "cerner-stop-table",
    [
      [
        title("Medication Reconciliation at Discharge"),
        p("Patient: Avelina Marsh", "Admission: 12/09/2026 Discharge: 12/13/2026"),
        t(
          ["Continue", "Changed", "Stop"],
          [
            "levothyroxine 50 mcg tablet\n1 tab daily",
            "amlodipine 5 mg tablet\n1 tab daily (was 10 mg)",
            "hydrochlorothiazide 25 mg tablet",
          ],
          ["sertraline 50 mg tablet\n1 tab daily", "", "ibuprofen 800 mg tablet"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        levothyroxine: "50 mcg|1 tab daily",
        sertraline: "50 mg|1 tab daily",
        amlodipine: ["5 mg|1 tab daily (was 10 mg)", "5 mg|1 tab daily"],
      },
    },
  ],
  [
    "warfarin-week",
    [
      [
        title("Anticoagulation Clinic"),
        p("Patient: Horace Dunmore", "Visit Date: 12/16/2026", "INR today: 1.8 Goal: 2.0 - 3.0"),
        p("Warfarin 5 mg tablets"),
        t(
          ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
          ["5 mg", "7.5 mg", "5 mg", "7.5 mg", "5 mg", "7.5 mg", "5 mg"],
        ),
        p("Next INR: 12/23/2026"),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "opioid-mixed-times",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Clarimond Pike", "Surgery: 12/16/2026", "Discharged: 12/18/2026"),
        h("Pain medicine schedule"),
        t(
          ["Time", "Acetaminophen 500 mg", "Ibuprofen 600 mg"],
          ["6 AM", "2 tablets", ""],
          ["9 AM", "", "1 tablet"],
          ["12 PM", "2 tablets", ""],
          ["3 PM", "", "1 tablet"],
          ["6 PM", "2 tablets", ""],
          ["9 PM", "", "1 tablet"],
        ),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "ed-two-visits",
    [
      [
        title("Visit History"),
        p("Patient: Hester Blackwood"),
        h("Emergency Department Visit 12/03/2026"),
        p("Medications given: ketorolac 30 mg IM, cyclobenzaprine 10 mg PO"),
        h("Emergency Department Visit 12/17/2026"),
        p("Medications given: ketorolac 15 mg IV, ondansetron 4 mg IV"),
      ],
    ],
    [],
    "",
    {
      g: {
        ketorolac: ["30 mg|2026-12-03", "15 mg|2026-12-17"],
        cyclobenzaprine: "10 mg|2026-12-03",
        ondansetron: "4 mg|2026-12-17",
      },
    },
  ],
  [
    "leaflet-warfarin",
    [
      [
        title("Patient Education: Warfarin"),
        p("Patient: Horace Dunmore", "Discharge Date: 12/12/2026"),
        p("Warfarin is a blood thinner. Take it at the same time every day."),
        h("Do not take these with warfarin unless your doctor says so"),
        p("Aspirin 325 mg", "Ibuprofen 200 mg", "Naproxen 220 mg"),
        h("Call right away if"),
        p("You have bleeding that will not stop."),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "drip-record",
    [
      [
        title("ICU Medication Record"),
        p("Patient: Rowena Calder", "Admission Date: 12/13/2026"),
        t(
          ["Infusion", "Start", "Rate", "Stop"],
          ["Propofol", "12/13/2026 1430", "20 mcg/kg/min", "12/14/2026 0915"],
          ["Heparin 25,000 units/250 mL", "12/13/2026 1600", "12 units/kg/hr", "12/15/2026 1100"],
        ),
        t(
          ["One time doses", "Given"],
          ["Magnesium sulfate 2 g IV", "12/13/2026 1545"],
          ["Vancomycin 1.5 g IV", "12/13/2026 1500"],
        ),
      ],
    ],
    [],
    "",
    { g: { "magnesium sulfate": "2 g|2026-12-13T15:45", vancomycin: "1.5 g|2026-12-13T15:00" } },
  ],
  [
    "peds-by-weight",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Tilly Marchetti", "Visit Date: 12/13/2026", "Weight: 16.8 kg"),
        h("Fever medicine by weight"),
        t(
          ["Weight", "Acetaminophen 160 mg/5 mL", "Ibuprofen 100 mg/5 mL"],
          ["12 - 17 lb", "2.5 mL", "2.5 mL"],
          ["18 - 23 lb", "3.75 mL", "3.75 mL"],
          ["24 - 35 lb", "5 mL", "5 mL"],
          ["36 - 47 lb", "7.5 mL", "7.5 mL"],
        ),
        h("New medicine"),
        p("Prednisolone 15 mg/5 mL solution: give 5 mL by mouth once a day for 3 days"),
      ],
    ],
    [],
    "",
    { h: { prednisolone: "15 mg/5 mL|give 5 mL by mouth once a day for 3 days" } },
  ],
  [
    "dc-summary-hosp-home",
    [
      [
        title("DISCHARGE SUMMARY"),
        p("Patient: Evander Holt", "Admission Date: 12/01/2026 Discharge Date: 12/05/2026"),
        h("Home Medications Prior to Admission"),
        p("Amlodipine 5 mg daily", "Simvastatin 40 mg nightly", "Glipizide 10 mg twice daily"),
        h("Discharge Medications"),
        p("Amlodipine 10 mg daily", "Atorvastatin 40 mg nightly", "Glipizide 5 mg twice daily"),
        h("Discontinued"),
        p("Simvastatin"),
      ],
    ],
    [],
    "",
    { h: { amlodipine: "10 mg|daily", atorvastatin: "40 mg|nightly", glipizide: "5 mg|twice daily" } },
  ],
  [
    "two-col-page",
    [
      [
        title("Going Home"),
        t(
          ["Your medicines", "Your appointments"],
          ["Losartan 50 mg\n1 tablet every morning", "Dr. Emeka Dunning\n12/22/2026 10:00 AM"],
          ["Clopidogrel 75 mg\n1 tablet every morning", "Cardiac rehab\n12/29/2026 1:30 PM"],
          ["Trazodone 50 mg\n1 tablet at bedtime", "Lab: blood draw\n12/21/2026"],
        ),
      ],
    ],
    ["Patient: Sigrid Hale Discharged 12/17/2026"],
    "",
    {
      h: {
        losartan: "50 mg|1 tablet every morning",
        clopidogrel: "75 mg|1 tablet every morning",
        trazodone: "50 mg|1 tablet at bedtime",
      },
    },
  ],
  [
    "home-health-visit-notes",
    [
      [
        title("Skilled Nursing Visit Note"),
        p(
          "Bluestem Home Care",
          "Patient: Ambrose Tilley",
          "Visit date: 12/14/2026 Time in: 1:05 PM Time out: 1:50 PM",
        ),
        h("Medication changes since last visit"),
        p(
          "Metoprolol tartrate decreased from 50 mg to 25 mg twice daily per Dr. Sung 12/11/2026.",
          "Patient has old bottle of 50 mg tablets, told to use half a tablet.",
        ),
        h("Teaching"),
        p("Reviewed apixaban 5 mg twice daily, signs of bleeding. Patient missed evening dose on 12/12."),
      ],
    ],
    [],
    "",
    { h: { apixaban: "5 mg|twice daily" } },
  ],
  [
    "hospice-mar",
    [
      [
        title("Hospice Nurse Visit"),
        p("Stillwater Hospice", "Patient: Philippa Rourke Visit: 12/18/2026"),
        h("Doses given since last visit (from family log)"),
        t(
          ["Date", "Time", "Medicine", "Amount"],
          ["12/16/2026", "10:30 PM", "Morphine", "5 mg"],
          ["12/17/2026", "3:15 AM", "Morphine", "5 mg"],
          ["12/17/2026", "9:00 PM", "Lorazepam", "0.5 mg"],
        ),
        h("New orders"),
        p("Increase morphine to 10 mg every 4 hours as needed."),
      ],
    ],
    [],
    "",
    { g: { morphine: "5 mg|2026-12-16T22:30 2026-12-17T03:15", lorazepam: "0.5 mg|2026-12-17T21:00" } },
  ],
  [
    "spanish-stop",
    [
      [
        title("Resumen después de la visita"),
        p("Paciente: Remedios Quintanar", "Ingreso: 12/10/2026 Alta: 12/14/2026"),
        h("EMPIECE a tomar estos medicamentos"),
        p("apixaban 5 mg tableta", "Tome 1 tableta (5 mg en total) por la boca 2 veces al día."),
        h("SIGA tomando estos medicamentos"),
        p("losartan 50 mg tableta", "Tome 1 tableta (50 mg en total) por la boca todos los días."),
        h("DEJE de tomar estos medicamentos"),
        p("aspirina 81 mg tableta", "naproxeno 500 mg tableta"),
      ],
    ],
    [],
    "",
    {
      h: {
        apixaban: "5 mg|Tome 1 tableta (5 mg en total) por la boca 2 veces al día.",
        losartan: "50 mg|Tome 1 tableta (50 mg en total) por la boca todos los días.",
      },
    },
  ],
  [
    "preop-instructions",
    [
      [
        title("Before Your Surgery"),
        p("Patient: Merrick Sloane", "Surgery date: 12/14/2026 Arrival time: 6:00 AM"),
        h("Morning of surgery, take with a sip of water"),
        p("Metoprolol succinate 50 mg", "Levothyroxine 88 mcg"),
        h("Do not take the morning of surgery"),
        p("Lisinopril 20 mg", "Metformin 500 mg"),
        h("Stop 7 days before surgery"),
        p("Aspirin 81 mg", "Meloxicam 15 mg"),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "chemo-given",
    [
      [
        title("Infusion Visit Summary"),
        p("Marigold Cancer Institute", "Patient: Theodora Lisle", "Visit Date: 12/17/2026"),
        h("Medications administered this visit"),
        t(
          ["Medication", "Dose", "Route", "Start", "Stop"],
          ["dexamethasone", "12 mg", "IV", "9:15 AM", "9:30 AM"],
          ["ondansetron", "16 mg", "IV", "9:15 AM", "9:30 AM"],
          ["paclitaxel", "131 mg", "IV", "10:05 AM", "11:07 AM"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        dexamethasone: "12 mg|2026-12-17T09:15",
        ondansetron: "16 mg|2026-12-17T09:15",
        paclitaxel: "131 mg|2026-12-17T10:05",
      },
    },
  ],
  [
    "avs-other-info",
    [
      [
        title("After Visit Summary"),
        p("Emmeline Hargrove MRN: 8820310", "Date of visit: 12/18/2026"),
        h("Changes to your medication list"),
        p("losartan 100 mg tablet", "Take 1 tablet by mouth daily.", "Replaces: lisinopril 40 mg tablet"),
        h("Medications you no longer need to take"),
        p("lisinopril 40 mg tablet"),
        h("Other medications"),
        p(
          "aspirin 81 mg EC tablet",
          "Take 81 mg by mouth daily.",
          "atorvastatin 20 mg tablet",
          "Take 1 tablet by mouth nightly.",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "aspirin ec": "81 mg|Take 81 mg by mouth daily.",
        losartan: "100 mg|Take 1 tablet by mouth daily.",
        aspirin: "81 mg|Take 81 mg by mouth daily.",
        atorvastatin: "20 mg|Take 1 tablet by mouth nightly.",
      },
    },
  ],
];
