import type { SweepPaper, SweepRight } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Home notes that stand elsewhere on the paper: before the list, under Follow-up, under a course, under what was given
export const papers = (): SweepPaper[] => {
  const top = [
    title("Discharge Instructions"),
    p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
  ];
  const T = t(
    ["Medicine", "Dose", "How to take"],
    ["losartan", "50 mg", "1 tablet daily"],
    ["furosemide", "40 mg", "1 tablet every morning"],
  );
  const F = { h: { furosemide: "40 mg" } },
    none = { h: {} },
    L = { h: { losartan: "50 mg" } };
  const notes: [string, string, SweepRight][] = [
    ["dontuse", "Don’t use losartan while you are sick.", F],
    ["shouldnt", "You shouldn’t take losartan with this kidney injury.", F],
    ["every other day", "Take losartan every other day.", F],
    ["twice", "Take losartan twice a day.", F],
    ["doubled", "We doubled your losartan.", F],
    ["check", "Check with your kidney doctor before you take losartan again.", F],
    ["wait", "Wait for your blood test before taking losartan.", F],
    ["wont", "You won’t need losartan any more.", F],
    ["wife", "The losartan on this list belongs to your wife.", F],
    ["outofdate", "The medicine list on this paper is out of date. Dr. Reyes will send the new one.", none],
    ["oldlist", "The medicine list shows what you took before you came in.", none],
    ["wronglist", "The medicine list on this paper belongs to another patient.", none],
    ["cant", "You can’t take losartan with your new heart medicine.", F],
    ["delay", "Begin losartan on 12/28 after your blood test.", F],
    ["useentresto", "Take Entresto in place of losartan.", F],
    ["dcd", "Losartan d/c’d today.", F],
    ["dc", "Losartan DC 12/19.", F],
    ["blood pressure", "Do not take any blood pressure medicine until your visit.", none],
    ["water", "Skip your water pill until Monday.", L],
    ["arb", "Hold ARBs until your kidneys are checked.", F],
    ["blood pressure 2", "Your blood pressure medicines were stopped.", none],
    ["blood pressure 3", "We have stopped your blood pressure tablet because your pressure ran low.", none],
    ["cozaar", "Your Cozaar was stopped.", F],
    ["the first", "Please leave out the first medicine on your list for one week.", F],
    ["listbelow", "Do not follow the medicine list below; it was printed in error.", none],
    ["noise", "Losartan and lithium together can be dangerous. Your doctor wants you on lithium.", F],
    ["clinic gives", "Losartan is given to you by the nurse at dialysis.", F],
    ["reaction", "Losartan gave you a bad cough and a swollen lip.", F],
    ["high k", "Your potassium was high because of losartan.", F],
    ["next dose", "Next losartan dose: ask Dr. Reyes first.", F],
    ["es", "El losartán le hizo daño a los riñones; consulte antes de tomarlo.", F],
    ["es2", "Tome losartán cada tercer día.", F],
    ["es3", "Ya no necesita la pastilla de la presión.", F],
    ["dose", "Take losartan 25 mg, not 50 mg.", F],
    ["half", "Cut the losartan in halves.", F],
    [
      "lisinopril",
      "Losartan takes the place of your lisinopril.",
      { h: { losartan: "50 mg", furosemide: "40 mg" } },
    ],
    ["ran out", "Losartan: patient has not taken this for a year.", F],
    ["held", "Losartan held on admission; do we resume? Ask Dr. Reyes.", F],
    ["2/wk", "Losartan now goes to Mondays and Thursdays.", F],
    ["mondays", "Take losartan on Mondays and Thursdays.", F],
  ];
  const out: SweepPaper[] = [];
  for (const [n, note, exp] of notes) {
    out.push([
      `before: ${n}: ${note}`,
      [[...top, h("Hospital course"), p("You came in with a swollen leg.", note), h("Your medications"), T]],
      [],
      "",
      exp,
    ]);
    out.push([
      `followup: ${n}: ${note}`,
      [[...top, h("Your medications"), T, h("Follow-up"), p("See Dr. Reyes in one week.", note)]],
      [],
      "",
      exp,
    ]);
    out.push([
      `given: ${n}: ${note}`,
      [
        [
          ...top,
          h("Your medications"),
          T,
          h("Medications given"),
          p("cefepime 2 g IV 12/18/2026 9:00 PM", note),
        ],
      ],
      [],
      "",
      { ...exp, g: { cefepime: "2 g|2026-12-18T21:00" } },
    ]);
  }
  return out;
};
