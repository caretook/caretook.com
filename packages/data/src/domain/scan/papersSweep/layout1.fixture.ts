import type { SweepPaper } from "./sweep";

import { h, more, p, t, title } from "../papers.fixture";

// Papers whose cells a tilt, a centred column or rows read as one line may lose, move or join: mostly lists for home.
export const papers = (): SweepPaper[] => [
  [
    "units-own-column",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Corisanda Whitmarsh", "Admission Date: 12/15/2026", "Discharge Date: 12/18/2026"),
        h("Your insulin"),
        t(
          ["Insulin", "Units", "Time of day", "Site"],
          ["Insulin glargine", "34", "Bedtime", "Belly"],
          ["Insulin aspart", "9", "Before breakfast", "Belly"],
          ["Insulin aspart", "11", "Before supper", "Belly"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "insulin glargine": ["|34 units bedtime", "34 units|bedtime"],
        "insulin aspart": [
          "|9 units before breakfast",
          "9 units|before breakfast",
          "|11 units before supper",
          "11 units|before supper",
          "|9 units before breakfast 11 units before supper",
        ],
      },
    },
  ],

  [
    "tablets-count-column",
    [
      [
        title("Discharge Medication List"),
        p("Name: Evariste Colm", "Admitted: 12/11/2026 Discharged: 12/16/2026"),
        t(
          ["Medicine", "Strength", "Tablets", "Times a day"],
          ["Hydralazine", "25 mg", "2", "3"],
          ["Metoprolol tartrate", "50 mg", "1", "2"],
          ["Torsemide", "20 mg", "3", "1"],
          ["Isosorbide mononitrate", "30 mg", "1", "1"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        hydralazine: ["25 mg|2 tablets 3 times a day"],
        "metoprolol tartrate": ["50 mg|1 tablet 2 times a day", "50 mg|1 tablets 2 times a day"],
        torsemide: ["20 mg|3 tablets 1 times a day", "20 mg|3 tablets 1 time a day"],
        "isosorbide mononitrate": ["30 mg|1 tablets 1 times a day", "30 mg|1 tablet 1 time a day"],
      },
    },
  ],

  [
    "puffs-and-sprays",
    [
      [
        title("Visit Summary"),
        p("Patient: Linnea Aldous", "Visit Date: 12/08/2026", "Saltmarsh Lung Clinic"),
        h("Inhalers and sprays"),
        t(
          ["Device", "Strength", "Puffs", "When", "Rinse mouth?"],
          ["Budesonide-formoterol", "160-4.5 mcg", "2 puffs", "Morning and night", "Yes"],
          ["Albuterol", "90 mcg", "1 puff", "Only if wheezing, every 6 hours", "No"],
          ["Fluticasone nasal", "50 mcg", "2 sprays", "Morning", "No"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "budesonide and formoterol": [
          "160-4.5 mcg|2 puffs Morning and night",
          "160/4.5 mcg|2 puffs Morning and night",
        ],
        albuterol: "90 mcg|1 puff Only if wheezing, every 6 hours",
        fluticasone: "50 mcg|2 sprays Morning",
      },
    },
  ],

  [
    "ml-column-child",
    [
      [
        title("Discharge Instructions"),
        p("Child: Ferris Underhay, 3 years", "Admission Date: 12/19/2026", "Discharge Date: 12/21/2026"),
        h("Medicines at home"),
        t(
          ["Medicine", "Bottle says", "Give", "How often", "Until"],
          ["Cephalexin", "250 mg/5 mL", "4 mL", "3 times a day", "12/28/2026"],
          ["Ibuprofen", "100 mg/5 mL", "7 mL", "Every 6 hours if hot or sore", ""],
          ["Cetirizine", "1 mg/mL", "2.5 mL", "Bedtime", ""],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        cephalexin: [
          "250 mg/5 mL|4 mL 3 times a day 12/28/2026",
          "250 mg/5 mL|4 mL 3 times a day until 12/28/2026",
          "250 mg/5 mL|Give 4 mL 3 times a day until 12/28/2026",
        ],
        ibuprofen: [
          "100 mg/5 mL|7 mL Every 6 hours if hot or sore",
          "100 mg/5 mL|Give 7 mL Every 6 hours if hot or sore",
        ],
        cetirizine: ["1 mg/mL|2.5 mL Bedtime", "1 mg/mL|Give 2.5 mL bedtime"],
      },
    },
  ],

  [
    "wrapped-names-three-lines",
    [
      [
        title("Medication List at Discharge"),
        p("Patient: Sunniva Pryce", "Admit Date: 12/12/2026 Discharge Date: 12/17/2026"),
        t(
          ["Medication name", "Dose", "Directions"],
          ["sacubitril-valsartan\n(Entresto)\noral tablet", "49-51 mg", "1 tablet by mouth\ntwice daily"],
          [
            "metoprolol succinate\n(Toprol XL)\nextended release tablet",
            "25 mg",
            "1 tablet by mouth\nonce daily\nat bedtime",
          ],
          ["spironolactone\n(Aldactone)", "25 mg", "one-half tablet by mouth\nonce daily"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        "sacubitril and valsartan": [
          "49-51 mg|1 tablet by mouth twice daily",
          "49/51 mg|1 tablet by mouth twice daily",
        ],
        "metoprolol succinate": "25 mg|1 tablet by mouth once daily at bedtime",
        spironolactone: "25 mg|one-half tablet by mouth once daily",
      },
    },
  ],

  [
    "directions-wrap-four",
    [
      [
        title("Hospital Discharge Instructions"),
        p("Patient: Jocasta Merriweather", "Admitted: 12/09/2026", "Discharged: 12/12/2026"),
        h("Medicines"),
        t(
          ["Medicine", "What to do"],
          [
            "Prednisone 5 mg tablet",
            "Take 6 tablets by mouth\nevery morning for 2 days,\nthen 4 tablets for 2 days,\nthen 2 tablets for 2 days, then stop",
          ],
          ["Famotidine 20 mg tablet", "Take 1 tablet by mouth\nevery evening while you\nare on prednisone"],
          ["Doxycycline 100 mg capsule", "Take 1 capsule by mouth\nevery 12 hours for 5 days"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        prednisone:
          "5 mg|Take 6 tablets by mouth every morning for 2 days, then 4 tablets for 2 days, then 2 tablets for 2 days, then stop",
        famotidine: "20 mg|Take 1 tablet by mouth every evening while you are on prednisone",
        doxycycline: "100 mg|Take 1 capsule by mouth every 12 hours for 5 days",
      },
    },
  ],

  [
    "wide-nine-columns",
    [
      [
        title("Discharge Medication Schedule"),
        p("Pt: Rutherford Isley", "Admission Date: 12/01/2026 Discharge Date: 12/08/2026"),
        t(
          ["Medicine", "Str", "Rt", "Qty", "AM", "Noon", "PM", "HS", "For"],
          ["Glipizide", "5 mg", "PO", "1", "X", "", "X", "", "Sugar"],
          ["Gabapentin", "100 mg", "PO", "2", "X", "X", "", "X", "Nerves"],
          ["Tamsulosin", "0.4 mg", "PO", "1", "", "", "", "X", "Prostate"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        glipizide: ["5 mg|1 PO AM PM", "5 mg|PO 1 AM, PM"],
        gabapentin: ["100 mg|2 PO AM Noon HS", "100 mg|PO 2 AM, Noon, HS"],
        tamsulosin: ["0.4 mg|1 PO HS", "0.4 mg|PO 1 HS"],
      },
    },
  ],

  [
    "tables-side-by-side",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Mehitabel Stroud-Kane", "Admission Date: 12/20/2026", "Discharge Date: 12/22/2026"),
        t(
          ["TAKE THESE", "How", "STOP THESE", "Why"],
          ["Valsartan 80 mg", "1 tablet each morning", "Lisinopril 40 mg", "Cough"],
          ["Rosuvastatin 10 mg", "1 tablet each night", "Simvastatin 80 mg", "Muscle pain"],
          ["Clopidogrel 75 mg", "1 tablet each morning", "", ""],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        valsartan: "80 mg|1 tablet each morning",
        rosuvastatin: "10 mg|1 tablet each night",
        clopidogrel: "75 mg|1 tablet each morning",
      },
    },
  ],

  [
    "morning-night-side-by-side",
    [
      [
        title("Going Home Medicine Sheet"),
        p("Patient: Ulric Bramhall", "Admission Date: 12/13/2026 Discharge Date: 12/16/2026"),
        t(
          ["Morning medicines", "Amount", "Night medicines", "Amount"],
          ["Levothyroxine 50 mcg", "1 tablet", "Mirtazapine 15 mg", "1 tablet"],
          ["Bumetanide 1 mg", "2 tablets", "Pravastatin 40 mg", "1 tablet"],
          ["Amlodipine 2.5 mg", "1 tablet", "", ""],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        levothyroxine: ["50 mcg|1 tablet morning", "50 mcg|morning 1 tablet"],
        bumetanide: ["1 mg|2 tablets morning", "1 mg|morning 2 tablets"],
        amlodipine: ["2.5 mg|1 tablet morning", "2.5 mg|morning 1 tablet"],
        mirtazapine: ["15 mg|1 tablet night", "15 mg|night 1 tablet"],
        pravastatin: ["40 mg|1 tablet night", "40 mg|night 1 tablet"],
      },
    },
  ],

  [
    "last-next-short-cells",
    [
      [
        title("After Visit Summary"),
        p("Philander Boothroyd MRN: 4038817", "Admission Date: 12/18/2026 Discharge Date: 12/21/2026"),
        h("Medicines to take"),
        t(
          ["Medicine", "Take", "Last taken", "Take next"],
          ["dabigatran 150 mg capsule", "1 capsule 2 times a day", "12/21 8:30 AM", "12/21 8:30 PM"],
          ["labetalol 100 mg tablet", "2 tablets 2 times a day", "12/21 8:30 AM", "12/21 8:30 PM"],
          ["ezetimibe 10 mg tablet", "1 tablet daily", "12/20 9:15 PM", "12/21 9:00 PM"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        dabigatran: "150 mg|1 capsule 2 times a day",
        labetalol: "100 mg|2 tablets 2 times a day",
        ezetimibe: "10 mg|1 tablet daily",
      },
      g: {
        dabigatran: ["|2026-12-21T08:30", "150 mg|2026-12-21T08:30"],
        labetalol: ["|2026-12-21T08:30", "200 mg|2026-12-21T08:30"],
        ezetimibe: ["|2026-12-20T21:15", "10 mg|2026-12-20T21:15"],
      },
    },
  ],

  [
    "blanks-in-dose-column",
    [
      [
        title("Discharge Medications"),
        p("Patient: Hesper Lindgren", "Admitted: 12/04/2026", "Discharged: 12/07/2026"),
        t(
          ["Medication", "Dose", "How often", "New dose"],
          ["Carvedilol", "12.5 mg", "2 times a day", ""],
          ["Furosemide", "", "Once a day", "80 mg"],
          ["Digoxin", "0.125 mg", "Once a day", ""],
          ["Potassium chloride", "", "2 times a day", "20 mEq"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        carvedilol: "12.5 mg|2 times a day",
        furosemide: "80 mg|Once a day",
        digoxin: "0.125 mg|Once a day",
        "potassium chloride": "20 mEq|2 times a day",
      },
    },
  ],

  [
    "home-then-given-stacked",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Cosmo Trevanion", "Admission Date: 12/17/2026", "Discharge Date: 12/19/2026"),
        h("Take at home"),
        t(
          ["Medicine", "Dose", "How often"],
          ["Metronidazole", "500 mg", "Every 8 hours"],
          ["Ciprofloxacin", "500 mg", "Every 12 hours"],
        ),
        h("Already given today"),
        t(
          ["Medicine", "Dose", "Date and time"],
          ["Metronidazole", "500 mg", "12/19/2026 6:05 AM"],
          ["Ciprofloxacin", "400 mg", "12/19/2026 8:40 AM"],
        ),
      ],
    ],
    [],
    "",
    {
      h: { metronidazole: "500 mg|Every 8 hours", ciprofloxacin: "500 mg|Every 12 hours" },
      g: { metronidazole: "500 mg|2026-12-19T06:05", ciprofloxacin: "400 mg|2026-12-19T08:40" },
    },
  ],

  [
    "weekday-grid",
    [
      [
        title("Anticoagulation Visit Summary"),
        p("Patient: Ghislaine Porter", "Visit Date: 12/21/2026", "INR 2.4"),
        h("Warfarin 2 mg tablets: number of tablets each day"),
        t(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], ["2", "1", "2", "1", "2", "1", "1"]),
        h("Other medicines"),
        t(
          ["Medicine", "Strength", "Tablets", "When"],
          ["Diltiazem", "60 mg", "1 tablet", "3 times a day"],
          ["Folic acid", "1 mg", "1 tablet", "Morning"],
        ),
      ],
    ],
    [],
    "",
    { h: { diltiazem: "60 mg|1 tablet 3 times a day", "folic acid": "1 mg|1 tablet Morning" } },
  ],

  [
    "drops-by-eye",
    [
      [
        title("Visit Summary"),
        p("Patient: Anselm Whitby", "Visit Date: 12/10/2026", "Copperline Eye Physicians"),
        t(
          ["Drop", "Right eye", "Left eye"],
          ["Latanoprost 0.005%", "1 drop at bedtime", ""],
          ["Timolol 0.5%", "1 drop twice a day", "1 drop every morning"],
          ["Prednisolone 1%", "", "1 drop 4 times a day"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        latanoprost: [
          "0.005%|Right eye 1 drop at bedtime",
          "0.005%|Right eye: 1 drop at bedtime",
          "0.005%|1 drop at bedtime right eye",
        ],
        timolol: [
          "0.5%|Right eye 1 drop twice a day Left eye 1 drop every morning",
          "0.5%|Right eye: 1 drop twice a day Left eye: 1 drop every morning",
        ],
        prednisolone: [
          "1%|Left eye 1 drop 4 times a day",
          "1%|Left eye: 1 drop 4 times a day",
          "1%|1 drop 4 times a day left eye",
        ],
      },
    },
  ],

  [
    "spanish-tabletas-col",
    [
      [
        title("Instrucciones de alta"),
        p("Paciente: Eulalia Montenegro", "Fecha de ingreso: 12/16/2026", "Fecha de alta: 12/20/2026"),
        h("Medicamentos para la casa"),
        t(
          ["Medicamento", "Concentración", "Cantidad", "Cuándo"],
          ["Carvedilol", "6.25 mg", "2 tabletas", "Mañana y noche\ncon comida"],
          ["Furosemida", "40 mg", "1 tableta", "Mañana"],
          ["Insulina glargina", "100 unidades/mL", "16 unidades", "Al acostarse"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        carvedilol: "6.25 mg|2 tabletas Mañana y noche con comida",
        furosemide: "40 mg|1 tableta Mañana",
        furosemida: "40 mg|1 tableta Mañana",
        "insulin glargine": [
          "100 unidades/mL|16 unidades Al acostarse",
          "100 units/mL|16 unidades Al acostarse",
        ],
        "insulina glargina": [
          "100 unidades/mL|16 unidades Al acostarse",
          "100 units/mL|16 unidades Al acostarse",
        ],
      },
    },
  ],

  [
    "over-page-wrapped-row",
    [
      [
        title("Discharge Medications"),
        p("Admission Date: 12/05/2026 Discharge Date: 12/11/2026"),
        t(
          ["Medication", "Strength", "Directions", "Reason"],
          ["Levetiracetam", "500 mg", "1 tablet by mouth\n2 times a day", "Seizures"],
          ["Dexamethasone", "2 mg", "1 tablet by mouth\n3 times a day", "Swelling"],
        ),
      ],
      [
        more(
          ["Medication", "Strength", "Directions", "Reason"],
          ["Pantoprazole", "40 mg", "1 tablet by mouth\nbefore breakfast", "Stomach"],
          ["Senna", "8.6 mg", "2 tablets by mouth\nat bedtime", "Bowels"],
        ),
        h("Follow up"),
        p("Neurosurgery clinic 12/29/2026 2:15 PM"),
      ],
    ],
    ["Patient: Thelonius Agar"],
    "Quarry Hill Hospital 555-0166",
    {
      h: {
        levetiracetam: "500 mg|1 tablet by mouth 2 times a day",
        dexamethasone: "2 mg|1 tablet by mouth 3 times a day",
        pantoprazole: "40 mg|1 tablet by mouth before breakfast",
        senna: "8.6 mg|2 tablets by mouth at bedtime",
      },
    },
  ],

  [
    "status-between",
    [
      [
        title("Discharge Medication Reconciliation"),
        p("Patient: Mirabel Oxley", "Admit Date: 12/14/2026 Discharge Date: 12/18/2026"),
        t(
          ["Medication", "Status", "Dose", "Schedule"],
          ["Allopurinol", "Same", "100 mg", "Daily"],
          ["Colchicine", "Stop", "0.6 mg", "Daily"],
          ["Losartan", "Lower", "25 mg", "Daily"],
          ["Meloxicam", "Stop", "15 mg", "Daily"],
          ["Prednisone", "New", "10 mg", "Every morning for 5 days"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        allopurinol: "100 mg|Daily",
        losartan: "25 mg|Daily",
        prednisone: "10 mg|Every morning for 5 days",
      },
    },
  ],

  [
    "two-strengths-one-name",
    [
      [
        title("Clinic Visit Summary"),
        p("Patient: Crispin Yardley", "Visit Date: 12/15/2026"),
        h("Your current medications"),
        t(
          ["Medicine", "Tablet", "Morning", "Evening"],
          ["Lamotrigine", "100 mg", "1 tablet", "1 tablet"],
          ["", "25 mg", "", "2 tablets"],
          ["Topiramate", "50 mg", "1 tablet", "2 tablets"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        lamotrigine: [
          "100 mg|Morning 1 tablet Evening 1 tablet",
          "100 mg|Morning: 1 tablet Evening: 1 tablet",
          "100 mg|1 tablet morning 1 tablet evening",
          "25 mg|Evening 2 tablets",
          "25 mg|Evening: 2 tablets",
          "25 mg|2 tablets evening",
        ],
        topiramate: [
          "50 mg|Morning 1 tablet Evening 2 tablets",
          "50 mg|Morning: 1 tablet Evening: 2 tablets",
          "50 mg|1 tablet morning 2 tablets evening",
        ],
      },
    },
  ],

  [
    "reason-refills-wrapped",
    [
      [
        title("Prescriptions From Today's Visit"),
        p("Patient: Oriel Haversham", "Visit Date: 12/22/2026", "Dunmere Urgent Care"),
        t(
          ["Prescription", "How much", "How often", "How long", "Refills"],
          ["Cefdinir\n300 mg capsule", "1 capsule", "Every 12 hours", "10 days", "0"],
          ["Benzonatate\n200 mg capsule", "1 capsule", "3 times a day\nif coughing", "7 days", "1"],
          ["Prednisone\n20 mg tablet", "2 tablets", "Every morning\nwith food", "5 days", "0"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        cefdinir: ["300 mg|1 capsule Every 12 hours 10 days", "300 mg|1 capsule Every 12 hours for 10 days"],
        benzonatate: [
          "200 mg|1 capsule 3 times a day if coughing 7 days",
          "200 mg|1 capsule 3 times a day if coughing for 7 days",
        ],
        prednisone: [
          "20 mg|2 tablets Every morning with food 5 days",
          "20 mg|2 tablets Every morning with food for 5 days",
        ],
      },
    },
  ],

  [
    "left-column-doses-later-start",
    [
      [
        title("Discharge Instructions"),
        p("Patient: Lazarus Penhallow", "Admission Date: 12/18/2026", "Discharge Date: 12/23/2026"),
        h("Medicine plan"),
        t(
          ["Dose", "Medicine", "Directions", "Start"],
          ["5 mg", "Apixaban", "1 tablet twice a day", "Today"],
          ["20 mg", "Lisinopril", "1 tablet daily", "1/6/2027"],
          ["40 mg", "Atorvastatin", "1 tablet at bedtime", "Today"],
        ),
      ],
    ],
    [],
    "",
    {
      h: {
        apixaban: [
          "5 mg|1 tablet twice a day",
          "5 mg|1 tablet twice a day start today",
          "5 mg|1 tablet twice a day today",
        ],
        atorvastatin: [
          "40 mg|1 tablet at bedtime",
          "40 mg|1 tablet at bedtime start today",
          "40 mg|1 tablet at bedtime today",
        ],
      },
    },
  ],
];
