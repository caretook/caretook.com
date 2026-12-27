import type { SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Papers a hospital, a clinic or a pharmacy could print: plain ones.
export const papers = (): SweepPaper[] => [
  [
    "discharge-gi-bleed",
    [
      [
        title("Discharge Instructions"),
        p(
          "Patient: Alaric Penrose",
          "Admitted: 12/07/2026",
          "Discharged: 12/10/2026",
          "Hospital: Lakemont Community Hospital",
        ),
        p("You were treated for bleeding in your stomach."),
        h("Your medicines"),
        t(
          ["Name", "Dose", "Take it", "Notes"],
          ["Pantoprazole", "40 mg", "2 times a day", "Before meals"],
          ["Ferrous sulfate", "325 mg", "Once a day", "May turn stool dark"],
          ["Lisinopril", "10 mg", "Once a day", ""],
        ),
        p("Do not take aspirin, ibuprofen or naproxen."),
      ],
    ],
    [],
    "",
    {
      h: {
        pantoprazole: ["40 mg|2 times a day", "40 mg|2 times a day before meals"],
        "ferrous sulfate": "325 mg|Once a day",
        lisinopril: "10 mg|Once a day",
      },
    },
  ],
  [
    "avs-new-only",
    [
      [
        title("After Visit Summary"),
        p("Ptolemy Graves", "Date of visit: 12/13/2026 BriskWell Urgent Care"),
        h("Diagnoses"),
        p("Strep throat"),
        h("New Prescriptions"),
        p("penicillin V potassium 500 mg tablet", "Take 1 tablet by mouth 2 times a day for 10 days."),
        h("Results"),
        p("Rapid strep: Positive"),
      ],
    ],
    [],
    "",
    {
      h: {
        penicillin: "500 mg|Take 1 tablet by mouth 2 times a day for 10 days.",
        "penicillin v potassium": "500 mg|Take 1 tablet by mouth 2 times a day for 10 days.",
      },
    },
  ],
  [
    "discharge-dvt",
    [
      [
        title("Discharge Summary"),
        p(
          "Patient: Seraphina Coyle DOB: 10/21/1963",
          "Date of Admission: 12/15/2026",
          "Date of Discharge: 12/17/2026",
        ),
        h("Diagnosis"),
        p("Deep vein thrombosis, left leg"),
        h("Discharge Medications"),
        p(
          "1. Rivaroxaban 15 mg tablet by mouth twice daily with food",
          "2. Atorvastatin 20 mg tablet by mouth nightly",
          "3. Sertraline 100 mg tablet by mouth daily",
        ),
        h("Follow Up"),
        p("Hematology in 3 weeks"),
      ],
    ],
    [],
    "",
    {
      h: {
        rivaroxaban: "15 mg|by mouth twice daily with food",
        atorvastatin: "20 mg|by mouth nightly",
        sertraline: "100 mg|by mouth daily",
      },
    },
  ],
  [
    "given-by-day",
    [
      [
        title("Medicines You Were Given"),
        p("St. Brannock Hospital", "Patient: Rufus Ainslie", "Stay: 12/12/2026 to 12/14/2026"),
        h("12/12/2026"),
        p("Aspirin 325 mg 7:15 PM", "Metoprolol tartrate 25 mg 8:30 PM"),
        h("12/13/2026"),
        p("Metoprolol tartrate 25 mg 8:45 AM", "Heparin 5,000 units 2:00 PM"),
      ],
    ],
    [],
    "",
    {
      g: {
        aspirin: "325 mg|2026-12-12T19:15",
        "metoprolol tartrate": "25 mg|2026-12-12T20:30 2026-12-13T08:45",
        heparin: "5,000 units|2026-12-13T14:00",
      },
    },
  ],
  [
    "bp-clinic-short",
    [
      [
        title("Visit Summary"),
        p("Patient: Evadne Lusk", "Date: December 4, 2026", "Fennimore Medical Associates"),
        p("Blood pressure 128/76. Doing well."),
        h("Medicines"),
        t(
          ["Medicine", "Strength", "Directions"],
          ["Olmesartan", "20 mg", "1 tablet daily"],
          ["Nifedipine ER", "30 mg", "1 tablet daily"],
          ["Clonidine", "0.1 mg", "1 tablet at bedtime"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "nifedipine er": "30 mg|1 tablet daily",
        olmesartan: "20 mg|1 tablet daily",
        nifedipine: "30 mg|1 tablet daily",
        clonidine: "0.1 mg|1 tablet at bedtime",
      },
    },
  ],
  [
    "discharge-kids-pna",
    [
      [
        title("Discharge Instructions"),
        p(
          "Patient: Wren Castellane, 6 years",
          "Admission Date: 12/11/2026",
          "Discharge Date: 12/13/2026",
          "Weight: 21 kg",
        ),
        h("Medicine at home"),
        p("Amoxicillin 400 mg/5 mL suspension: give 11 mL by mouth twice a day for 7 days"),
        p("Acetaminophen 160 mg/5 mL suspension: give 9 mL by mouth every 6 hours as needed for fever"),
        h("Medicine given in the hospital"),
        p("Ampicillin 1 g IV 12/11/2026 9:10 PM", "Ampicillin 1 g IV 12/12/2026 3:05 AM"),
      ],
    ],
    [],
    "",
    {
      h: {
        amoxicillin: "400 mg/5 mL|give 11 mL by mouth twice a day for 7 days",
        acetaminophen: "160 mg/5 mL|give 9 mL by mouth every 6 hours as needed for fever",
      },
      g: { ampicillin: "1 g|2026-12-11T21:10 2026-12-12T03:05" },
    },
  ],
  [
    "home-med-prn-split",
    [
      [
        title("Discharge Medication List"),
        p("Patient: Benedetta Sorrel", "Admission Date: 12/02/2026 Discharge Date: 12/07/2026"),
        h("Scheduled Medications"),
        t(
          ["Medication", "Dose", "Directions"],
          ["Duloxetine", "60 mg", "1 capsule by mouth daily"],
          ["Pregabalin", "75 mg", "1 capsule by mouth twice daily"],
        ),
        h("As Needed Medications"),
        t(
          ["Medication", "Dose", "Directions"],
          ["Tizanidine", "4 mg", "1 tablet by mouth every 8 hours as needed for spasm"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        duloxetine: "60 mg|1 capsule by mouth daily",
        pregabalin: "75 mg|1 capsule by mouth twice daily",
        tizanidine: "4 mg|1 tablet by mouth every 8 hours as needed for spasm",
      },
    },
  ],
  [
    "cath-lab",
    [
      [
        title("Cardiac Catheterization Discharge Instructions"),
        p("Patient: Ferdinand Oakley", "Procedure Date: 12/09/2026", "A stent was placed."),
        h("Medications"),
        p(
          "Ticagrelor 90 mg tablet - Take 1 tablet by mouth twice daily",
          "Aspirin 81 mg tablet - Take 1 tablet by mouth daily",
          "Rosuvastatin 40 mg tablet - Take 1 tablet by mouth daily",
        ),
        p("Do not stop these without calling your heart doctor."),
      ],
    ],
    [],
    "",
    {
      h: {
        ticagrelor: "90 mg|Take 1 tablet by mouth twice daily",
        aspirin: "81 mg|Take 1 tablet by mouth daily",
        rosuvastatin: "40 mg|Take 1 tablet by mouth daily",
      },
    },
  ],
  [
    "flu-clinic-visit",
    [
      [
        title("Patient Visit Summary"),
        p(
          "Birchwater Family Practice",
          "Patient: Lottie Marchbanks",
          "Date of Service: 12/17/2026",
          "Assessment: Influenza A",
        ),
        h("Prescribed today"),
        p(
          "Oseltamivir 75 mg capsule: 1 capsule by mouth twice daily for 5 days",
          "Benzonatate 100 mg capsule: 1 capsule by mouth three times daily as needed for cough",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        oseltamivir: "75 mg|1 capsule by mouth twice daily for 5 days",
        benzonatate: "100 mg|1 capsule by mouth three times daily as needed for cough",
      },
    },
  ],
  [
    "mar-iv-abx-list",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Ursula Kemp", "Admitted: 12/15/2026", "Report: 12/15/2026 - 12/17/2026"),
        t(
          ["Medication", "Administered"],
          ["cefepime 2 g IV every 12 hours", "12/15/2026 2100\n12/16/2026 0900\n12/16/2026 2055"],
          ["metronidazole 500 mg IV every 8 hours", "12/16/2026 0000\n12/16/2026 0805"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        cefepime: "2 g|2026-12-15T21:00 2026-12-16T09:00 2026-12-16T20:55",
        metronidazole: "500 mg|2026-12-16T00:00 2026-12-16T08:05",
      },
    },
  ],
  [
    "cirrhosis-dc",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Eamon Thackeray", "Admission Date: 12/09/2026", "Discharge Date: 12/14/2026"),
        h("Your Medications"),
        p(
          "lactulose 10 g/15 mL solution. Take 30 mL by mouth three times a day.",
          "rifaximin 550 mg tablet. Take 1 tablet by mouth twice a day.",
          "nadolol 20 mg tablet. Take 1 tablet by mouth daily.",
        ),
        h("Diet"),
        p("Low salt, less than 2000 mg of sodium a day."),
      ],
    ],
    [],
    "",
    {
      h: {
        lactulose: "10 g/15 mL|Take 30 mL by mouth three times a day.",
        rifaximin: "550 mg|Take 1 tablet by mouth twice a day.",
        nadolol: "20 mg|Take 1 tablet by mouth daily.",
      },
    },
  ],
  [
    "ed-laceration",
    [
      [
        title("Emergency Department Discharge Instructions"),
        p("Patient: Dermot Hask", "Visit: 12/16/2026"),
        p("You have 6 stitches in your left hand. Have them taken out in 10 days."),
        h("Medications Administered"),
        p("Lidocaine 1% 5 mL injected 12/16/2026 5:15 PM", "Ibuprofen 600 mg PO 12/16/2026 4:50 PM"),
        h("Home care"),
        p("Take acetaminophen 500 mg, 2 tablets every 6 hours as needed for pain."),
      ],
    ],
    [],
    "",
    {
      h: { acetaminophen: "500 mg|2 tablets every 6 hours as needed for pain" },
      g: { lidocaine: "*", ibuprofen: "600 mg|2026-12-16T16:50" },
    },
  ],
  [
    "mom-geri-clinic",
    [
      [
        title("Geriatrics Clinic After Visit Summary"),
        p("Patient: Clothilde Barrow, 88 y.o.", "Visit date: 12/08/2026"),
        h("Medication list after this visit"),
        t(
          ["Medication", "Directions", "Morning", "Bedtime"],
          ["Donepezil 10 mg tablet", "Take 1 tablet at bedtime", "", "X"],
          ["Losartan 25 mg tablet", "Take 1 tablet in the morning", "X", ""],
          ["Vitamin B12 1000 mcg tablet", "Take 1 tablet in the morning", "X", ""],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "Vitamin B12": "1000 mcg|Take 1 tablet in the morning",
        donepezil: "10 mg|Take 1 tablet at bedtime",
        losartan: "25 mg|Take 1 tablet in the morning",
        "vitamin b12": "*",
        cyanocobalamin: "*",
      },
    },
  ],
  [
    "pharm-bag-tag",
    [
      [
        p("Greenleaf Pharmacy", "PATIENT: MARGUERITE TOLL", "DATE: 12/11/2026"),
        p(
          "DRUG: METFORMIN ER 500 MG TABLET",
          "SIG: TAKE 2 TABLETS BY MOUTH EVERY EVENING WITH DINNER",
          "QTY: 180 DAYS: 90",
        ),
        p("Please call 7 days before you run out."),
      ],
    ],
    [],
    "",
    {
      h: {
        metformin: "500 mg|TAKE 2 TABLETS BY MOUTH EVERY EVENING WITH DINNER",
        "metformin er": "500 mg|TAKE 2 TABLETS BY MOUTH EVERY EVENING WITH DINNER",
      },
    },
  ],
  [
    "home-infusion",
    [
      [
        title("Home Infusion Therapy Orders"),
        p("Bluestem Home Care Infusion", "Patient: Cyprian Hollis Start: 12/12/2026"),
        t(
          ["Drug", "Dose", "Route", "Frequency", "Stop date"],
          ["Ceftriaxone", "2 g", "IV via PICC", "Every 24 hours", "01/12/2027"],
        ),
        p("Flush PICC with 10 mL normal saline before and after each dose."),
      ],
    ],
    [],
    "",
    { h: { ceftriaxone: "*" } },
  ],
  [
    "parkinson",
    [
      [
        title("Neurology Visit Summary"),
        p("Patient: Benedikt Aske", "Visit Date: 12/11/2026"),
        h("Medications"),
        p(
          "Carbidopa-levodopa 25-100 mg tablet: take 1.5 tablets by mouth at 7 AM, 11 AM, 3 PM and 7 PM",
          "Ropinirole 2 mg tablet: take 1 tablet by mouth three times daily",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "carbidopa and levodopa": [
          "25-100 mg|take 1.5 tablets by mouth at 7 AM, 11 AM, 3 PM and 7 PM",
          "25/100 mg|take 1.5 tablets by mouth at 7 AM, 11 AM, 3 PM and 7 PM",
        ],
        ropinirole: "2 mg|take 1 tablet by mouth three times daily",
      },
    },
  ],
  [
    "ltac-dc-sum",
    [
      [
        title("Discharge Summary"),
        p(
          "Patient: Thessaly Varga",
          "Admitted 11/18/2026 Discharged 12/16/2026",
          "Long Term Acute Care Unit",
        ),
        h("Medications at Discharge"),
        p(
          "Meropenem 1 g IV every 8 hours through 12/22/2026",
          "Famotidine 20 mg PO twice daily",
          "Metoprolol tartrate 50 mg PO twice daily",
          "Insulin glargine 14 units subcutaneous nightly",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        meropenem: "1 g|IV every 8 hours through 12/22/2026",
        famotidine: "20 mg|PO twice daily",
        "metoprolol tartrate": "50 mg|PO twice daily",
        "insulin glargine": ["|14 units subcutaneous nightly", "14 units|subcutaneous nightly"],
      },
    },
  ],
  [
    "gyn-pills",
    [
      [
        title("Visit Summary"),
        p("Harborlight Women's Health", "Patient: Noemi Trescott", "Visit date: 12/15/2026"),
        h("Prescriptions sent to your pharmacy"),
        p(
          "Metronidazole 500 mg tablet, 1 tablet by mouth twice a day for 7 days",
          "Fluconazole 150 mg tablet, 1 tablet by mouth once",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        metronidazole: "500 mg|1 tablet by mouth twice a day for 7 days",
        fluconazole: "150 mg|1 tablet by mouth once",
      },
    },
  ],
  [
    "spanish-ed",
    [
      [
        title("Resumen de la visita a Emergencias"),
        p("Paciente: Leocadio Barrientos", "Fecha: 12/12/2026"),
        h("Medicamentos nuevos"),
        p(
          "ibuprofeno 600 mg tableta: tome 1 tableta por la boca cada 8 horas con comida",
          "amoxicilina 500 mg cápsula: tome 1 cápsula por la boca cada 8 horas por 7 días",
        ),
        p("Regrese si tiene fiebre o más dolor."),
      ],
    ],
    [],
    "",
    {
      h: {
        ibuprofeno: "600 mg|tome 1 tableta por la boca cada 8 horas con comida",
        ibuprofen: "600 mg|tome 1 tableta por la boca cada 8 horas con comida",
        amoxicilina: "500 mg|tome 1 cápsula por la boca cada 8 horas por 7 días",
        amoxicillin: "500 mg|tome 1 cápsula por la boca cada 8 horas por 7 días",
      },
    },
  ],
  [
    "insulin-given",
    [
      [
        title("Insulin Administration Record"),
        p("Patient: Zebulon Crewe", "Admission: 12/05/2026", "Date: 12/07/2026"),
        t(
          ["Time", "Blood glucose", "Insulin", "Units given", "RN"],
          ["0745", "188", "Insulin lispro", "6 units", "AB"],
          ["1210", "214", "Insulin lispro", "8 units", "AB"],
          ["2130", "171", "Insulin glargine", "22 units", "GH"],
        ),
      ],
    ],
    [],
    "",
    { g: { "insulin glargine": "22 units|2026-12-07T21:30" } },
  ],
  [
    "epic-med-table-2",
    [
      [
        title("Medication List at Discharge"),
        p(
          "Thornbury Regional Medical Center",
          "Patient: Jessamy Locke",
          "Admit 12/13/2026, discharge 12/15/2026",
        ),
        t(
          ["Medication", "Last Dose", "Instructions"],
          [
            "predniSONE 10 mg tablet\nCommonly known as: DELTASONE",
            "Ask your nurse",
            "Take 4 tablets (40 mg total) by mouth daily for 5 days.",
          ],
          [
            "albuterol 90 mcg/actuation inhaler\nCommonly known as: VENTOLIN HFA",
            "Ask your nurse",
            "Inhale 2 puffs every 6 (six) hours as needed for wheezing.",
          ],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        prednisone: "10 mg|Take 4 tablets (40 mg total) by mouth daily for 5 days.",
        albuterol: [
          "90 mcg|Inhale 2 puffs every 6 (six) hours as needed for wheezing.",
          "90 mcg/actuation|Inhale 2 puffs every 6 (six) hours as needed for wheezing.",
        ],
      },
    },
  ],
  [
    "pre-op-continue",
    [
      [
        title("Discharge Instructions"),
        p(
          "Patient: Marcellus Finch",
          "Surgery Date: 12/17/2026",
          "Discharge Date: 12/17/2026",
          "Procedure: Inguinal hernia repair",
        ),
        h("Medicines"),
        p(
          "Take these medicines at home:",
          "Acetaminophen 500 mg, 2 tablets by mouth every 8 hours for 3 days",
          "Docusate 100 mg, 1 capsule by mouth twice a day for 7 days",
        ),
        h("Bathing"),
        p("You may shower after 24 hours."),
      ],
    ],
    [],
    "",
    {
      h: {
        acetaminophen: "500 mg|2 tablets by mouth every 8 hours for 3 days",
        docusate: "100 mg|1 capsule by mouth twice a day for 7 days",
      },
    },
  ],
  [
    "thyroid-one",
    [
      [
        title("Endocrinology Visit Summary"),
        p("Patient: Gwendolen Ash", "Date of visit: 12/02/2026"),
        p("TSH 2.1 (normal)."),
        h("Current medication"),
        p("Levothyroxine 137 mcg tablet", "Take one tablet by mouth daily on an empty stomach."),
        p("Recheck in one year."),
      ],
    ],
    [],
    "",
    { h: { levothyroxine: "137 mcg|Take one tablet by mouth daily on an empty stomach." } },
  ],
  [
    "hospital-given-short",
    [
      [
        title("Hospital Stay Summary"),
        p("Patient: Ignatius Bower", "Hospital stay: 12/16/2026 - 12/18/2026"),
        h("Medications given in the hospital"),
        t(
          ["Medication", "Dose", "Route", "Date and time"],
          ["Ceftriaxone", "1 g", "IV", "12/16/2026 21:10"],
          ["Ceftriaxone", "1 g", "IV", "12/17/2026 21:05"],
          ["Ketorolac", "15 mg", "IV", "12/17/2026 03:40"],
        ),
        h("Medications to continue at home"),
        t(
          ["Medication", "Dose", "How often"],
          ["Cefdinir", "300 mg", "Twice a day for 5 days"],
          ["Omeprazole", "20 mg", "Once a day"],
        ),
      ],
    ],
    [],
    "",
    {
      h: { cefdinir: "300 mg|Twice a day for 5 days", omeprazole: "20 mg|Once a day" },
      g: { ceftriaxone: "1 g|2026-12-16T21:10 2026-12-17T21:05", ketorolac: "15 mg|2026-12-17T03:40" },
    },
  ],
  [
    "kv-discharge",
    [
      [
        title("Discharge Medications"),
        p("Patient: Araminta Boyle", "Admitted: 12/04/2026", "Discharged: 12/06/2026"),
        p(
          "Medication: Metoprolol succinate",
          "Dose: 100 mg",
          "Route: By mouth",
          "Frequency: Once daily",
          "Next dose: 12/07/2026 9:00 AM",
        ),
        p(
          "Medication: Ezetimibe",
          "Dose: 10 mg",
          "Route: By mouth",
          "Frequency: Once daily",
          "Next dose: 12/07/2026 9:00 AM",
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "metoprolol succinate": [
          "100 mg|By mouth Once daily",
          "100 mg|Once daily",
          "100 mg|100 mg by mouth once daily",
        ],
        ezetimibe: ["10 mg|By mouth Once daily", "10 mg|Once daily", "10mg|10 mg by mouth once daily"],
      },
    },
  ],
];
