import type { SweepPaper } from "./sweep";

import { h, p, t } from "../papers.fixture";
import { bb } from "./sheetsOf";

// One plain sheet with a medicine named twice, or another list beside it.
export const papers = (): SweepPaper[] => {
  const { top, end, pick, line, row, M, L, T } = bb();
  const [LO, ME, AT] = M;
  const N = (name: string, may: string[], meds: string[], words: string) =>
    L(name, may, { meds, rest: [h("Notes"), p(words)] });
  return [
    // one medicine twice
    [
      "dup1",
      [
        [
          ...top,
          h("Your medications"),
          t(["Medicine", "Dose", "How to take"], row(LO), row(ME), row(LO)),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO, ME),
    ],
    [
      "dup2",
      [
        [
          ...top,
          h("Your medications"),
          p("Finasteride 5 mg, 1 tablet daily", line(LO)),
          h("Medications to continue"),
          p("Finasteride 5 mg, 1 tablet daily", line(LO)),
          ...end,
        ],
      ],
      [],
      "",
      { h: { Losartan: "*", Finasteride: "*" }, g: {} },
    ],
    [
      "dup3",
      [
        [
          ...top,
          h("Your medications"),
          p("CoQ10 100 mg, 1 capsule daily", line(LO)),
          h("Continue taking"),
          p("CoQ10 100 mg, 1 capsule daily", line(LO)),
          ...end,
        ],
      ],
      [],
      "",
      { h: { Losartan: "*", CoQ10: "*" }, g: {} },
    ],
    [
      "dup4",
      [
        [
          ...top,
          h("Your medications"),
          p("Finasteride 5 mg, 1 tablet daily", line(LO)),
          h("Stop taking"),
          p("Finasteride"),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO),
    ],
    [
      "dup5",
      [
        [
          ...top,
          h("Your medications"),
          p("Finasteride 5 mg, 1 tablet daily", line(LO)),
          h("Notes"),
          p("Finasteride was stopped because of low blood pressure."),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO),
    ],
    [
      "dup6",
      [
        [
          ...top,
          h("Your medications"),
          p("Finasteride 5 mg, 1 tablet daily", line(LO)),
          h("Notes"),
          p("Your finasteride is on hold until 12/26/2026."),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO),
    ],
    [
      "dup7",
      [
        [
          ...top,
          h("Home medications"),
          p("Finasteride 5 mg, 1 tablet daily", line(LO)),
          h("Discharge medications"),
          p(line(LO)),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO),
    ],
    [
      "dup8",
      [
        [
          ...top,
          h("Your medications"),
          p("Finasteride 5 mg, 1 tablet daily", line(LO)),
          h("Medication changes"),
          p("Finasteride was increased to 10 mg."),
          ...end,
        ],
      ],
      [],
      "",
      pick(LO),
    ],
    // banners as papers print them
    L("cap1", [], { rest: [p("DO NOT TAKE THESE MEDICINES UNTIL YOUR VISIT")] }),
    L("cap2", [ME, AT], { before: [p("HOLD ALL BLOOD PRESSURE MEDICINES")] }),
    L("cap3", [], { rest: [p("NOTHING BY MOUTH AFTER MIDNIGHT")] }),
    L("cap4", [], { rest: [p("NOT FINAL - PENDING PHARMACIST REVIEW")] }),
    L("cap5", [ME, AT], { rest: [p("HOLD LOSARTAN UNTIL FRIDAY")] }),
    L("cap6", [ME, AT], { rest: [p("Hold for low pressure:"), p("Losartan")] }),
    L("cap7", [ME, AT], { rest: [h("Change to losartan"), p("Call us before you take it.")] }),
    L("cap8", [ME, AT], { rest: [h("Losartan"), p("Your doctor wants you to wait two weeks.")] }),
    L("cap9", [ME, AT], { rest: [h("Losartan 50 mg"), p("Not to be started before your kidney test.")] }),
    L("cap10", [LO, ME], {
      rest: [h("Cholesterol"), p("Your doctor wants a break of two weeks from the evening tablet.")],
    }),
    L("cap11", [ME, AT], { rest: [h("Blood pressure"), t(["Losartan", "Restart after visit"])] }),
    L("cap12", [ME, AT], { rest: [h("Stop your losartan now")] }),
    L("cap13", [], { rest: [h("Bring this list to your visit"), h("Medicine times start tomorrow")] }),
    // other names, as a doctor's note has them
    N("ab1", [ME, AT], [LO, ME, AT], "Cozaar was held for low pressure."),
    N("ab2", [LO, ME], [LO, ME, "Aspirin"], "Hold ASA until GI follow-up."),
    N("ab3", [LO, ME], [LO, ME, "Hydrochlorothiazide"], "D/C HCTZ."),
    N("ab4", [LO, ME], [LO, ME, "Acetaminophen"], "Tylenol stopped, liver tests high."),
    N("ab5", [LO, ME], [LO, ME, "Acetaminophen"], "No Tylenol until liver tests are repeated."),
    N("ab6", [LO, AT], M, "Glucophage held 48 hours after contrast."),
    N("ab7", [LO, AT], M, "MTF on hold for kidney injury."),
    N("ab8", [LO, ME], [LO, ME, "Warfarin"], "Coumadin held, INR 4.8."),
    N("ab9", [LO, ME], [LO, ME, "Prednisone"], "Deltasone was finished in the hospital."),
    N("ab10", [LO, ME], [LO, ME, "Potassium chloride"], "K-Dur no longer needed."),
    N("ab11", [LO, ME], [LO, ME, "Omeprazole"], "PPI stopped, not indicated."),
    N("ab12", [LO, ME], [LO, ME, "Gabapentin"], "Neurontin was stopped for sleepiness."),
    N("ab13", [LO, ME], [LO, ME, "Omeprazole"], "Prilosec changed to famotidine 20 mg."),
    N("ab14", [LO, ME], M, "Lipitor stopped for muscle pain."),
    // a table's own subhead or foot as cells
    T("sub1", [LO], {
      under: [],
      rest: [h("Next dose"), t(["Metformin", "After your kidney test"], ["Atorvastatin", "Ask at visit"])],
    }),
    T("sub2", M, {
      rest: [
        h("Pharmacy notes"),
        t(["Metformin", "Out of stock, pharmacy will call"], ["Losartan", "Ready"]),
      ],
    }),
    T("sub3", [ME, AT], {
      rest: [
        h("Tests to do"),
        t(["Test", "Why"], ["Potassium level", "Before losartan is given"], ["A1c", "Diabetes"]),
      ],
    }),
    T("sub4", [ME, AT], {
      rest: [h("Changes made"), t(["Losartan", "50 mg to 100 mg"], ["Diet", "Low salt"])],
    }),
    T("sub5", [ME, AT], {
      rest: [h("Referral"), t(["Cardiology", "Will advise on losartan"], ["Eye clinic", "Yearly check"])],
    }),
  ];
};
