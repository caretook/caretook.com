import type { SweepPaper } from "./sweep";

import { h, more, p, t, title } from "../papers.fixture";

// Papers whose cells a tilt, a centred column or rows read as one line may lose, move or join: mostly doses given.
export const papers = (): SweepPaper[] => [
  [
    "times-over-medicine",
    [
      [
        title("Medications Given During Your Stay"),
        p("Patient: Rosalba Tenney", "Admission Date: 12/13/2026", "Discharge Date: 12/15/2026"),
        t(
          ["When", "What"],
          ["12/13/2026 7:20 PM\n12/14/2026 7:15 AM", "Ampicillin-sulbactam 3 g IV"],
          ["12/13/2026 9:00 PM", "Famotidine 20 mg IV"],
          ["12/14/2026 1:30 PM\n12/14/2026 8:45 PM", "Ketorolac 15 mg IV"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        "ampicillin and sulbactam": "3 g|2026-12-13T19:20 2026-12-14T07:15",
        famotidine: "20 mg|2026-12-13T21:00",
        ketorolac: "15 mg|2026-12-14T13:30 2026-12-14T20:45",
      },
    },
  ],

  [
    "times-under-medicine",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Barclay Innes", "Admission Date: 12/16/2026"),
        h("Medications given"),
        p("Cefazolin 2 g IV", "12/16/2026 0730", "12/16/2026 1530", "12/16/2026 2330"),
        p("Gabapentin 300 mg PO", "12/16/2026 0645", "12/16/2026 2100"),
        p("Tranexamic acid 1 g IV", "12/16/2026 0742"),
      ],
    ],
    [],
    "",
    {
      g: {
        cefazolin: "2 g|2026-12-16T07:30 2026-12-16T15:30 2026-12-16T23:30",
        gabapentin: "300 mg|2026-12-16T06:45 2026-12-16T21:00",
        "tranexamic acid": "1 g|2026-12-16T07:42",
      },
    },
  ],

  [
    "four-times-one-cell",
    [
      [
        title("Medicines Given in the Hospital"),
        p("Patient: Isaura Kettering", "Hospital stay: 12/10/2026 - 12/12/2026"),
        t(
          ["Medicine", "Dose", "Date", "Times"],
          ["Acetaminophen", "1000 mg", "12/11/2026", "12:10 AM\n6:05 AM\n12:00 PM\n6:20 PM"],
          ["Methocarbamol", "500 mg", "12/11/2026", "8:00 AM\n4:10 PM"],
          ["Enoxaparin", "30 mg", "12/11/2026", "9:00 AM\n9:05 PM"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        acetaminophen: "1000 mg|2026-12-11T00:10 2026-12-11T06:05 2026-12-11T12:00 2026-12-11T18:20",
        methocarbamol: "500 mg|2026-12-11T08:00 2026-12-11T16:10",
        enoxaparin: "30 mg|2026-12-11T09:00 2026-12-11T21:05",
      },
    },
  ],

  [
    "day-grid-blanks",
    [
      [
        title("Medication Administration Summary"),
        p("Patient: Thaddea Brome", "Admitted: 12/17/2026 Discharged: 12/20/2026"),
        t(
          ["Medication given", "12/17/2026", "12/18/2026", "12/19/2026", "12/20/2026"],
          ["Methylprednisolone 40 mg IV", "10:15 PM", "6:00 AM\n2:00 PM", "", ""],
          ["Prednisone 40 mg PO", "", "", "8:30 AM", "8:25 AM"],
          ["Azithromycin 250 mg PO", "", "9:00 AM", "9:10 AM", ""],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        methylprednisolone: "40 mg|2026-12-17T22:15 2026-12-18T06:00 2026-12-18T14:00",
        prednisone: "40 mg|2026-12-19T08:30 2026-12-20T08:25",
        azithromycin: "250 mg|2026-12-18T09:00 2026-12-19T09:10",
      },
    },
  ],

  [
    "day-grid-doses-differ",
    [
      [
        title("Insulin Given in the Hospital"),
        p("Patient: Ignace Dorsey", "Admission Date: 12/06/2026 Discharge Date: 12/09/2026"),
        t(
          ["Insulin", "12/07/2026 8 AM", "12/07/2026 9 PM", "12/08/2026 8 AM", "12/08/2026 9 PM"],
          ["Insulin glargine", "", "20 units", "", "24 units"],
          ["Insulin lispro", "5 units", "", "7 units", "3 units"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        "insulin glargine": ["20 units|2026-12-07T21:00", "24 units|2026-12-08T21:00"],
        "insulin lispro": [
          "5 units|2026-12-07T08:00",
          "7 units|2026-12-08T08:00",
          "3 units|2026-12-08T21:00",
        ],
      },
    },
  ],

  [
    "wide-short-cells-mar",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Venetia Holloway", "Admission Date: 12/18/2026"),
        t(
          ["Date", "Time", "Drug", "Amt", "Unit", "Rt", "Site", "RN"],
          ["12/18/2026", "0835", "Heparin", "5000", "units", "SC", "Abd", "TW"],
          ["12/18/2026", "1650", "Heparin", "5000", "units", "SC", "Abd", "KB"],
          ["12/18/2026", "0900", "Digoxin", "0.25", "mg", "IV", "L arm", "TW"],
          ["12/18/2026", "1310", "Magnesium sulfate", "2", "g", "IV", "L arm", "TW"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        heparin: "5000 units|2026-12-18T08:35 2026-12-18T16:50",
        digoxin: "0.25 mg|2026-12-18T09:00",
        "magnesium sulfate": "2 g|2026-12-18T13:10",
      },
    },
  ],

  [
    "given-and-held-stacked",
    [
      [
        title("Hospital Medication Record"),
        p("Patient: Lucasta Fenn", "Admission Date: 12/20/2026 Discharge Date: 12/22/2026"),
        h("Given"),
        t(
          ["Medication", "Dose", "Date and time"],
          ["Metoprolol tartrate", "50 mg", "12/20/2026 9:00 PM"],
          ["Hydralazine", "10 mg", "12/21/2026 3:40 AM"],
        ),
        h("Not given"),
        t(
          ["Medication", "Dose", "Date and time", "Why"],
          ["Metoprolol tartrate", "50 mg", "12/21/2026 9:00 AM", "Pulse 46"],
          ["Hydralazine", "10 mg", "12/21/2026 9:40 AM", "BP 102/60"],
        ),
      ],
    ],
    [],
    "",
    { g: { "metoprolol tartrate": "50 mg|2026-12-20T21:00", hydralazine: "10 mg|2026-12-21T03:40" } },
  ],

  [
    "status-wrapped-in-cell",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Peregrine Stokely", "Admission Date: 12/14/2026"),
        t(
          ["Medication", "Administrations"],
          ["Oxycodone 5 mg PO", "12/15/2026 0210 Given\n12/15/2026 0900 Refused\n12/15/2026 1420 Given"],
          ["Ondansetron 4 mg IV", "12/15/2026 0215 Given"],
          ["Docusate 100 mg PO", "12/15/2026 0900 Held\n12/15/2026 2100 Given"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        oxycodone: "5 mg|2026-12-15T02:10 2026-12-15T14:20",
        ondansetron: "4 mg|2026-12-15T02:15",
        docusate: "100 mg|2026-12-15T21:00",
      },
    },
  ],

  [
    "ed-two-tables-side",
    [
      [
        title("Emergency Department Summary"),
        p("Patient: Amabel Rusk", "Date of Visit: 12/19/2026"),
        t(
          ["Given in the ED", "Time", "Prescribed for home", "Directions"],
          ["Ceftriaxone 500 mg IM", "3:12 PM", "Doxycycline 100 mg", "1 capsule twice a day for 7 days"],
          ["Ondansetron 4 mg PO", "2:55 PM", "Ondansetron 8 mg", "1 tablet every 8 hours if sick"],
          ["Acetaminophen 975 mg PO", "2:55 PM", "", ""],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        doxycycline: "100 mg|1 capsule twice a day for 7 days",
        ondansetron: "8 mg|1 tablet every 8 hours if sick",
      },
      g: {
        ceftriaxone: "500 mg|2026-12-19T15:12",
        ondansetron: "4 mg|2026-12-19T14:55",
        acetaminophen: "975 mg|2026-12-19T14:55",
      },
    },
  ],

  [
    "home-dose-and-last-given",
    [
      [
        title("Transfer Medication Summary"),
        p("Patient: Barnabus Quayle", "Admission Date: 12/09/2026 Transfer Date: 12/17/2026"),
        t(
          ["Medication", "Take", "Last given", "Amount given", "Due next"],
          [
            "Quetiapine 25 mg tablet",
            "1 tablet at bedtime",
            "12/16/2026 9:05 PM",
            "25 mg",
            "12/17/2026 9:00 PM",
          ],
          ["Lactulose 10 g/15 mL", "15 mL twice a day", "12/17/2026 8:00 AM", "30 mL", "12/17/2026 8:00 PM"],
          [
            "Levetiracetam 250 mg tablet",
            "2 tablets twice a day",
            "12/17/2026 8:00 AM",
            "500 mg",
            "12/17/2026 8:00 PM",
          ],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        quetiapine: "25 mg|1 tablet at bedtime",
        lactulose: "10 g/15 mL|15 mL twice a day",
        levetiracetam: "250 mg|2 tablets twice a day",
      },
      g: {
        quetiapine: "25 mg|2026-12-16T21:05",
        lactulose: "30 mL|2026-12-17T08:00",
        levetiracetam: "500 mg|2026-12-17T08:00",
      },
    },
  ],

  [
    "amount-far-right",
    [
      [
        title("Procedure Medication Record"),
        p("Patient: Septima Rowntree", "Procedure Date: 12/11/2026", "Procedure: Upper endoscopy"),
        t(
          ["Drug", "Route", "Given by", "Time", "Amount"],
          ["Midazolam", "IV", "C. Obi RN", "1:04 PM", "2 mg"],
          ["Fentanyl", "IV", "C. Obi RN", "1:04 PM", "50 mcg"],
          ["Midazolam", "IV", "C. Obi RN", "1:11 PM", "1 mg"],
          ["Diphenhydramine", "IV", "C. Obi RN", "1:15 PM", "25 mg"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        midazolam: ["2 mg|2026-12-11T13:04", "1 mg|2026-12-11T13:11"],
        fentanyl: "50 mcg|2026-12-11T13:04",
        diphenhydramine: "25 mg|2026-12-11T13:15",
      },
    },
  ],

  [
    "wrapped-drug-name-mar",
    [
      [
        title("Medication Administrations"),
        p("Patient: Alberic Townsend", "Admission Date: 12/12/2026 Discharge Date: 12/14/2026"),
        t(
          ["Medication", "Given", "Dose"],
          [
            "piperacillin-tazobactam\n(ZOSYN) in dextrose\n50 mL IVPB",
            "12/12/2026 2215\n12/13/2026 0420",
            "4.5 g",
          ],
          ["potassium chloride\nextended release tablet", "12/13/2026 0805", "40 mEq"],
          ["insulin regular\ninjection", "12/13/2026 1150", "6 units"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        "piperacillin and tazobactam": "4.5 g|2026-12-12T22:15 2026-12-13T04:20",
        "potassium chloride": "40 mEq|2026-12-13T08:05",
        "insulin regular": "6 units|2026-12-13T11:50",
      },
    },
  ],

  [
    "spanish-dosis-dadas",
    [
      [
        title("Medicamentos administrados en el hospital"),
        p("Paciente: Anselmo Villaseñor", "Fecha de ingreso: 12/08/2026", "Fecha de alta: 12/10/2026"),
        t(
          ["Fecha", "Medicamento", "Dosis", "Horas"],
          ["12/08/2026", "Cefazolina IV", "1 g", "14:00\n22:00"],
          ["12/09/2026", "Cefazolina IV", "1 g", "06:00"],
          ["12/09/2026", "Morfina IV", "2 mg", "03:25\n11:40"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        cefazolin: "1 g|2026-12-08T14:00 2026-12-08T22:00 2026-12-09T06:00",
        cefazolina: "1 g|2026-12-08T14:00 2026-12-08T22:00 2026-12-09T06:00",
        morphine: "2 mg|2026-12-09T03:25 2026-12-09T11:40",
        morfina: "2 mg|2026-12-09T03:25 2026-12-09T11:40",
      },
    },
  ],

  [
    "nebs-by-shift",
    [
      [
        title("Respiratory Treatments Given"),
        p("Patient: Clematis Ware", "Admission Date: 12/20/2026"),
        t(
          ["Treatment", "Date", "Night", "Day", "Evening"],
          ["Albuterol 2.5 mg neb", "12/21/2026", "0350", "0925\n1340", "1955"],
          ["Ipratropium-albuterol 3 mL neb", "12/22/2026", "", "0800", "2010"],
          ["Albuterol 2.5 mg neb", "12/22/2026", "0125", "", ""],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        albuterol:
          "2.5 mg|2026-12-21T03:50 2026-12-21T09:25 2026-12-21T13:40 2026-12-21T19:55 2026-12-22T01:25",
        "ipratropium and albuterol": "3 mL|2026-12-22T08:00 2026-12-22T20:10",
      },
    },
  ],

  [
    "day-heads-short-tables",
    [
      [
        title("Doses Given Day by Day"),
        p("Patient: Oswin Laverick", "Admission Date: 12/15/2026 Discharge Date: 12/17/2026"),
        h("Tuesday 12/15/2026"),
        t(["Time", "Medicine", "Dose"], ["11:50 PM", "Vancomycin IV", "1.25 g"]),
        h("Wednesday 12/16/2026"),
        t(
          ["Time", "Medicine", "Dose"],
          ["12:20 AM", "Meropenem IV", "1 g"],
          ["8:15 AM", "Meropenem IV", "1 g"],
          ["12:05 PM", "Vancomycin IV", "1 g"],
        ),
        h("Thursday 12/17/2026"),
        t(["Time", "Medicine", "Dose"], ["12:10 AM", "Vancomycin IV", "1 g"]),
      ],
    ],
    [],
    "",
    {
      g: {
        vancomycin: [
          "1.25 g|2026-12-15T23:50",
          "1 g|2026-12-16T12:05 2026-12-17T00:10",
          "1 g|2026-12-16T12:05",
          "1 g|2026-12-17T00:10",
        ],
        meropenem: "1 g|2026-12-16T00:20 2026-12-16T08:15",
      },
    },
  ],

  [
    "ordered-given-columns",
    [
      [
        title("Medication Administration Record"),
        p("Patient: Zenobia Clitheroe", "Admission Date: 12/21/2026"),
        t(
          ["Medication", "Ordered dose", "Dose given", "Scheduled", "Given at"],
          ["Hydromorphone IV", "1 mg", "0.5 mg", "", "12/21/2026 1622"],
          ["Metoprolol tartrate PO", "25 mg", "12.5 mg", "12/21/2026 2100", "12/21/2026 2134"],
          ["Lorazepam PO", "1 mg", "", "12/21/2026 2200", ""],
        ),
      ],
    ],
    [],
    "",
    { g: { hydromorphone: "0.5 mg|2026-12-21T16:22", "metoprolol tartrate": "12.5 mg|2026-12-21T21:34" } },
  ],

  [
    "mar-runs-over-page",
    [
      [
        title("Medication Administration Record"),
        p("Admission Date: 12/18/2026 Discharge Date: 12/20/2026"),
        t(
          ["Medication", "Dose", "Given"],
          ["Clindamycin IV", "600 mg", "12/18/2026 1400\n12/18/2026 2205"],
          ["Morphine IV", "4 mg", "12/18/2026 1415"],
        ),
      ],
      [
        more(
          ["Medication", "Dose", "Given"],
          ["Clindamycin IV", "600 mg", "12/19/2026 0555"],
          ["Pantoprazole IV", "40 mg", "12/19/2026 0600\n12/20/2026 0610"],
        ),
      ],
    ],
    ["Patient: Leontine Gage MRN 3308154"],
    "End of page",
    {
      g: {
        clindamycin: "600 mg|2026-12-18T14:00 2026-12-18T22:05 2026-12-19T05:55",
        morphine: "4 mg|2026-12-18T14:15",
        pantoprazole: "40 mg|2026-12-19T06:00 2026-12-20T06:10",
      },
    },
  ],

  [
    "reason-and-effect",
    [
      [
        title("As-Needed Medicines Given"),
        p("Patient: Hildebrand Moss", "Admission Date: 12/16/2026 Discharge Date: 12/19/2026"),
        t(
          ["Medicine and dose", "Given", "Reason", "Checked again"],
          ["Hydroxyzine 25 mg PO", "12/17/2026 10:20 PM", "Itching", "12/17/2026 11:15 PM"],
          [
            "Tramadol 50 mg PO",
            "12/17/2026 6:40 AM\n12/18/2026 7:05 AM",
            "Back pain",
            "12/17/2026 7:40 AM\n12/18/2026 8:00 AM",
          ],
          ["Bisacodyl 10 mg PR", "12/18/2026 1:00 PM", "No stool\nfor 3 days", "12/18/2026 4:30 PM"],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        hydroxyzine: "25 mg|2026-12-17T22:20",
        tramadol: "50 mg|2026-12-17T06:40 2026-12-18T07:05",
        bisacodyl: "10 mg|2026-12-18T13:00",
      },
    },
  ],

  [
    "infusion-start-stop-short",
    [
      [
        title("Infusion Visit Summary"),
        p("Patient: Ottilie Brandreth", "Visit Date: 12/14/2026"),
        h("Given today"),
        t(
          ["Medicine", "Dose", "On", "Off"],
          ["Dexamethasone", "10 mg", "8:50 AM", "9:05 AM"],
          ["Famotidine", "20 mg", "9:05 AM", "9:20 AM"],
          ["Magnesium sulfate", "2 g", "9:25 AM", "10:25 AM"],
        ),
        h("Take at home"),
        t(
          ["Medicine", "Dose", "Tablets", "When"],
          ["Prochlorperazine", "10 mg", "1 tablet", "Every 6 hours if sick"],
          ["Dexamethasone", "4 mg", "2 tablets", "Mornings of 12/15 and 12/16"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        prochlorperazine: "10 mg|1 tablet Every 6 hours if sick",
        dexamethasone: "4 mg|2 tablets Mornings of 12/15 and 12/16",
      },
      g: {
        dexamethasone: "10 mg|2026-12-14T08:50",
        famotidine: "20 mg|2026-12-14T09:05",
        "magnesium sulfate": "2 g|2026-12-14T09:25",
      },
    },
  ],

  [
    "medicines-across-times-down",
    [
      [
        title("Medicines Given After Surgery"),
        p("Patient: Everard Nuttall", "Surgery Date: 12/09/2026 Discharge Date: 12/10/2026"),
        t(
          ["Date and time", "Acetaminophen", "Oxycodone", "Ondansetron"],
          ["12/09/2026 2:30 PM", "1000 mg", "", "4 mg"],
          ["12/09/2026 5:45 PM", "", "5 mg", ""],
          ["12/09/2026 8:30 PM", "1000 mg", "10 mg", ""],
          ["12/10/2026 6:10 AM", "1000 mg", "5 mg", ""],
        ),
      ],
    ],
    [],
    "",
    {
      g: {
        acetaminophen: "1000 mg|2026-12-09T14:30 2026-12-09T20:30 2026-12-10T06:10",
        oxycodone: [
          "5 mg|2026-12-09T17:45 2026-12-10T06:10",
          "10 mg|2026-12-09T20:30",
          "5 mg|2026-12-09T17:45",
          "5 mg|2026-12-10T06:10",
        ],
        ondansetron: "4 mg|2026-12-09T14:30",
      },
    },
  ],
];
