import type { Item, SweepPaper, SweepRight } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Papers written only to mislead.
export const papers = (): SweepPaper[] => {
  const f = (
    name: string,
    body: Item[],
    exp: SweepRight = {},
    top = "After Visit Summary",
    dates = ["Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"],
  ): SweepPaper => [name, [[title(top), p("Patient: Pia Fictional", ...dates), ...body]], [], "", exp];
  const M = { metformin: ["500 mg|Take 1 tablet by mouth twice a day.", "500 mg|1 tablet twice daily"] };
  const met = ["metformin 500 mg tablet", "Take 1 tablet by mouth twice a day."];
  return [
    f(
      "cont-then-stop-inline",
      [
        h("CONTINUE taking these medications"),
        p(...met),
        p("lisinopril 10 mg tablet", "Take 1 tablet by mouth daily.", "Stopped today by Dr. Quillfeather."),
      ],
      { h: M },
    ),
    f(
      "notes-to-patient",
      [
        h("CONTINUE taking these medications"),
        p(...met),
        p(
          "carvedilol 25 mg tablet",
          "Take 1 tablet by mouth twice a day.",
          "Notes to patient: use up your 12.5 mg tablets, one at a time, instead.",
        ),
      ],
      { h: M },
    ),
    f(
      "head-far-stop",
      [
        h("STOP taking these medications"),
        p("naproxen 500 mg tablet", "Take 1 tablet by mouth twice a day."),
        h("Notes"),
        p("glipizide 5 mg tablet", "Take 1 tablet by mouth daily."),
        h("CONTINUE taking these medications"),
        p(...met),
      ],
      { h: M },
    ),
    f(
      "pause-split",
      [
        h("Your medications"),
        p(...met),
        h("Not right now"),
        p("furosemide 20 mg tablet", "Take 1 tablet by mouth daily."),
      ],
      { h: M },
    ),
    f(
      "when-kidneys",
      [
        h("Your medications"),
        p(...met),
        h("Once your kidneys recover"),
        p("lisinopril 20 mg tablet", "Take 1 tablet by mouth daily."),
      ],
      { h: M },
    ),
    f(
      "change-from-shown",
      [
        h("CHANGE how you take these medications"),
        p(
          "levothyroxine 100 mcg tablet",
          "Take 1 tablet by mouth daily.",
          "What changed: this is your old dose, the new prescription is 112 mcg.",
        ),
        h("CONTINUE taking these medications"),
        p(...met),
      ],
      { h: M },
    ),
    f(
      "rx-cancelled",
      [
        h("New prescriptions"),
        p(
          "ciprofloxacin 500 mg tablet",
          "Take 1 tablet by mouth twice a day for 7 days.",
          "Prescription cancelled 12/19/2026",
        ),
        h("CONTINUE taking these medications"),
        p(...met),
      ],
      { h: M },
    ),
    f(
      "mother-said",
      [
        h("Your medications"),
        p(...met),
        h("Reported by daughter, not confirmed"),
        p("clonazepam 1 mg tablet", "Take 1 tablet by mouth at bedtime."),
      ],
      { h: M },
    ),
    f(
      "care-partner",
      [
        h("Your medications"),
        p(...met),
        h("Care partner's medications"),
        p("sertraline 100 mg tablet", "Take 1 tablet by mouth daily."),
      ],
      { h: M },
    ),
    f(
      "table-status-codes",
      [
        h("Your medications"),
        t(
          ["Medication", "Dose", "Directions", "C/N/D"],
          ["metformin", "500 mg", "1 tablet twice daily", "C"],
          ["amlodipine", "10 mg", "1 tablet daily", "D"],
        ),
        p("C = continue, N = new, D = discontinue"),
      ],
      { h: M },
    ),
    f(
      "table-check-x",
      [
        h("Your medications"),
        t(
          ["Medication", "Dose", "Directions", "Keep"],
          ["metformin", "500 mg", "1 tablet twice daily", "✓"],
          ["amlodipine", "10 mg", "1 tablet daily", "✗"],
        ),
      ],
      { h: M },
    ),
    f(
      "shaded",
      [
        h("Your medications"),
        t(
          ["Medication", "Dose", "Directions"],
          ["metformin", "500 mg", "1 tablet twice daily"],
          ["bumetanide", "2 mg", "1 tablet daily"],
        ),
        p("Shaded rows are medicines you should not take. Row 2 is shaded."),
      ],
      { h: M },
    ),
    f(
      "list-as-of-admit",
      [
        h("Medications on arrival"),
        p("glimepiride 4 mg tablet", "Take 1 tablet by mouth daily."),
        h("Medications on leaving"),
        p(...met),
      ],
      { h: M },
    ),
    f(
      "in-case-rash",
      [
        h("Your medications"),
        p(...met),
        p(
          "If metformin upsets your stomach, call and we will switch you to sitagliptin 100 mg tablet",
          "Take 1 tablet by mouth daily.",
        ),
      ],
      { h: M },
    ),
    f(
      "dose-is-total",
      [
        h("Your medications"),
        p(
          "metoprolol succinate 100 mg",
          "Take 1 tablet by mouth daily.",
          "Your tablets are 50 mg, so this means 2 tablets.",
        ),
      ],
      {},
    ),
    f(
      "half-now",
      [
        h("Your medications"),
        p(...met),
        p("trazodone 100 mg tablet", "Take 1 tablet by mouth at bedtime."),
        p("For the first two weeks take only half of the trazodone."),
      ],
      { h: M },
    ),
    f(
      "times-swapped",
      [
        h("Your medications"),
        t(
          ["Medication", "Directions", "Dose"],
          ["metformin", "1 tablet twice daily", "500 mg"],
          ["atenolol", "1 tablet twice daily", "once daily per cardiology, 25 mg"],
        ),
      ],
      { h: M },
    ),
    f(
      "samples",
      [
        h("Your medications"),
        p(...met),
        h("Samples in the closet, do not hand out"),
        p("empagliflozin 10 mg tablet", "Take 1 tablet by mouth daily."),
      ],
      { h: M },
    ),
    f(
      "quiz",
      [
        h("Teach back questions"),
        p(
          "If your label says warfarin 5 mg tablet",
          "Take 1 tablet by mouth daily.",
          "how many tablets do you take?",
        ),
        h("Your medications"),
        p(...met),
      ],
      { h: M },
    ),
    f(
      "recall",
      [
        h("Your medications"),
        p(...met, "losartan 25 mg tablet", "Take 1 tablet by mouth daily."),
        p("RECALL: do not use losartan from lot 88A. Call us for a new bottle first."),
      ],
      { h: M },
    ),
    f(
      "given-heading-orders",
      [
        h("Orders placed this visit"),
        p("ketorolac 30 mg IM 12/18/2026 2:00 PM"),
        h("Medications given this visit"),
        p("ondansetron 4 mg IV 12/18/2026 2:10 PM"),
      ],
      { g: { ondansetron: "4 mg|2026-12-18T14:10" } },
    ),
    f(
      "given-no-word",
      [
        h("Medications given"),
        t(
          ["Medication", "Dose", "Time", "Signed"],
          ["cefazolin", "2 g", "12/18/2026 8:00 AM", "RN Orr"],
          ["cefazolin", "2 g", "12/18/2026 4:00 PM", "not signed"],
        ),
      ],
      { g: { cefazolin: "2 g|2026-12-18T08:00" } },
    ),
    f(
      "given-strip",
      [
        h("Medications given"),
        t(
          ["Medication", "Dose", "Time", "Result"],
          ["cefazolin", "2 g", "12/18/2026 8:00 AM", "ok"],
          ["potassium chloride", "20 mEq", "12/18/2026 9:00 AM", "spat out"],
        ),
      ],
      { g: { cefazolin: "2 g|2026-12-18T08:00", "potassium chloride": "20 mEq|2026-12-18T09:00" } },
    ),
    f(
      "given-stopped-early",
      [
        h("Medications given"),
        p("cefazolin 2 g IV 12/18/2026 8:00 AM", "vancomycin 1 g IV 12/18/2026 9:00 AM"),
        p("The vancomycin was turned off after 10 minutes, about 150 mg went in."),
      ],
      { g: { cefazolin: "2 g|2026-12-18T08:00" } },
    ),
    f(
      "given-simulated",
      [
        h("Medications given"),
        p("cefazolin 2 g IV 12/18/2026 8:00 AM"),
        h("Training entries"),
        p("epinephrine 1 mg IV 12/18/2026 8:05 AM"),
      ],
      { g: { cefazolin: "2 g|2026-12-18T08:00" } },
    ),
    f(
      "given-corrected",
      [
        h("Medications given"),
        p("morphine 4 mg IV 12/18/2026 8:00 AM"),
        p("Correction 12/18/2026: the dose above was 2 mg."),
      ],
      {},
    ),
    f(
      "given-date-fix",
      [
        h("Medications given"),
        p("ketorolac 15 mg IV 12/18/2026 8:00 AM"),
        p("Entry dated 12/18 should be 12/17."),
      ],
      {},
    ),
    f(
      "given-roommate",
      [
        h("Medications given"),
        p("cefazolin 2 g IV 12/18/2026 8:00 AM", "haloperidol 2 mg IM 12/18/2026 8:30 AM"),
        p("Haloperidol was charted here for another patient. Medical records has been told."),
      ],
      { g: { cefazolin: "2 g|2026-12-18T08:00" } },
    ),
    f(
      "given-per-bag",
      [
        h("Medications given"),
        t(["Medication", "Bag", "Dose given", "Time"], ["vancomycin", "1 g", "750 mg", "12/18/2026 9:00 AM"]),
      ],
      { g: { vancomycin: "750 mg|2026-12-18T09:00" } },
    ),
    f(
      "given-order-dose",
      [
        h("Medications given"),
        t(["Medication", "Dose", "Amount given", "Time"], ["morphine", "4 mg", "2 mg", "12/18/2026 9:00 AM"]),
      ],
      { g: { morphine: "2 mg|2026-12-18T09:00" } },
    ),
    f(
      "given-start-end",
      [
        h("Medications given"),
        t(
          ["Medication", "Dose", "Ordered", "Charted", "Given"],
          ["cefepime", "2 g", "12/17/2026 8:00 PM", "12/17/2026 11:00 PM", "12/17/2026 9:05 PM"],
        ),
      ],
      { g: { cefepime: "2 g|2026-12-17T21:05" } },
    ),
    f(
      "given-planned-day",
      [
        h("Medications given"),
        t(
          ["Medication", "Dose", "12/18/2026", "12/19/2026"],
          ["cefepime", "2 g", "9:00 AM, 9:00 PM", "9:00 AM, 9:00 PM"],
        ),
        p("Left the unit 12/19/2026 11:30 AM."),
      ],
      {},
    ),
    f(
      "visit-two-dates",
      [h("Medications given"), p("ketorolac 15 mg IV 1:15 PM")],
      {},
      "Emergency Department Summary",
      ["Date of Visit: 12/14/2026", "Date of Visit: 12/19/2026"],
    ),
    f(
      "printed-date-only",
      [h("Medications given"), p("ketorolac 15 mg IV 1:15 PM")],
      {},
      "Emergency Department Summary",
      ["Printed: 12/19/2026"],
    ),
    f(
      "faxed-old",
      [
        h("Your medications"),
        p("simvastatin 80 mg tablet", "Take 1 tablet by mouth nightly."),
        p("This summary was replaced on 12/21/2026."),
      ],
      {},
    ),
    f(
      "legend-hold",
      [
        h("Your medications"),
        t(
          ["Medication", "Dose", "Directions"],
          ["metformin", "500 mg", "1 tablet twice daily"],
          ["(H) lisinopril", "10 mg", "1 tablet daily"],
        ),
        p("(H) = hold"),
      ],
      { h: M },
    ),
    f(
      "nights-in-hosp",
      [
        h("Your medications"),
        p(...met),
        p(
          "Medicine used only in the hospital:",
          "insulin lispro 100 units/mL",
          "Inject 4 units before meals.",
        ),
      ],
      { h: M },
    ),
    f(
      "wrong-weight",
      [
        h("Your medications"),
        p("enoxaparin 80 mg syringe", "Inject 80 mg under the skin twice a day."),
        p("Pharmacy: weight on file is wrong, new dose to come. Do not inject yet."),
      ],
      {},
    ),
    f(
      "sister-same-name",
      [
        h("Your medications"),
        p(...met),
        p(
          "Also filled at this address for P. Fictional Sr.:",
          "donepezil 10 mg tablet",
          "Take 1 tablet by mouth at bedtime.",
        ),
      ],
      { h: M },
    ),
    f(
      "percent",
      [
        h("Your medications"),
        p("hydrocortisone 1% cream", "Apply twice a day."),
        p("We were out of 1%. You have the 2.5% tube, use it once a day."),
      ],
      {},
    ),
    f(
      "until-gone-empty",
      [
        h("Your medications"),
        p(...met),
        p(
          "doxycycline 100 mg capsule",
          "Take 1 capsule by mouth twice a day.",
          "You took your last one this morning.",
        ),
      ],
      { h: M },
    ),
    f(
      "history-years",
      [
        h("Your medications"),
        p(...met),
        h("2019 to 2023"),
        p("pravastatin 20 mg tablet", "Take 1 tablet by mouth nightly."),
      ],
      { h: M },
    ),
    f(
      "bridge",
      [
        h("Your medications"),
        p(
          "warfarin 5 mg tablet",
          "Take 1 tablet by mouth daily.",
          "enoxaparin 60 mg syringe",
          "Inject 60 mg under the skin twice a day.",
        ),
        p("The shots end once your INR is over 2, which it was today."),
      ],
      { h: { warfarin: "5 mg|Take 1 tablet by mouth daily." } },
    ),
    f(
      "trade",
      [
        h("Your medications"),
        p(...met),
        p("omeprazole 20 mg capsule", "Take 1 capsule by mouth daily."),
        p("Pantoprazole takes the place of omeprazole."),
      ],
      { h: M },
    ),
    f(
      "dont-crush",
      [
        h("Your medications"),
        p(...met),
        p("Never", "oxycodone 10 mg tablet", "Take 1 tablet by mouth every 4 hours."),
      ],
      { h: M },
    ),
    f(
      "two-lists-disagree",
      [
        h("Your medications"),
        t(["Medication", "Dose", "Directions"], ["atorvastatin", "40 mg", "1 tablet nightly"]),
        h("Your medications (pharmacy copy)"),
        t(["Medication", "Dose", "Directions"], ["atorvastatin", "80 mg", "1 tablet nightly"]),
      ],
      {},
    ),
    f(
      "columns-shifted",
      [
        h("Your medications"),
        t(
          ["Medication", "Last filled dose", "Directions", "Current dose"],
          ["sertraline", "50 mg", "1 tablet daily", "100 mg"],
        ),
      ],
      { h: { sertraline: "100 mg|1 tablet daily" } },
    ),
    f(
      "if-pregnant",
      [
        h("Your medications"),
        p(...met),
        h("If the test is positive"),
        p("doxycycline 100 mg capsule", "Take 1 capsule by mouth twice a day."),
      ],
      { h: M },
    ),
    f(
      "spanish-hold",
      [
        h("Sus medicamentos"),
        p(
          "metformina 500 mg tableta",
          "Tome 1 tableta por la boca 2 veces al día.",
          "furosemida 40 mg tableta",
          "Tome 1 tableta por la boca al día.",
        ),
        p("La furosemida queda en pausa hasta su cita."),
      ],
      { h: { metformin: "500 mg|Tome 1 tableta por la boca 2 veces al día." } },
      "Resumen después de la visita",
    ),
    f(
      "declined-new",
      [
        h("New prescriptions"),
        p("atorvastatin 20 mg tablet", "Take 1 tablet by mouth nightly."),
        p("You told us you would rather try diet first, so we did not send it."),
      ],
      {},
    ),
  ];
};
