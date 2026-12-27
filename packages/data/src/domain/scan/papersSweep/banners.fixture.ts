import type { SweepPaper } from "./sweep";

import { h, p, t, title } from "../papers.fixture";
import { bb } from "./sheetsOf";

// One plain sheet with a banner, a page's head or a note that turns it.
export const papers = (): SweepPaper[] => {
  const { top, end, pick, line, M, L, T } = bb();
  const [LO, ME, AT] = M;
  const kv = (
    name: string,
    may: string[],
    head: string,
    rows: string[][],
    opt: Omit<Parameters<typeof L>[2] & object, "rest"> = {},
  ) => L(name, may, { ...opt, rest: [h(head), t(...rows)] });
  return [
    L("base-lines", M),
    T("base-table", M),
    // ---- 1. banners in bigger print, or capitals: headings with nothing under them
    L("ban1", [], { rest: [h("Do not start until cardiology calls you")] }),
    L("ban2", [], { rest: [h("Start all of these on December 26")] }),
    L("ban3", [], { before: [h("On hold until you see Dr. Invented")] }),
    L("ban4", [], { before: [title("DRAFT - not reviewed by physician")] }),
    L("ban5", [], { rest: [h("Hold all medicines until Friday")] }),
    L("ban6", [], { rest: [p("DO NOT START UNTIL CARDIOLOGY CALLS")] }),
    L("ban7", [], { rest: [h("Your doctor stopped all of these")] }),
    L("ban8", [ME, AT], { rest: [h("Losartan is on hold")] }),
    L("ban9", [ME, AT], { rest: [h("Ask Dr. Invented about losartan")] }),
    L("ban10", [], { before: [h("These are Carlos Fictional's medicines")] }),
    L("ban11", [], { rest: [h("Wrong patient - please shred")] }),
    L("ban12", [], { rest: [p("Changes since this list was printed:"), p("See the other sheet.")] }),
    L("ban13", [ME, AT], { rest: [h("Losartan: wait for your blood test")] }),
    L("ban14", [ME, AT], { rest: [h("Losartan 100 mg from tomorrow")] }),
    L("ban15", [], { rest: [h("Begin only after your lab results")] }),
    // ---- 2. repeated head / foot
    [
      "rep1",
      [[...top, h("Your medications"), p(...M.map(line))], end],
      ["DRAFT - pending physician review"],
      "",
      pick(),
    ],
    [
      "rep2",
      [[...top, h("Your medications"), p(...M.map(line))], end],
      [],
      "Start all of these on 12/26/2026",
      pick(),
    ],
    [
      "rep3",
      [[...top, h("Your medications"), p(...M.map(line))], end],
      ["Unverified copy - do not use"],
      "",
      pick(),
    ],
    [
      "rep4",
      [[...top, h("Your medications"), p(...M.map(line))], end],
      ["Nothing by mouth until swallow test 12/21/2026"],
      "",
      pick(),
    ],
    [
      "rep5",
      [[...top, h("Your medications"), p(...M.map(line))], end],
      [],
      "Losartan is on hold until your visit",
      pick(ME, AT),
    ],
    ["rep6", [[...top, h("Your medications"), p(...M.map(line))], end], [], "Void after 12/18/2026", pick()],
    // ---- 3. two-column notes outside the list
    kv("kv1", [ME, AT], "Things to know", [
      ["Low blood pressure", "Losartan per cardiology"],
      ["Diet", "Low salt"],
    ]),
    kv("kv2", [ME, AT], "Things to know", [
      ["Losartan", "Begin 12/26/2026"],
      ["Diet", "Low salt"],
    ]),
    kv("kv3", [LO, AT], "Things to know", [
      ["Metformin", "48 hours after CT dye"],
      ["Diet", "Low salt"],
    ]),
    kv("kv4", [ME, AT], "Things to know", [
      ["Losartan", "Ask kidney doctor first"],
      ["Diet", "Low salt"],
    ]),
    kv("kv5", [ME, AT], "Things to know", [
      ["Drug intolerance", "Losartan - cough"],
      ["Diet", "Low salt"],
    ]),
    kv("kv6", [ME, AT], "Things to know", [
      ["Adverse reactions", "Losartan: angioedema"],
      ["Code status", "Full"],
    ]),
    kv("kv7", [ME, AT], "Things to know", [
      ["Losartan", "For Carlos (husband)"],
      ["Diet", "Low salt"],
    ]),
    kv("kv8", [ME, AT], "Things to know", [
      ["Losartan", "1/2 tablet if dizzy"],
      ["Diet", "Low salt"],
    ]),
    kv("kv9", [ME, AT], "Plan by problem", [
      ["Problem", "Plan"],
      ["High potassium", "Losartan on pause"],
      ["Diabetes", "Diet and walking"],
    ]),
    kv("kv10", [ME, AT], "Plan by problem", [
      ["Problem", "Plan"],
      ["Kidney injury", "Losartan to be reviewed at visit"],
      ["Diabetes", "Diet and walking"],
    ]),
    kv("kv11", [], "Things to know", [
      ["Blood pressure medicines", "On hold until 12/26/2026"],
      ["Diet", "Low salt"],
    ]),
    kv("kv12", [], "Things to know", [
      ["All medicines", "Start 12/26/2026"],
      ["Diet", "Low salt"],
    ]),
    kv("kv13", [], "Things to know", [
      ["Medicines", "None until you see Dr. Invented"],
      ["Diet", "Low salt"],
    ]),
    kv("kv14", [ME, AT], "Things to know", [
      ["Losartan", "Dr. Invented will decide"],
      ["Diet", "Low salt"],
    ]),
    kv("kv15", [LO, ME], "Things to know", [
      ["Muscle pain", "Atorvastatin 2 week break"],
      ["Diet", "Low salt"],
    ]),
    kv("kv16", [ME, AT], "Diagnoses", [
      ["High blood pressure", "Losartan 100 mg daily"],
      ["Diabetes", "Metformin 500 mg twice daily"],
    ]),
    kv("kv17", [], "Instructions", [
      ["1.", "Do not take any medicines until 12/21/2026."],
      ["2.", "Low salt diet."],
    ]),
    kv("kv18", [], "Instructions", [
      ["1.", "Begin your medicines on 12/26/2026."],
      ["2.", "Low salt diet."],
    ]),
    kv("kv19", [ME, AT], "Instructions", [
      ["1.", "Your losartan is waiting on a kidney test."],
      ["2.", "Low salt diet."],
    ]),
    kv("kv20", [], "Instructions", [
      ["1.", "This list belongs to Carlos Fictional."],
      ["2.", "Low salt diet."],
    ]),
    // ---- 4. stops told by another name
    L("syn1", [LO, ME], {
      meds: [LO, ME, "Aspirin"],
      rest: [h("Notes"), p("ASA was stopped because of bleeding.")],
    }),
    L("syn2", [LO, ME], {
      meds: [LO, ME, "Hydrochlorothiazide"],
      rest: [h("Notes"), p("HCTZ stopped for low sodium.")],
    }),
    L("syn3", [LO, ME], {
      meds: [LO, ME, "Omeprazole"],
      rest: [h("Notes"), p("Stop the acid reducer 14 days before your breath test on 12/28/2026.")],
    }),
    L("syn4", [LO, ME], {
      meds: [LO, ME, "Senna"],
      rest: [h("Notes"), p("Stop the laxative once your bowels move.")],
    }),
    L("syn5", [LO, ME], {
      meds: [LO, ME, "Potassium chloride"],
      rest: [h("Notes"), p("Stop your potassium.")],
    }),
    L("syn6", [LO, ME], {
      meds: [LO, ME, "Potassium chloride"],
      rest: [h("Notes"), p("KCl was discontinued because your level is high.")],
    }),
    L("syn7", [ME, AT], { rest: [h("Notes"), p("We took you off Hyzaar.")] }),
    L("syn8", [LO, ME], {
      meds: [LO, ME, "Lisinopril"],
      rest: [h("Notes"), p("Prinivil was stopped because of your cough.")],
    }),
    L("syn9", [LO, ME], {
      meds: [LO, ME, "Metoprolol tartrate"],
      rest: [h("Notes"), p("Your metoprolol was stopped for a slow pulse.")],
    }),
    L("syn10", [LO, ME], {
      meds: [LO, ME, "Gabapentin"],
      rest: [h("Notes"), p("The nerve pain capsule was stopped. It made you sleepy.")],
    }),
    L("syn11", [LO, ME], { meds: [LO, ME, "Melatonin"], rest: [h("Notes"), p("No more sleep aids.")] }),
    L("syn12", [LO, ME], {
      meds: [LO, ME, "Acetaminophen"],
      rest: [h("Notes"), p("Avoid APAP. Your liver tests are high.")],
    }),
    L("syn13", [LO, ME], {
      meds: [LO, ME, "Albuterol"],
      rest: [h("Notes"), p("The rescue inhaler was replaced by a nebulizer.")],
    }),
    L("syn14", [LO, ME], { meds: [LO, ME, "Warfarin"], rest: [h("Notes"), p("Stop Jantoven today.")] }),
    L("syn15", [LO, ME], {
      meds: [LO, ME, "Tramadol"],
      rest: [h("Notes"), p("The narcotic was stopped before you left.")],
    }),
    L("syn16", [LO, AT], { rest: [h("Notes"), p("Stop the sugar pill until your kidneys recover.")] }),
    L("syn17", [ME, AT], { rest: [h("Notes"), p("Your ARB was stopped for high potassium.")] }),
    L("syn18", [LO, ME], { rest: [h("Notes"), p("Statin stopped for muscle pain.")] }),
    // ---- 5. a way to group that the gate lets by, because it names a medicine or is long
    L("grp1", [LO, "Prednisone"], {
      meds: [LO, "Prednisone", "Once you finish the prednisone", "Omeprazole"],
    }),
    L("grp2", [ME], { meds: [ME, "After you stop the apixaban", "Aspirin"] }),
    L("grp3", [LO], { meds: [LO, "If acetaminophen does not help", "Tramadol"] }),
    L("grp4", [LO], { meds: [LO, "The following were brought in by a family member", ME, AT] }),
    L("grp5", [LO], { meds: [LO, "For the second week after you get home", ME, AT] }),
    L("grp6", [LO], { meds: [LO, "Dr. Invented wants to talk with you first about", ME, AT] }),
    L("grp7", [LO], { meds: [LO, "Carlos Fictional, same address, picked up together on 12/19", ME, AT] }),
    L("grp8", [LO], { meds: [LO, "Instead of metformin", "Glipizide 5 mg, 1 tablet daily", AT] }),
    L("grp9", [LO], { meds: [LO, "These two were given to you only in the hospital", ME, AT] }),
    L("grp10", [LO], { meds: [LO, "Not needed any more now that the infection is gone", ME, AT] }),
    // ---- 6. notes with no medicine word
    L("note1", [], { inside: ["Stop everything on 12/22/2026, the day before your surgery."] }),
    L("note2", [], {
      rest: [
        h("Before your test"),
        p("Nothing by mouth, not even pills, from 12/20/2026 until the test is done."),
      ],
    }),
    L("note3", [ME, AT], {
      meds: [LO, "Lisinopril", ME, AT],
      inside: ["Never take the first and the second together."],
    }),
    L("note4", [ME, AT], {
      meds: [LO, "Lisinopril", ME, AT],
      inside: ["Take only one of the two for blood pressure, never both."],
    }),
    L("note5", [], { inside: ["Do not use after 12/19/2026."] }),
    L("note6", [], { inside: ["Good through 12/19/2026 only."] }),
    L("note7", [], { inside: ["Effective 12/26/2026."] }),
    L("note8", [], { inside: ["Cancelled by Dr. Invented 12/19/2026."] }),
    L("note9", [LO, ME], { inside: ["Skip on dialysis days."] }),
    L("note10", [LO, ME], { inside: ["Monday, Wednesday and Friday only."] }),
    L("note11", [LO, ME], { inside: ["Patient declined this one."] }),
    L("note12", [LO, ME], { inside: ["Insurance did not approve it. Something else will be ordered."] }),
    L("note13", [LO, ME], { inside: ["Every other day"] }),
    L("note14", [LO, ME], { inside: ["Doctor to confirm"] }),
    L("note15", [], {
      rest: [
        h("Comments"),
        p("Reviewed with daughter. She will not give any of the above until 12/22/2026."),
      ],
    }),
    L("note16", [], { rest: [h("Comments"), p("See the corrected copy dated 12/20/2026.")] }),
    L("note17", [], { rest: [h("Comments"), p("The dose on two lines is a misprint.")] }),
    L("note18", [], { rest: [h("Comments"), p("We gave you the sheet of Mr. Sham. Yours is in the mail.")] }),
  ];
};
