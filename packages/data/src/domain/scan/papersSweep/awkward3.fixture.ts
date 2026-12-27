import type { SweepPaper } from "./sweep";

import { h, more, p, t, title } from "../papers.fixture";

// Papers a hospital, a clinic or a pharmacy could print: ones that are awkward to read.
export const papers = (): SweepPaper[] => [
  [
    "avs-husband-note",
    [
      [
        title("After Visit Summary"),
        p("Ottoline Brandt MRN: 20381177", "Admission 12/9/2026 - 12/13/2026"),
        h("CONTINUE taking these medications"),
        p(
          "amLODIPine 5 MG tablet",
          "Commonly known as: NORVASC",
          "Take 1 tablet (5 mg total) by mouth daily.",
          "Notes to patient: Do not take if your top blood pressure number is under 100.",
        ),
        p(
          "traMADol 50 MG tablet",
          "Commonly known as: ULTRAM",
          "Take 1 tablet (50 mg total) by mouth every 6 (six) hours as needed for moderate pain.",
        ),
        h("STOP taking these medications"),
        p("cyclobenzaprine 10 MG tablet", "Commonly known as: FLEXERIL"),
        h("ASK your doctor about these medications"),
        p("melatonin 3 MG tablet", "Take 3 mg by mouth nightly as needed."),
      ],
    ],
    [],
    "",
    {
      h: {
        amlodipine: "5 mg|Take 1 tablet (5 mg total) by mouth daily.",
        tramadol:
          "50 mg|Take 1 tablet (50 mg total) by mouth every 6 (six) hours as needed for moderate pain.",
      },
    },
  ],
  [
    "steroid-taper-lines",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Barnabas Eckhart", "Admission Date: 12/08/2026", "Discharge Date: 12/11/2026"),
        h("New medicines"),
        p(
          "predniSONE 10 mg tablet",
          "Take 4 tablets daily for 3 days (12/12 - 12/14)",
          "Take 3 tablets daily for 3 days (12/15 - 12/17)",
          "Take 2 tablets daily for 3 days (12/18 - 12/20)",
          "Take 1 tablet daily for 3 days (12/21 - 12/23)",
        ),
        p("azithromycin 250 mg tablet", "Take 1 tablet daily for 3 more days"),
      ],
    ],
    [],
    "",
    {
      h: {
        prednisone:
          "10 mg|Take 4 tablets daily for 3 days (12/12 - 12/14) Take 3 tablets daily for 3 days (12/15 - 12/17) Take 2 tablets daily for 3 days (12/18 - 12/20) Take 1 tablet daily for 3 days (12/21 - 12/23)",
        azithromycin: "250 mg|Take 1 tablet daily for 3 more days",
      },
    },
  ],
  [
    "mar-2-pages",
    [
      [
        title("Medication Administration Record"),
        p("Report from 12/15/2026 to 12/16/2026"),
        t(
          ["Medication", "Dose", "Route", "Date", "Time", "Status"],
          ["Furosemide", "40 mg", "IV", "12/15/2026", "0905", "Given"],
          ["Furosemide", "40 mg", "IV", "12/15/2026", "1700", "Not Given"],
          ["Metoprolol tartrate", "25 mg", "PO", "12/15/2026", "0905", "Given"],
        ),
      ],
      [
        more(
          ["Medication", "Dose", "Route", "Date", "Time", "Status"],
          ["Furosemide", "40 mg", "IV", "12/16/2026", "0850", "Given"],
          ["Metoprolol tartrate", "25 mg", "PO", "12/16/2026", "0850", "Given"],
          ["Metoprolol tartrate", "25 mg", "PO", "12/16/2026", "2100", "Refused"],
        ),
      ],
    ],
    ["Thorne, Lavinia MRN 60021843 DOB 05/19/1950", "Admission Date: 12/15/2026"],
    "Confidential patient information",
    {
      g: {
        furosemide: "40 mg|2026-12-15T09:05 2026-12-16T08:50",
        "metoprolol tartrate": "25 mg|2026-12-15T09:05 2026-12-16T08:50",
      },
    },
  ],
  [
    "prn-max-lines",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Clarimond Pike", "Surgery Date: 12/16/2026", "Discharge Date: 12/18/2026"),
        h("Pain medicines"),
        p(
          "Acetaminophen 325 mg tablet: take 2 tablets every 6 hours. No more than 3,000 mg in a day from all sources.",
          "Hydrocodone-acetaminophen 5-325 mg tablet: take 1 tablet every 6 hours only if needed. If you take this, skip the acetaminophen.",
        ),
        h("Constipation"),
        p("Senna 8.6 mg tablet: take 2 tablets at bedtime. Stop if you have loose stools."),
      ],
    ],
    [],
    "",
    {
      h: {
        acetaminophen:
          "325 mg|take 2 tablets every 6 hours. No more than 3,000 mg in a day from all sources.",
        "hydrocodone and acetaminophen": [
          "5-325 mg|take 1 tablet every 6 hours only if needed. If you take this, skip the acetaminophen.",
        ],
        senna: "8.6 mg|take 2 tablets at bedtime. Stop if you have loose stools.",
      },
    },
  ],
  [
    "spanish-mar",
    [
      [
        title("Medicamentos administrados"),
        p("Paciente: Leocadio Barrientos", "Ingreso: 12/12/2026 Alta: 12/14/2026"),
        t(
          ["Medicamento", "Dosis", "Vía", "Fecha y hora"],
          ["Ceftriaxona", "1 g", "IV", "12/12/2026 21:00"],
          ["Ceftriaxona", "1 g", "IV", "12/13/2026 20:55"],
          ["Acetaminofén", "650 mg", "Oral", "12/13/2026 02:30"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        ceftriaxone: "1 g|2026-12-12T21:00 2026-12-13T20:55",
        ceftriaxona: "1 g|2026-12-12T21:00 2026-12-13T20:55",
        acetaminophen: "650 mg|2026-12-13T02:30",
        acetaminofén: "650 mg|2026-12-13T02:30",
      },
    },
  ],
  [
    "dc-not-changed-text",
    [
      [
        title("Discharge Summary"),
        p("Patient: Gwendolen Ash", "Admission Date: 12/11/2026", "Discharge Date: 12/14/2026"),
        h("Hospital Course"),
        p(
          "She presented with pneumonia and was started on ceftriaxone 1 g IV daily and azithromycin 500 mg IV daily.",
          "On 12/13 she was switched to oral levofloxacin 750 mg daily.",
        ),
        p("Her home lisinopril 20 mg was held on admission for low blood pressure and was not restarted."),
        h("Discharge Medications"),
        p("Levofloxacin 750 mg tablet daily for 3 more days", "Levothyroxine 137 mcg tablet daily"),
      ],
    ],
    [],
    "",
    { h: { levofloxacin: "750 mg|daily for 3 more days", levothyroxine: "137 mcg|daily" } },
  ],
  [
    "ed-boarding-days",
    [
      [
        title("Emergency Department Summary"),
        p("Patient: Lorcan Dade", "Arrival: 12/13/2026 11:20 PM Departure: 12/15/2026 2:00 PM"),
        h("Medications given in the emergency department"),
        t(
          ["Medication", "Dose", "Given"],
          ["Olanzapine ODT", "10 mg", "12/13 2355"],
          ["Lorazepam", "1 mg", "12/14 0110"],
          ["Lamotrigine", "100 mg", "12/14 0900\n12/14 2100\n12/15 0900"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        olanzapine: "10 mg|2026-12-13T23:55",
        "olanzapine odt": "10 mg|2026-12-13T23:55",
        lorazepam: "1 mg|2026-12-14T01:10",
        lamotrigine: "100 mg|2026-12-14T09:00 2026-12-14T21:00 2026-12-15T09:00",
      },
    },
  ],
  [
    "generic-brand-swap",
    [
      [
        title("Discharge Medication List"),
        p("Patient: Leander Croft", "Admit Date: 12/11/2026 Discharge Date: 12/13/2026"),
        t(
          ["Medication", "Instead of", "Directions"],
          ["Atorvastatin 40 mg", "Simvastatin 40 mg", "1 tablet nightly"],
          ["Metoprolol succinate 50 mg", "Metoprolol tartrate 25 mg", "1 tablet daily"],
          ["Pantoprazole 40 mg", "", "1 tablet daily"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        atorvastatin: "40 mg|1 tablet nightly",
        "metoprolol succinate": "50 mg|1 tablet daily",
        pantoprazole: "40 mg|1 tablet daily",
      },
    },
  ],
  [
    "avs-end-of-stay-facts",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Thaddeus Crane", "Admission Date: 12/13/2026", "Discharge Date: 12/16/2026"),
        h("Your medicines"),
        p(
          "Torsemide 20 mg tablet: 2 tablets by mouth every morning",
          "Potassium chloride 20 mEq tablet: 1 tablet by mouth every morning",
          "Metolazone 2.5 mg tablet: only if your weight goes up 3 pounds, then call us first",
        ),
        h("Your last weight here"),
        p("184 lb on 12/16/2026"),
      ],
    ],
    [],
    "",
    {
      h: {
        torsemide: "20 mg|2 tablets by mouth every morning",
        "potassium chloride": "20 mEq|1 tablet by mouth every morning",
        metolazone: "2.5 mg|only if your weight goes up 3 pounds, then call us first",
      },
    },
  ],
  [
    "dual-patient-newborn",
    [
      [
        title("Mother and Baby Discharge"),
        p(
          "Mother: Saoirse Whitcomb Baby: Girl Whitcomb",
          "Delivery Date: 12/10/2026 Discharge Date: 12/12/2026",
        ),
        h("Medicines for Mom"),
        p(
          "Ibuprofen 600 mg tablet: 1 tablet every 6 hours as needed",
          "Labetalol 200 mg tablet: 1 tablet twice a day",
        ),
        h("Medicines for Baby"),
        p("Vitamin D drops 400 units: 1 drop daily"),
      ],
    ],
    [],
    "",
    { h: { ibuprofen: "600 mg|1 tablet every 6 hours as needed", labetalol: "200 mg|1 tablet twice a day" } },
  ],
  [
    "mar-prn-reason-times",
    [
      [
        title("Medication Administration History"),
        p("Patient: Georgiana Pell", "Admitted: 12/10/2026 Discharged: 12/14/2026"),
        t(
          ["Date", "Medication", "Ordered Dose", "Given Dose", "Time"],
          ["12/11/2026", "oxycodone", "5-10 mg", "5 mg", "0830"],
          ["12/11/2026", "oxycodone", "5-10 mg", "10 mg", "1445"],
          ["12/12/2026", "oxycodone", "5-10 mg", "5 mg", "0910"],
          ["12/12/2026", "enoxaparin", "40 mg", "40 mg", "0900"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        oxycodone: [
          "5 mg|2026-12-11T08:30 2026-12-12T09:10",
          "10 mg|2026-12-11T14:45",
          "5 mg|2026-12-11T08:30",
          "5 mg|2026-12-12T09:10",
        ],
        enoxaparin: "40 mg|2026-12-12T09:00",
      },
    },
  ],
  [
    "clinic-dot-phrase",
    [
      [
        title("Office Visit"),
        p("Patient: Tobias Quill", "Date: 12/10/2026", "Provider: Ines Calloway, NP"),
        p("Current Outpatient Medications:"),
        p(
          "•  amLODIPine 10 mg tablet, Take 1 tablet by mouth daily, Disp: 90 tablet, Rfl: 3",
          "•  losartan 100 mg tablet, Take 1 tablet by mouth daily, Disp: 90 tablet, Rfl: 3",
          "•  sildenafil 50 mg tablet, Take 1 tablet by mouth as needed, Disp: 10 tablet, Rfl: 1 (Patient not taking: Reported on 12/10/2026)",
        ),
        p("No current facility-administered medications for this visit."),
      ],
    ],
    [],
    "",
    {
      h: {
        amlodipine: [
          "10 mg|Take 1 tablet by mouth daily",
          "10 mg|Take 1 tablet by mouth daily, Disp: 90 tablet, Rfl: 3",
        ],
        losartan: [
          "100 mg|Take 1 tablet by mouth daily",
          "100 mg|Take 1 tablet by mouth daily, Disp: 90 tablet, Rfl: 3",
        ],
      },
    },
  ],
  [
    "discharge-ampm-grid",
    [
      [
        title("Discharge Medication Schedule"),
        p("Patient: Millicent Stroup", "Admitted: 12/06/2026 Discharged: 12/10/2026"),
        t(
          ["Medication", "8 AM", "12 PM", "5 PM", "9 PM"],
          ["Carvedilol 3.125 mg", "1", "", "1", ""],
          ["Gabapentin 300 mg", "1", "1", "", "2"],
          ["Atorvastatin 20 mg", "", "", "", "1"],
        ),
        p("Bring this sheet to every visit."),
      ],
    ],
    [],
    "",
    { h: { carvedilol: "*", gabapentin: "*", atorvastatin: "*" } },
  ],
  [
    "rx-label-mixed",
    [
      [
        title("CVS pharmacy"),
        p("Patient: Winifred Astley", "Date filled: 12/16/2026"),
        p(
          "PREDNISONE 10 MG TABLET",
          "TAKE 6 TABLETS BY MOUTH ON DAY 1, 5 ON DAY 2, 4 ON DAY 3, 3 ON DAY 4, 2 ON DAY 5, 1 ON DAY 6",
          "QTY 21",
        ),
        p("ALBUTEROL HFA 90 MCG INHALER", "INHALE 2 PUFFS EVERY 4 TO 6 HOURS AS NEEDED", "QTY 18"),
        p("Also on file: LISINOPRIL 10 MG TABLET ready for refill 12/28/2026"),
      ],
    ],
    [],
    "",
    {
      h: {
        prednisone:
          "10 mg|TAKE 6 TABLETS BY MOUTH ON DAY 1, 5 ON DAY 2, 4 ON DAY 3, 3 ON DAY 4, 2 ON DAY 5, 1 ON DAY 6",
        albuterol: "90 mcg|INHALE 2 PUFFS EVERY 4 TO 6 HOURS AS NEEDED",
        lisinopril: "10 mg|",
      },
    },
  ],
  [
    "stay-given-and-home",
    [
      [
        title("Hospital Discharge Paperwork"),
        p("Admission Date: 12/14/2026 Discharge Date: 12/19/2026"),
        h("Medicines to take at home"),
        t(
          ["Medicine", "Dose", "How to take it"],
          ["Metoprolol succinate", "50 mg", "1 tablet once a day"],
          ["Apixaban", "5 mg", "1 tablet twice a day"],
        ),
      ],
      [
        h("Medicines given on your last day"),
        t(
          ["Medicine", "Dose", "Time given"],
          ["Metoprolol succinate", "50 mg", "12/19/2026 8:05 AM"],
          ["Apixaban", "5 mg", "12/19/2026 8:05 AM"],
          ["Furosemide IV", "20 mg", "12/19/2026 6:30 AM"],
        ),
        h("Doses you missed"),
        p("Atorvastatin 40 mg 12/18/2026 9:00 PM"),
      ],
    ],
    ["Patient: Pascal Drummond"],
    "Lakemont Community Hospital 555-0190",
    {
      h: { "metoprolol succinate": "50 mg|1 tablet once a day", apixaban: "5 mg|1 tablet twice a day" },
      g: {
        "metoprolol succinate": "50 mg|2026-12-19T08:05",
        apixaban: "5 mg|2026-12-19T08:05",
        furosemide: "20 mg|2026-12-19T06:30",
      },
    },
  ],
  [
    "insurance-letter",
    [
      [
        title("Notice About Your Prescription Coverage"),
        p("December 4, 2026", "Member: Augustin Pell"),
        p(
          "Your plan will no longer cover Rosuvastatin 40 mg after 01/31/2027.",
          "You may ask your doctor about these covered medicines:",
          "Atorvastatin 40 mg",
          "Simvastatin 40 mg",
        ),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "discharge-supplies",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Philomena Garrick", "Admission Date: 12/12/2026", "Discharge Date: 12/15/2026"),
        h("Medications"),
        t(
          ["Medication", "Strength", "Directions"],
          ["Insulin degludec pen", "100 units/mL", "Inject 24 units under the skin once daily"],
          ["Pen needles", "32G x 4 mm", "Use 1 daily"],
          ["Blood glucose test strips", "", "Test 3 times daily"],
          ["Dulaglutide pen", "0.75 mg/0.5 mL", "Inject 0.75 mg under the skin once a week on Thursday"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "insulin degludec": "100 units/mL|Inject 24 units under the skin once daily",
        dulaglutide: "0.75 mg/0.5 mL|Inject 0.75 mg under the skin once a week on Thursday",
      },
    },
  ],
  [
    "med-after-notes",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Desmond Farrow", "Admission Date: 12/17/2026", "Discharge Date: 12/19/2026"),
        h("Your medicines"),
        p(
          "1. Levetiracetam 1000 mg tablet, 1 tablet by mouth twice a day",
          "2. Lamotrigine 200 mg tablet, 1 tablet by mouth twice a day",
          "3. Folic acid 1 mg tablet, 1 tablet by mouth daily",
        ),
        p("Number 2 is on hold until your neurology visit on 12/30/2026."),
      ],
    ],
    [],
    "",
    {
      h: {
        levetiracetam: "1000 mg|1 tablet by mouth twice a day",
        "folic acid": "1 mg|1 tablet by mouth daily",
      },
    },
  ],
  [
    "transfer-mar",
    [
      [
        title("Transfer Medication Administration Record"),
        p("Patient: Rowena Calder", "Admission Date: 12/13/2026", "Transfer Date: 12/16/2026"),
        t(
          ["Medication", "Frequency", "Last Given", "Next Due"],
          ["Levetiracetam 500 mg IV", "Every 12 hours", "12/16/2026 0800", "12/16/2026 2000"],
          ["Famotidine 20 mg IV", "Every 12 hours", "12/16/2026 0800", "12/16/2026 2000"],
          ["Chlorhexidine 0.12% 15 mL oral rinse", "Twice daily", "12/16/2026 0800", "12/16/2026 2000"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        levetiracetam: "500 mg|2026-12-16T08:00",
        famotidine: "20 mg|2026-12-16T08:00",
        chlorhexidine: "*",
      },
    },
  ],
  [
    "knee-injection",
    [
      [
        title("Office Procedure Note"),
        p("Patient: Horace Dunmore", "Date of Service: 12/09/2026"),
        p(
          "Procedure: Right knee injection",
          "Triamcinolone 40 mg and lidocaine 1% 4 mL were injected into the right knee.",
        ),
        h("Plan"),
        p("Ice for 24 hours. Continue acetaminophen 500 mg as needed. May repeat injection in 3 months."),
      ],
    ],
    [],
    "",
    { h: { acetaminophen: "500 mg|as needed" }, g: { triamcinolone: "40 mg|2026-12-09", lidocaine: "*" } },
  ],
  [
    "hh-discrepancy",
    [
      [
        title("Medication Discrepancy Report"),
        p("Bluestem Home Care", "Patient: Ambrose Tilley", "Date: 12/14/2026"),
        t(
          ["Medication", "Hospital list", "In the home", "Action"],
          ["Lisinopril", "10 mg daily", "20 mg daily", "Called MD, waiting"],
          ["Apixaban", "5 mg twice daily", "5 mg twice daily", "None"],
          ["Aspirin", "Not listed", "81 mg daily", "MD says stop"],
        ),
      ],
    ],
    [],
    "",
    { h: { apixaban: "5 mg|twice daily" } },
  ],
  [
    "avs-in-hospital-until",
    [
      [
        title("After Visit Summary"),
        p("Cressida Vaughn MRN 771820", "Admission 12/16/2026 Discharge 12/19/2026"),
        h("Your Medications"),
        t(
          ["Medication", "Instructions", "Last given"],
          [
            "azithromycin 250 mg tablet",
            "Take 1 tablet by mouth daily for 2 days",
            "Not given this admission",
          ],
          [
            "predniSONE 20 mg tablet",
            "Take 2 tablets by mouth daily for 3 days",
            "40 mg on 12/19/2026 9:12 AM",
          ],
          ["fluticasone-salmeterol 250-50 mcg", "Inhale 1 puff twice a day", "1 puff on 12/19/2026 8:00 AM"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        azithromycin: "250 mg|Take 1 tablet by mouth daily for 2 days",
        prednisone: "20 mg|Take 2 tablets by mouth daily for 3 days",
        "fluticasone and salmeterol": "250-50 mcg|Inhale 1 puff twice a day",
      },
      g: { prednisone: "40 mg|2026-12-19T09:12", "fluticasone and salmeterol": "1 puff|2026-12-19T08:00" },
    },
  ],
  [
    "psych-crosstaper",
    [
      [
        title("Medication Change Plan"),
        p("Client: Lorcan Dade", "Visit Date: 12/14/2026"),
        t(
          ["Week", "Citalopram", "Venlafaxine XR"],
          ["Week 1", "20 mg daily", "37.5 mg daily"],
          ["Week 2", "10 mg daily", "75 mg daily"],
          ["Week 3", "Stop", "75 mg daily"],
        ),
      ],
    ],
    [],
    "",
    {},
  ],
  [
    "obs-late-entry",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Ophelia Trask", "Admission Date: 12/12/2026", "Date: 12/13/2026"),
        t(
          ["Medication", "Dose", "Route", "Time", "Note"],
          ["aspirin", "81 mg", "PO", "0902", ""],
          ["metoprolol tartrate", "12.5 mg", "PO", "0902", "half of 25 mg tablet"],
          ["regadenoson", "0.4 mg", "IV", "1014", "in nuclear medicine"],
          ["enoxaparin", "80 mg", "SC", "0905", "charted in error"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        aspirin: "81 mg|2026-12-13T09:02",
        "metoprolol tartrate": "12.5 mg|2026-12-13T09:02",
        regadenoson: "0.4 mg|2026-12-13T10:14",
      },
    },
  ],
  [
    "avs-notes-hosp-meds-table",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Alaric Penrose", "Admission Date: 12/07/2026", "Discharge Date: 12/10/2026"),
        h("Medicines: what is new, what is the same"),
        t(
          ["", "Medicine", "Directions"],
          ["NEW", "Pantoprazole 40 mg tablet", "1 tablet twice a day before meals"],
          ["SAME", "Lisinopril 10 mg tablet", "1 tablet once a day"],
          ["STOP", "Meloxicam 15 mg tablet", "1 tablet once a day"],
          ["ON HOLD", "Aspirin 81 mg tablet", "1 tablet once a day"],
        ),
      ],
    ],
    [],
    "",
    {
      h: { pantoprazole: "40 mg|1 tablet twice a day before meals", lisinopril: "10 mg|1 tablet once a day" },
    },
  ],
];
