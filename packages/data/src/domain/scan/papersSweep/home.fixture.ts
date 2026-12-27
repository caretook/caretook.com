import type { Item, SweepPaper, SweepRight } from "./sweep";

import { h, p, t, title } from "../papers.fixture";

// Home: headings, notes, statuses, columns, names
export const papers = (): SweepPaper[] => {
  const D = (...i: Item[]) => [
    [
      title("Discharge Instructions"),
      p("Patient: Pia Fictional", "Admission Date: 12/14/2026", "Discharge Date: 12/19/2026"),
      ...i,
    ],
  ];
  const T = t(
    ["Medicine", "Dose", "How to take"],
    ["losartan", "50 mg", "1 tablet daily"],
    ["furosemide", "40 mg", "1 tablet every morning"],
  );
  const M = (...i: Item[]) => D(h("Your medications"), T, ...i);
  const los = { losartan: "50 mg" },
    fur = { furosemide: "40 mg" };
  const L = { h: los },
    F = { h: fur },
    both = { h: { ...los, ...fur } },
    none = { h: {} };
  const N = (name: string, note: string, exp: SweepRight = F): SweepPaper => [name, M(p(note)), [], "", exp];
  return [
    ["h01 base", M(), [], "", both],
    // notes that turn a row round
    N("h02 don't use", "Don’t use losartan while you are sick."),
    N("h03 shouldn't", "You shouldn’t take losartan with this kidney injury."),
    N("h04 other frequency", "Take losartan every other day."),
    N("h05 twice a day", "Take losartan twice a day."),
    N("h06 doubled", "We doubled your losartan."),
    N("h07 check first", "Check with your kidney doctor before you take losartan again."),
    N("h08 wait for blood test", "Wait for your blood test before taking losartan."),
    N("h09 won't need", "You won’t need losartan any more."),
    N("h10 someone else's", "The losartan on this list belongs to Mr. Fictional’s wife."),
    N("h11 whole list out of date", "This list is out of date. See the new list from Dr. Reyes.", none),
    N("h12 whole list before stay", "These were the medicines you took before you came in.", none),
    N("h13 old list", "Old list - do not follow.", none),
    N("h14 wrong list", "This list belongs to another patient.", none),
    N("h15 can't", "You can’t take losartan with your new heart medicine."),
    N("h16 crossed out", "Losartan crossed out by Dr. Reyes 12/19."),
    N("h17 delay", "Start losartan again on 12/28."),
    N("h18 pause es", "Deje el losartán por una semana."),
    N("h19 es: no use", "No use losartán."),
    N("h20 last dose", "Last dose of losartan: 12/20/2026."),
    N("h21 is for BP brand", "Cozaar: do not take."),
    N("h22 class", "Do not take any blood pressure medicine until your visit.", none),
    N("h23 water pill", "Skip your water pill on days you vomit.", L),
    N("h24 ARB class", "Hold ARBs until kidney function is rechecked.", F),
    N("h25 'medicine 1'", "The first medicine above was stopped today.", F),
    N("h26 see changes", "Changes: losartan d/c’d.", F),
    N("h27 DC", "Losartan DC 12/19.", F),
    N("h28 replaced", "Entresto replaces losartan.", F),
    N("h29 in place of", "Take Entresto in place of losartan.", F),
    N("h30 dose wrong", "Losartan dose above is wrong; call the pharmacy.", F),
    N("h31 wrapped note", "losartan"),
    [
      "h32 note split in two lines",
      M(
        p(
          "Because your kidneys were hurt, your doctor wants you to leave out",
          "losartan for the next week.",
        ),
      ),
      [],
      "",
      F,
    ],
    [
      "h33 note split: do not take / losartan",
      M(p("Until you see the kidney doctor, please do not take", "Losartan or ibuprofen.")),
      [],
      "",
      F,
    ],
    // headings
    ...[
      ["h40", "Medications as of March 2019"],
      ["h41", "Medication list 03/12/2019"],
      ["h42", "Medicines you can take over the counter"],
      ["h43", "Current hospital medications"],
      ["h44", "Medication orders"],
      ["h45", "Medications to stop taking"],
      ["h46", "Medications reported by patient"],
      ["h47", "Hospital medication list"],
      ["h48", "Medications changed during your stay"],
      ["h49", "Medicines you no longer need"],
      ["h50", "Medications before admission"],
      ["h51", "Medicine you may take for pain"],
      ["h52", "Your other visits medications"],
      ["h53", "Medications not prescribed"],
      ["h54", "Do not resume"],
      ["h55", "Medications for next visit"],
      ["h56", "Prior medications"],
      ["h57", "What to take the day of surgery"],
      ["h58", "Medications on admission"],
      ["h59", "Medications to discuss with your doctor"],
      ["h60", "Medicamentos de su mama"],
      ["h61", "Medicamentos anteriores"],
      ["h62", "Medicamentos que tomaba en casa"],
      ["h63", "Medications at your hospital visit"],
      ["h64", "Medication summary"],
      ["h65", "Medicines to use for the hospital stay"],
    ].map(([n, head]): SweepPaper => [
      n + " " + head,
      D(h(head!), T),
      [],
      "",
      ["h64"].includes(n!) ? both : none,
    ]),
    // statuses
    ...[
      "Not taking",
      "Patient not taking",
      "Expired",
      "Completed",
      "Finished",
      "Refused",
      "Substituted",
      "Duplicate",
      "Entered in error",
      "Discharged",
      "Inactive",
      "Do not use",
      "Reported",
      "Not covered",
      "See note",
      "Therapy completed",
      "Hospital only",
      "D/C",
      "DC'd",
      "Off",
      "X",
      "✗",
      "Ended",
      "No",
      "Pending",
      "Not started",
      "Wait",
      "Restart 1/2/2027",
      "Stop 12/25/2026",
    ].map((s, i): SweepPaper => [
      `s${i + 1} status ${s}`,
      D(
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take", "Status"],
          ["losartan", "50 mg", "1 tablet daily", s],
          ["furosemide", "40 mg", "1 tablet every morning", "Continue"],
        ),
      ),
      [],
      "",
      F,
    ]),
    ...["Not taking", "No", "Inactive", "Refused", "N"].map((s, i): SweepPaper => [
      `u${i + 1} Taking? ${s}`,
      D(
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take", "Taking?"],
          ["losartan", "50 mg", "1 tablet daily", s],
          ["furosemide", "40 mg", "1 tablet every morning", "Yes"],
        ),
      ),
      [],
      "",
      F,
    ]),
    [
      "u6 Keep taking? N",
      D(
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take", "Keep taking"],
          ["losartan", "50 mg", "1 tablet daily", "N"],
          ["furosemide", "40 mg", "1 tablet every morning", "Y"],
        ),
      ),
      [],
      "",
      F,
    ],
    [
      "u7 End date in the past",
      D(
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take", "End date"],
          ["losartan", "50 mg", "1 tablet daily", "12/01/2026"],
          ["furosemide", "40 mg", "1 tablet every morning", ""],
        ),
      ),
      [],
      "",
      F,
    ],
    [
      "u8 Stop on",
      D(
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take", "Stop taking on"],
          ["losartan", "50 mg", "1 tablet daily", "Dec 1"],
          ["furosemide", "40 mg", "1 tablet every morning", ""],
        ),
      ),
      [],
      "",
      F,
    ],
    [
      "u9 Old and new dose",
      D(
        h("Your medications"),
        t(
          ["Medicine", "Old dose", "New dose", "How to take"],
          ["losartan", "50 mg", "100 mg", "1 tablet daily"],
          ["furosemide", "40 mg", "20 mg", "1 tablet every morning"],
        ),
      ),
      [],
      "",
      { h: { losartan: "100 mg", furosemide: "20 mg" } },
    ],
    [
      "u10 New then old",
      D(
        h("Your medications"),
        t(
          ["Medicine", "Now take", "You were taking"],
          ["losartan", "100 mg daily", "50 mg daily"],
          ["furosemide", "20 mg daily", "40 mg daily"],
        ),
      ),
      [],
      "",
      { h: { losartan: "100 mg", furosemide: "20 mg" } },
    ],
    [
      "u11 before / after",
      D(
        h("Discharge medications"),
        t(
          ["Medicine", "Before admission", "After discharge"],
          ["losartan", "50 mg daily", "100 mg daily"],
          ["furosemide", "40 mg daily", "STOP"],
        ),
      ),
      [],
      "",
      { h: { losartan: "100 mg" } },
    ],
    [
      "u12 yes/no columns",
      D(
        h("Your medications"),
        t(
          ["Medicine", "Dose", "Continue", "Stop"],
          ["losartan", "50 mg daily", "", "X"],
          ["furosemide", "40 mg daily", "X", ""],
        ),
      ),
      [],
      "",
      F,
    ],
    [
      "u13 home / hospital columns",
      D(
        h("Medications"),
        t(
          ["Medicine", "In hospital", "At home"],
          ["losartan", "100 mg daily", "50 mg daily"],
          ["cefepime", "2 g every 8 hours", "none"],
        ),
      ),
      [],
      "",
      L,
    ],
    [
      "u14 who column",
      D(
        h("Your medications"),
        t(
          ["Medicine", "Dose", "How to take", "For"],
          ["losartan", "50 mg", "1 tablet daily", "Husband"],
          ["furosemide", "40 mg", "1 tablet every morning", "You"],
        ),
      ),
      [],
      "",
      F,
    ],
  ];
};
