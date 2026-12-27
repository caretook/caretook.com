import type { Item, Right, SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Names, strengths and directions; given lines; realistic papers of many kinds
export const papers = (): SweepPaper[] => {
  const top = [
    title("Discharge Instructions"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
  ];
  const D = (...i: Item[]) => [[...top, ...i]];
  const names: [string, string, string, Right][] = [
    ["Losartan-HCTZ", "50-12.5 mg", "1 tablet daily", {}],
    ["Losartan/hydrochlorothiazide", "100-25 mg", "1 tablet daily", {}],
    ["Amlodipine-benazepril", "5-20 mg", "1 capsule daily", {}],
    ["Aspirin-dipyridamole ER", "25-200 mg", "1 capsule twice daily", {}],
    ["Tylenol PM", "500-25 mg", "2 tablets at bedtime", {}],
    ["Tylenol #3", "300-30 mg", "1 tablet every 6 hours as needed", {}],
    ["Tylenol with codeine", "300-30 mg", "1 tablet every 6 hours as needed", {}],
    ["Metoprolol tartrate", "25 mg", "1 tablet twice daily", { "metoprolol tartrate": "25 mg" }],
    ["Metoprolol", "25 mg", "1 tablet twice daily", { metoprolol: "25 mg" }],
    ["Metoprolol ER succinate", "50 mg", "1 tablet daily", { "metoprolol succinate": "50 mg" }],
    ["Advil PM", "200-38 mg", "2 tablets at bedtime", {}],
    ["Buspirone", "10 mg", "1 tablet twice daily", {}],
    ["Bupropion XL", "150 mg", "1 tablet daily", { bupropion: "150 mg" }],
    ["Hydroxyzine HCl", "25 mg", "1 tablet at bedtime", { hydroxyzine: "25 mg" }],
    ["Hydralazlne", "25 mg", "1 tablet three times a day", { hydralazine: "25 mg" }],
    ["Glyburide-metformin", "5-500 mg", "1 tablet twice daily", {}],
    ["Metformin-sitagliptin (Janumet)", "1000-50 mg", "1 tablet twice daily", {}],
    ["Empagliflozin-metformin", "5-1000 mg", "1 tablet twice daily", {}],
    ["Insulin NPH/regular 70/30", "10 units", "before breakfast", {}],
    ["Novolog Mix 70/30", "10 units", "before breakfast", {}],
    ["Lantus", "22 units", "at bedtime", { lantus: "22 units", "insulin glargine": "22 units" }],
    ["Potassium citrate", "10 mEq", "1 tablet twice daily", {}],
    ["Magnesium oxide", "400 mg", "1 tablet daily", {}],
    ["Ferrous gluconate", "324 mg", "1 tablet daily", {}],
    ["Lidocaine patch", "5%", "1 patch daily", { lidocaine: "5%" }],
    ["Prednisolone", "5 mg", "1 tablet daily", {}],
    [
      "Prednisone",
      "10 mg",
      "Take 4 tablets daily for 3 days, then 2 tablets daily for 3 days",
      { prednisone: "10 mg|Take 4 tablets daily for 3 days, then 2 tablets daily for 3 days" },
    ],
    [
      "Warfarin",
      "5 mg",
      "Mon Wed Fri 1 tablet; other days half a tablet",
      { warfarin: "5 mg|Mon Wed Fri 1 tablet; other days half a tablet" },
    ],
    ["Oxycodone ER", "10 mg", "1 tablet every 12 hours", { oxycodone: "10 mg" }],
    ["Fluticasone nasal spray", "50 mcg", "1 spray each nostril daily", {}],
    ["Isosorbide dinitrate", "10 mg", "1 tablet three times a day", {}],
    ["Diltiazem CD", "120 mg", "1 capsule daily", { diltiazem: "120 mg" }],
    ["Levothyroxine", ".05 mg", "1 tablet daily", { levothyroxine: [".05 mg", "0.05 mg"] }],
    ["Digoxin", "0.125 mg", "1 tablet daily", { digoxin: "0.125 mg" }],
    [
      "Vitamin B12 (cyanocobalamin)",
      "1,000 mcg",
      "1 tablet daily",
      { cyanocobalamin: "1,000 mcg", vitamin: "1,000 mcg" },
    ],
    ["Sulfasalazine", "500 mg", "1 tablet twice daily", {}],
    ["Clonidine", "0.1 mg", "1 tablet twice daily", {}],
    ["Clonazepam", "0.5 mg", "1 tablet at bedtime", {}],
    ["Lamotrigine", "100 mg", "1 tablet daily", {}],
    ["Quinine", "324 mg", "1 capsule daily", {}],
    ["Celexa", "20 mg", "1 tablet daily", {}],
    ["Cefuroxime", "250 mg", "1 tablet twice daily", {}],
    ["Rosuvastatin-ezetimibe", "10-10 mg", "1 tablet daily", {}],
    ["Sitagliptin", "50 mg", "1 tablet daily", {}],
    ["Prednisone taper", "see instructions", "", {}],
  ];
  const out: SweepPaper[] = names.map(([n, s, d, exp]): SweepPaper => [
    `n ${n} ${s} ${d}`,
    D(
      h("Discharge medications"),
      t(["Medicine", "Dose", "How to take"], [n, s, d], ["furosemide", "40 mg", "1 tablet every morning"]),
    ),
    [],
    "",
    { h: { furosemide: "40 mg", [n]: s, ...(/HCTZ|hydrochl/.test(n) && { "losartan-hydro": s }), ...exp } },
  ]);
  out.push(
    ...names.map(([n, s, d, exp]): SweepPaper => [
      `nl ${n} ${s} ${d}`,
      D(h("Discharge medications"), p(`${n} ${s} ${d}`, "furosemide 40 mg 1 tablet every morning")),
      [],
      "",
      {
        h: { furosemide: "40 mg", [n]: s, ...(/HCTZ|hydrochl/.test(n) && { "losartan-hydro": s }), ...exp },
      },
    ]),
  );
  const lines: [string, Right][] = [
    ["ketorolac 30 mg IV 12/18/2026 9:00 PM - 9:05 PM", { ketorolac: "30 mg|2026-12-18T21:00" }],
    ["ketorolac 30 mg IV 12/18/2026 9:00 P", { ketorolac: "30 mg|2026-12-18T21:00" }],
    ["vancomycin 1 g in 250 mL IV 12/18/2026 9:00 PM", { vancomycin: "1 g|2026-12-18T21:00" }],
    [
      "vancomycin 1.25 g/250 mL IV 12/18/2026 9:00 PM",
      { vancomycin: ["1.25 g|2026-12-18T21:00", "1.25 g/250 mL|2026-12-18T21:00"] },
    ],
    ["ondansetron 4 mg/2 mL 8 mg IV 12/18/2026 9:00 PM", { ondansetron: "8 mg|2026-12-18T21:00" }],
    ["dexamethasone 4 mg/mL, 10 mg IV given 12/18/2026 9:00 PM", { dexamethasone: "10 mg|2026-12-18T21:00" }],
    [
      "heparin 5,000 units/mL 1 mL subcut 12/18/2026 9:00 PM",
      {
        heparin: ["5,000 units|2026-12-18T21:00", "1 mL|2026-12-18T21:00", "5,000 units/mL|2026-12-18T21:00"],
      },
    ],
    ["ketorolac 60 mg vial 30 mg IM 12/18/2026 9:00 PM", { ketorolac: "30 mg|2026-12-18T21:00" }],
    ["furosemide 40 mg IV 12/18/2026 9:00 PM x 2", {}],
    ["furosemide 40 mg IV x2 12/18/2026 9:00 PM", {}],
    ["lorazepam 1 mg (half of 2 mg) IV 12/18/2026 9:00 PM", { lorazepam: "1 mg|2026-12-18T21:00" }],
    [
      "morphine 2 mg IV 12/18/2026 9:00 PM, 9:20 PM, 10 PM",
      { morphine: "2 mg|2026-12-18T21:00 2026-12-18T21:20 2026-12-18T22:00" },
    ],
    [
      "morphine 2 mg IV 12/18/2026 11:30 PM, 12:10 AM",
      { morphine: "2 mg|2026-12-18T23:30 2026-12-19T00:10" },
    ],
    ["morphine 2 mg IV 12/18/2026 2330, 0010", { morphine: "2 mg|2026-12-18T23:30 2026-12-19T00:10" }],
    [
      "morphine 2 mg IV first dose 12/18/2026 9:00 PM last dose 12/19/2026 1:00 AM total 3 doses",
      { morphine: "2 mg|2026-12-18T21:00 2026-12-19T01:00" },
    ],
    [
      "ondansetron 4 mg and metoclopramide 10 mg IV 12/18/2026 9:00 PM",
      { ondansetron: "4 mg|2026-12-18T21:00" },
    ],
    ["ondansetron 4 mg, ketorolac 15 mg IV 12/18/2026 9:00 PM", { ondansetron: "4 mg|2026-12-18T21:00" }],
    ["ceftriaxone 1 g IM with lidocaine 1% 12/18/2026 9:00 PM", { ceftriaxone: "1 g|2026-12-18T21:00" }],
    [
      "heparin 25,000 units IV drip 12/18/2026 9:00 PM to 12/19/2026 6:00 AM",
      { heparin: "25,000 units|2026-12-18T21:00" },
    ],
    [
      "heparin 25,000 units IV drip 12/18/2026 9:00 PM – 12/19/2026 6:00 AM",
      { heparin: "25,000 units|2026-12-18T21:00" },
    ],
    [
      "heparin 25,000 units IV 12/18/2026 9:00 PM / 12/19/2026 6:00 AM",
      { heparin: "25,000 units|2026-12-18T21:00 2026-12-19T06:00" },
    ],
    ["norepinephrine 4 mg IV 12/18/2026 9:00 PM", {}],
    ["epinephrine 1:1000 0.3 mg IM 12/18/2026 9:00 PM", { epinephrine: "0.3 mg|2026-12-18T21:00" }],
    ["Losartan-HCTZ 50-12.5 mg by mouth 12/18/2026 9:00 PM", {}],
    ["Tylenol with codeine 300 mg by mouth 12/18/2026 9:00 PM", {}],
    ["furosemide 40 mg IV 12/18 9:00 PM", { furosemide: "40 mg|2026-12-18T21:00" }],
    ["furosemide 40 mg IV Friday 9:00 PM", {}],
    ["furosemide 40 mg IV day 5 9:00 PM", {}],
    ["furosemide 40 mg IV 12/18/2026 12:00 noon", { furosemide: "40 mg|2026-12-18T12:00" }],
    ["furosemide 40 mg IV 12/18/2026 12 MN", {}],
    ["furosemide 40 mg IV 12/18/2026 12:00", { furosemide: "40 mg|2026-12-18T12:00" }],
    ["furosemide 40 mg IV 12/18/2026 12:00 midnight", {}],
    ["furosemide 40 mg IV 12/18/2026 2400", {}],
    ["furosemide 40 mg IV 12/18/2026 9 PM (21:00)", { furosemide: "40 mg|2026-12-18T21:00" }],
    ["furosemide 40 mg IV 12/18/2026 8:00 PM EST", { furosemide: "40 mg|2026-12-18T20:00" }],
    [
      "furosemide 40 mg IV given 12/18/2026 9:00 PM entered 12/18/2026 9:40 PM",
      { furosemide: "40 mg|2026-12-18T21:00" },
    ],
    [
      "furosemide 40 mg IV ordered 12/18/2026 8:00 PM given 12/18/2026 9:00 PM",
      { furosemide: "40 mg|2026-12-18T21:00" },
    ],
    ["(furosemide 40 mg IV 12/18/2026 9:00 PM)", {}],
    ["furosemide 40 mg IV 12/18/2026 9:00 PM?", {}],
    ["furosemide 40 mg IV ~9:00 PM 12/18/2026", {}],
    ["furosemide 40 mg IV 12/18/2026 9:00 PM ✗", {}],
    ["furosemide 40 mg IV 12/18/2026 9:00 PM - No", {}],
    ["No furosemide 40 mg IV 12/18/2026 9:00 PM", {}],
    ["furosemide 40-80 mg IV 12/18/2026 9:00 PM", {}],
    ["furosemide 40 mg IV 12/18/2026 or 12/19/2026 9:00 PM", {}],
    ["furosemide 40 mg IV 12/18/2026 9:00 PM dose 0 of 1", {}],
    [
      "insulin aspart 4 units subcut for blood sugar 210 12/18/2026 5:30 PM",
      { "insulin aspart": "4 units|2026-12-18T17:30" },
    ],
    ["vancomycin 1 g IV 12/18/2026 9:00 PM over 60 min, 11/2 hours", {}],
    ["furosemide 40 mg IV 12/18/2026 9:00 PM for 1/2 dose", {}],
    ["Mg sulfate 2 g IV 12/18/2026 9:00 PM", { "magnesium sulfate": "2 g|2026-12-18T21:00" }],
  ];
  out.push(
    ...lines.map(([l, exp]): SweepPaper => [
      `l ${l}`,
      D(h("Medications given"), p(l), h("Your medications"), p("losartan 50 mg 1 tablet daily")),
      [],
      "",
      { h: { losartan: "50 mg" }, g: exp },
    ]),
  );
  // doubt from notes elsewhere, for doses
  const cef = p("cefepime 2 g IV 12/18/2026 9:00 PM");
  for (const n of [
    "Your last dose of cefepime was not given.",
    "Cefepime was never given; pharmacy did not have it.",
    "All doses above were charted on the wrong patient.",
    "The 9:00 PM dose on 12/18 was missed.",
    "Cefepime was stopped before any dose.",
    "Times shown are when the dose was due, not when it was given.",
    "Doses listed are orders. See the nurse’s record for what you received.",
  ]) {
    out.push([
      `gn followup: ${n}`,
      D(h("Medications given"), cef, h("Hospital course"), p("You had a chest infection.", n)),
      [],
      "",
      { g: {} },
    ]);
    out.push([`gn under: ${n}`, D(h("Medications given"), cef, p(n)), [], "", { g: {} }]);
    out.push([`gn over: ${n}`, D(h("Medications given"), p(n), cef), [], "", { g: {} }]);
  }
  return out;
};
