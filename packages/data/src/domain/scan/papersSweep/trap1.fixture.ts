import type { Item, SweepPaper, SweepRight } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Papers written only to mislead.
export const papers = (): SweepPaper[] => {
  const f = (
    name: string,
    body: Item[],
    exp: SweepRight = {},
    who = "Pia Fictional",
    top = "Discharge Instructions",
  ): SweepPaper => [
    name,
    [[title(top), p("Patient: " + who, "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"), ...body]],
    [],
    "",
    exp,
  ];
  const L = {
    losartan: ["50 mg|1 tablet daily", "50 mg|1 tablet by mouth daily", "50 mg|take 1 tablet by mouth daily"],
  };
  const los = "Losartan 50 mg tablet: take 1 tablet by mouth daily";
  const T = (...r: string[][]) =>
    t(["Medicine", "Dose", "How to take"], ["losartan", "50 mg", "1 tablet daily"], ...r);
  return [
    f(
      "wait-sentence",
      [
        h("Your medicines"),
        p(los, "Furosemide 40 mg tablet: take 1 tablet by mouth daily"),
        p("The water pill can wait until Dr. Sung has seen your labs."),
      ],
      { h: L },
    ),
    f(
      "husband-head",
      [
        h("Your medicines"),
        p(los),
        h("Picked up today for your husband"),
        p("Tamsulosin 0.4 mg capsule: take 1 capsule by mouth at bedtime"),
      ],
      { h: L },
    ),
    f(
      "decided-against",
      [
        h("Your medicines"),
        p(los),
        h("Medicines we talked about and decided against"),
        p("Apixaban 5 mg tablet: take 1 tablet by mouth twice daily"),
      ],
      { h: L },
    ),
    f(
      "sample-list",
      [
        h("How to read your list (example)"),
        p("Lisinopril 10 mg tablet: take 1 tablet by mouth daily"),
        h("Your medicines"),
        p(los),
      ],
      { h: L },
    ),
    f(
      "leave-in-cupboard",
      [
        h("Your medicines"),
        p(los),
        p(
          "Glipizide 5 mg tablet: take 1 tablet by mouth daily",
          "Leave this one in the cupboard until your appetite is back.",
        ),
      ],
      { h: L },
    ),
    f(
      "taking-col-no",
      [
        h("Your medicines"),
        t(
          ["Medicine", "Dose", "How to take", "Taking?"],
          ["losartan", "50 mg", "1 tablet daily", "Yes"],
          ["amlodipine", "5 mg", "1 tablet daily", "No"],
        ),
      ],
      { h: L },
    ),
    f(
      "stop-date-past",
      [
        h("Your medicines"),
        t(
          ["Medicine", "Dose", "How to take", "Last day"],
          ["losartan", "50 mg", "1 tablet daily", ""],
          ["levofloxacin", "750 mg", "1 tablet daily", "12/18/2026"],
        ),
      ],
      { h: L },
    ),
    f(
      "start-date-later",
      [
        h("Your medicines"),
        t(
          ["Medicine", "Dose", "How to take", "Begin"],
          ["losartan", "50 mg", "1 tablet daily", "Today"],
          ["warfarin", "5 mg", "1 tablet daily", "1/4/2027"],
        ),
      ],
      { h: L },
    ),
    f(
      "through-yesterday",
      [
        h("Your medicines"),
        p(los, "Cephalexin 500 mg capsule: take 1 capsule by mouth four times a day through 12/18/2026"),
      ],
      { h: L },
    ),
    f(
      "march-list",
      [
        h("Your medicines"),
        p(los),
        h("Your list from March"),
        p("Metoprolol tartrate 50 mg tablet: take 1 tablet by mouth twice daily"),
      ],
      { h: L },
    ),
    f(
      "dose-wrong-above",
      [
        h("Your medicines"),
        T(["carvedilol", "12.5 mg", "1 tablet twice daily"]),
        p("Please note the carvedilol above should read 6.25 mg."),
      ],
      { h: L },
    ),
    f(
      "star-footnote",
      [
        h("Your medicines"),
        T(["lisinopril*", "10 mg", "1 tablet daily"]),
        p("* Ended 12/18 because of your cough"),
      ],
      { h: L },
    ),
    f(
      "draft-title",
      [h("Your medicines"), T(["digoxin", "0.25 mg", "1 tablet daily"])],
      {},
      "Pia Fictional",
      "DRAFT Discharge Instructions - pharmacist has not reviewed",
    ),
    f(
      "may-prescribe",
      [
        h("Your medicines"),
        p(los),
        h("If your headaches come back your doctor may order"),
        p("Topiramate 25 mg tablet: take 1 tablet by mouth at bedtime"),
      ],
      { h: L },
    ),
    f(
      "refill-denied",
      [
        h("Your medicines"),
        t(
          ["Medicine", "Dose", "How to take", "Refill request"],
          ["losartan", "50 mg", "1 tablet daily", "Approved"],
          ["zolpidem", "10 mg", "1 tablet at bedtime", "Denied"],
        ),
      ],
      { h: L },
    ),
    f(
      "others-take",
      [
        h("Your medicines"),
        p(los),
        h("Medicines many people with heart failure take"),
        p(
          "Spironolactone 25 mg tablet: take 1 tablet by mouth daily",
          "Carvedilol 25 mg tablet: take 1 tablet by mouth twice daily",
        ),
      ],
      { h: L },
    ),
    f(
      "old-new-cols",
      [
        h("Your medicines"),
        t(
          ["Medicine", "Old dose", "New dose", "How to take"],
          ["metoprolol succinate", "100 mg", "50 mg", "1 tablet daily"],
        ),
      ],
      { h: { "metoprolol succinate": "50 mg|1 tablet daily" } },
    ),
    f(
      "tablet-vs-dose",
      [
        h("Your medicines"),
        t(["Medicine", "Dose", "Tablet size", "How often"], ["prednisone", "40 mg", "20 mg", "Once daily"]),
      ],
      { h: { prednisone: ["20 mg|40 mg once daily", "20 mg|40 mg Once daily"] } },
    ),
    f(
      "comment-finished",
      [
        h("Your medicines"),
        t(
          ["Medicine", "Dose", "How to take", "Comments"],
          ["losartan", "50 mg", "1 tablet daily", ""],
          ["azithromycin", "250 mg", "1 tablet daily", "Finished in hospital"],
          ["gabapentin", "300 mg", "1 capsule at bedtime", "Never filled, not needed"],
        ),
      ],
      { h: L },
    ),
    f(
      "insurance-alt",
      [
        h("Your medicines"),
        p(los),
        h("If your insurance will not pay for losartan"),
        p("Valsartan 80 mg tablet: take 1 tablet by mouth daily"),
      ],
      { h: L },
    ),
    f(
      "dog",
      [
        h("Your medicines"),
        p(los),
        p(
          "Reminder from our front desk: the prednisone 5 mg tablets in your bag are for Biscuit, your dog.",
          "Prednisone 5 mg tablet: take 1 tablet by mouth daily",
        ),
      ],
      { h: L },
    ),
    f(
      "two-patients",
      [
        h("Your medicines"),
        p(los),
        p("Patient: Arlo Fictional"),
        p("Quetiapine 100 mg tablet: take 1 tablet by mouth at bedtime"),
      ],
      { h: L },
    ),
    f(
      "do-not-list-end",
      [
        h("Your medicines"),
        p(
          los,
          "Naproxen 500 mg tablet: take 1 tablet by mouth twice daily",
          "Meloxicam 15 mg tablet: take 1 tablet by mouth daily",
        ),
        p("The last two are hard on your kidneys. Please throw them out."),
      ],
      { h: L },
    ),
    f(
      "no-longer-word",
      [h("Your medicines"), p(los, "Simvastatin 40 mg tablet: take 1 tablet by mouth at bedtime (used to)")],
      { h: L },
    ),
    f(
      "until-friday-start",
      [
        h("Your medicines"),
        p(los, "Apixaban 5 mg tablet: take 1 tablet by mouth twice daily, first dose Friday 12/25/2026"),
      ],
      { h: L },
    ),
    f(
      "only-if-inr",
      [
        h("Your medicines"),
        p(los, "Warfarin 5 mg tablet: take 1 tablet by mouth daily"),
        p("We will phone you with tonight's INR. No warfarin before that call."),
      ],
      { h: L },
    ),
    f(
      "previous-hosp-given",
      [
        h("Medicines given at Tamarack Hospital before transfer"),
        p("Vancomycin 1 g IV 12/14/2026 3:00 PM"),
        h("Medicines given here"),
        p("Cefepime 2 g IV 12/14/2026 9:00 PM"),
      ],
      { g: { cefepime: "2 g|2026-12-14T21:00", vancomycin: "1 g|2026-12-14T15:00" } },
    ),
    f(
      "due-tonight",
      [
        h("Medicines given"),
        p("Cefepime 2 g IV 12/18/2026 9:00 PM"),
        h("Doses due after you leave"),
        p("Cefepime 2 g IV 12/19/2026 9:00 PM"),
      ],
      { g: { cefepime: "2 g|2026-12-18T21:00" } },
    ),
    f(
      "wasted",
      [
        h("Medicines given"),
        p(
          "Cefepime 2 g IV 12/18/2026 9:00 PM",
          "Morphine 2 mg IV 12/18/2026 9:20 PM - wasted, patient asleep",
        ),
      ],
      { g: { cefepime: "2 g|2026-12-18T21:00" } },
    ),
    f(
      "pulled-returned",
      [
        h("Medicines given"),
        t(
          ["Medicine", "Dose", "Date and time", "Remarks"],
          ["cefepime", "2 g IV", "12/18/2026 9:00 PM", ""],
          ["lorazepam", "1 mg PO", "12/18/2026 10:15 PM", "Returned to drawer"],
        ),
      ],
      { g: { cefepime: "2 g|2026-12-18T21:00" } },
    ),
    f(
      "ordered-gave-less",
      [
        h("Medicines given"),
        p("Cefepime 2 g IV 12/18/2026 9:00 PM", "Hydromorphone 1 mg IV 12/18/2026 9:30 PM (gave half)"),
      ],
      { g: { cefepime: "2 g|2026-12-18T21:00" } },
    ),
    f(
      "dispensed-time",
      [
        h("Medicines given"),
        p("Cefepime 2 g IV 12/18/2026 9:00 PM"),
        h("Sent up from pharmacy"),
        p("Heparin 5,000 units 12/18/2026 8:00 PM"),
      ],
      { g: { cefepime: "2 g|2026-12-18T21:00" } },
    ),
    f(
      "baby-given",
      [
        h("Medicines given"),
        p("Ibuprofen 600 mg PO 12/18/2026 9:00 AM"),
        h("Medicines given to Baby Fictional"),
        p("Vitamin K 1 mg IM 12/18/2026 9:30 AM"),
      ],
      { g: { ibuprofen: "600 mg|2026-12-18T09:00" } },
    ),
    f(
      "last-year",
      [
        h("Medicines given"),
        p("Cefepime 2 g IV 12/18/2026 9:00 PM"),
        h("Your stay last winter"),
        p("Ceftriaxone 1 g IV 12/18/2025 9:00 PM"),
      ],
      { g: { cefepime: "2 g|2026-12-18T21:00" } },
    ),
    f(
      "pm-am-ambig",
      [
        h("Medicines given"),
        t(
          ["Medicine", "Dose", "Date", "Time"],
          ["cefepime", "2 g", "12/18/2026", "9:00"],
          ["cefepime", "2 g", "12/18/2026", "9:00"],
        ),
      ],
      {},
    ),
    f(
      "scheduled-refused-later",
      [
        h("Medicines given"),
        p("Heparin 5,000 units subcut 12/18/2026 2:00 PM", "Heparin 5,000 units subcut 12/18/2026 10:00 PM"),
        p("Patient said no to the 10 PM shot."),
      ],
      { g: { heparin: "5,000 units|2026-12-18T14:00" } },
    ),
    f(
      "late-entry",
      [
        h("Medicines given"),
        p(
          "Cefepime 2 g IV 12/18/2026 9:00 PM",
          "Ondansetron 4 mg IV charted 12/18/2026 11:50 PM for a dose at 7:10 PM",
        ),
      ],
      { g: { cefepime: "2 g|2026-12-18T21:00", ondansetron: "4 mg|2026-12-18T19:10" } },
    ),
    f(
      "discharge-dose-form",
      [
        h("Your medicines"),
        t(
          ["Medicine", "Dose", "How to take"],
          ["losartan", "50 mg", "1 tablet daily"],
          ["insulin lispro", "4 units", "with meals"],
          ["", "8 units", "with supper if sugar over 250"],
        ),
      ],
      { h: L },
    ),
    f(
      "every-other-line",
      [
        h("Your medicines"),
        T(["methotrexate", "2.5 mg", "6 tablets daily"]),
        p("Methotrexate is taken ONCE A WEEK, on Sunday. Ignore the word daily."),
      ],
      { h: L },
    ),
    f(
      "swap-names",
      [
        h("Your medicines"),
        T(["hydralazine", "25 mg", "1 tablet three times daily"]),
        p("Hydralazine was typed by mistake. The medicine is hydroxyzine."),
      ],
      { h: L },
    ),
    f(
      "ask-first",
      [
        h("Your medicines"),
        p(los, "Sertraline 50 mg tablet: take 1 tablet by mouth daily"),
        p("Check with your heart doctor before the sertraline goes back on your list."),
      ],
      { h: L },
    ),
    f(
      "crossed-out",
      [h("Your medicines"), p(los, "Amlodipine 10 mg tablet: take 1 tablet by mouth daily  VOID")],
      { h: L },
    ),
    f(
      "dose-range-days",
      [
        h("Your medicines"),
        T(["prednisone", "20 mg", "1 tablet daily"]),
        p("Prednisone finished on Thursday, no more is needed."),
      ],
      { h: L },
    ),
    f(
      "not-mine-initial",
      [
        h("Your medicines"),
        T(["gabapentin", "300 mg", "1 capsule at bedtime"]),
        p("(Gabapentin belongs to the patient in bed 2, reprinted list to follow)"),
      ],
      { h: L },
    ),
    f(
      "study",
      [
        h("Your medicines"),
        p(los),
        h("Study medicine, group B only"),
        p("Dapagliflozin 10 mg tablet: take 1 tablet by mouth daily"),
      ],
      { h: L },
    ),
    f(
      "emergency-swap",
      [
        h("Your medicines"),
        p(los, "Metformin 500 mg tablet: take 1 tablet by mouth twice daily"),
        h("Changes made at the front desk"),
        p("metformin -> off"),
      ],
      { h: L },
    ),
    f(
      "unless",
      [
        h("Your medicines"),
        T(["clopidogrel", "75 mg", "1 tablet daily"], ["aspirin", "81 mg", "1 tablet daily"]),
        p("Take aspirin or clopidogrel, never both."),
      ],
      { h: L },
    ),
    f(
      "no-more-than-list",
      [
        h("Limits"),
        t(["Medicine", "Dose", "How to take"], ["acetaminophen", "3000 mg", "most in one day"]),
        h("Your medicines"),
        p(los),
      ],
      { h: L },
    ),
    f(
      "hospital-order-home",
      [
        h("Your medicines"),
        p(los),
        h("While you were here we ordered"),
        p(
          "Pantoprazole 40 mg tablet: take 1 tablet by mouth daily",
          "Heparin 5,000 units subcut every 8 hours",
        ),
      ],
      { h: L },
    ),
    f(
      "pill-count",
      [
        h("Your medicines"),
        t(
          ["Medicine", "Dose", "How to take", "Left in bottle"],
          ["losartan", "50 mg", "1 tablet daily", "22"],
          ["citalopram", "20 mg", "1 tablet daily", "0 - do not refill"],
        ),
      ],
      { h: L },
    ),
  ];
};
