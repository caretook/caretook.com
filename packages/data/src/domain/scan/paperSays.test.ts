import { describe, expect, it } from "vitest";
import { paperListsOf } from "./paperLists.fixture";
import { h, type Item, p, paper, t, title } from "./papers.fixture";
import { paperOf } from "./paperTarget";

// What a paper says to do with a medicine, by lines that read as another thing to do, or as somebody else's medicine;
// a patient portal's lines of what was prescribed; and names and doses a printer writes its own way. All made up.

const LISTS = paperListsOf([
  "Amlodipine (Norvasc)",
  "Amlodipine besylate",
  "Apixaban (Eliquis)",
  "Atorvastatin (Lipitor)",
  "Enoxaparin (Lovenox)",
  "Fluticasone",
  "Fluticasone-salmeterol (Advair)",
  "Hydrochlorothiazide",
  "Hydrocortisone",
  "Ibuprofen (Advil, Motrin)",
  "Levofloxacin",
  "Lisinopril",
  "Losartan",
  "Losartan-hydrochlorothiazide",
  "Meloxicam",
  "Metformin",
  "Metoprolol tartrate",
  "Naproxen (Aleve)",
  "Nicotine",
  "Nitrofurantoin (Macrobid)",
  "Salmeterol",
  "Sertraline",
  "Warfarin",
]);
const read = (...items: Item[]) =>
  paperOf({ lines: paper([[title("After Visit Summary"), ...items]]), barcodes: [] }, LISTS)
    .rows.filter(({ doubt }) => doubt !== "missed")
    .map(({ reading: { values }, doubt, source }) => ({ ...values, doubt, source }));
const medicines = (...lines: string[]) => read(h("Medications"), p(...lines));
const changes = (...lines: string[]) => read(h("Medication changes"), p(...lines));

describe("a medicine on hold", () => {
  it("is held and not stopped, in a list, a column or under a heading, and is for a look", () => {
    const held = [
      ...medicines("HOLD Eliquis 5 mg twice a day.", "Losartan 50 mg: on hold until you see Dr. Fenn"),
      ...read(
        h("Medications"),
        t(
          ["Medicine", "Dose", "Status"],
          ["lisinopril", "10 mg", "HOLD"],
          ["metformin", "500 mg", "Continue"],
        ),
      ).slice(-1),
      ...read(h("Hold these medicines"), p("warfarin 5 mg")),
    ];
    expect(held.map(({ name, said, doubt }) => [name, said, doubt])).toEqual(
      held.map(({ name }) => [name, "hold", "unsure"]),
    );
    expect(held).toHaveLength(4);
  });

  it("is stopped where the paper says stop", () => {
    expect(medicines("STOP naproxen 500 mg twice a day")).toMatchObject([{ said: "stop", doubt: "stopped" }]);
    expect(changes("Stop naproxen 500 mg. It was on hold.")).toMatchObject([{ said: "stop" }]);
  });
});

describe("a change a paper doesn't make", () => {
  it("is none in 'no change', an allergy, or a stop of something else", () => {
    expect(changes("No change from us: atorvastatin 40 mg at bedtime.")).toMatchObject([
      { name: "Atorvastatin", said: "continue" },
    ]);
    expect(changes("New allergy added: levofloxacin (hives).")).toEqual([]);
    expect(changes("Amlodipine: now 10 mg once a day, now that the water pill is stopped.")).toMatchObject([
      { name: "Amlodipine", strength: "10 mg", said: "change" },
    ]);
    expect(changes("Start the nicotine patch 21 mg on the day you stop smoking.")).toMatchObject([
      { name: "Nicotine", said: "new" },
    ]);
  });
});

describe("somebody else's medicine", () => {
  it("makes no row: a relative's, anybody's, one to consider, a course that is over", () => {
    expect(
      read(
        h("Family history"),
        p("Mother takes warfarin 5 mg daily. Brother takes metformin 500 mg twice a day."),
        h("About your medicines"),
        p("Some people take ibuprofen 200 mg every 6 hours for pain."),
        h("Assessment and Plan"),
        p(
          "- Consider metformin 500 mg daily if A1c stays high",
          "- Recheck vitamin D in 3-6 months",
          "- Completed levofloxacin 500 mg for 10 days in January",
          "- Continue lisinopril 10 mg daily",
        ),
      ),
    ).toMatchObject([{ name: "Lisinopril", directions: "daily" }]);
  });

  it.each([
    ["Start taking metformin 500 mg once a day for your seasonal allergies.", "Metformin", "new"],
    ["Stop naproxen because it can raise your blood pressure.", "Naproxen", "stop"],
    ["Stop lisinopril, it can raise your potassium.", "Lisinopril", "stop"],
    ["Increase metformin to 1,000 mg twice a day, as discussed.", "Metformin", "change"],
    ["Your lisinopril was stopped because it can raise your potassium.", "Lisinopril", "stop"],
    ["Lisinopril was stopped, it can raise your potassium.", "Lisinopril", "stop"],
    ["Lisinopril: stop, it can raise your potassium.", "Lisinopril", "stop"],
    ["Lisinopril can raise your potassium, so it was stopped.", "Lisinopril", "stop"],
    ["New: metformin 500 mg daily for seasonal allergies", "Metformin", "new"],
    ["Because you had hives, we stopped levofloxacin.", "Levofloxacin", "stop"],
    ["Due to hives, stop levofloxacin.", "Levofloxacin", "stop"],
    ["Like we discussed, stop metformin.", "Metformin", "stop"],
    ["For your allergies: start metformin 500 mg daily.", "Metformin", "new"],
    ["Do not take lisinopril anymore, it caused hives.", "Lisinopril", "stop"],
    // A reason that names a medicine is not about that one.
    ["Because your mother takes warfarin 5 mg daily, we stopped ibuprofen.", "Ibuprofen", "stop"],
    ["Since you are allergic to levofloxacin, start metformin 500 mg daily.", "Metformin", "new"],
  ])("is none of it where the paper says what to do with it: %s", (line, name, said) => {
    expect(changes(line)).toMatchObject([{ name, said }]);
  });

  it("is theirs where they take it: an order not to, for what it did, stops the one on their list", () => {
    const list = [h("Your medications"), p("Lisinopril 10 mg once a day")];
    const order = p("Do not take lisinopril, it caused hives.");
    expect(read(...list, h("Medication changes"), order)).toMatchObject([
      { name: "Lisinopril", said: "stop", doubt: "stopped" },
    ]);
    // Told elsewhere, against a row that says to take it, any stop is for a look.
    expect(read(...list, h("Instructions"), order)).toMatchObject([{ name: "Lisinopril", doubt: "unsure" }]);
  });

  it.each([
    "Do not take lisinopril if you get hives.",
    "Stop lisinopril if you feel dizzy.",
    "Do not take lisinopril unless your doctor says so.",
    "Stop taking lisinopril when your ankles swell.",
    "No tome lisinopril si le salen ronchas.",
    "Suspenda lisinopril cuando se sienta mareado.",
    "Lisinopril should be stopped if you get hives.",
  ])("is no stop while it only may come: %s", (line) => {
    const list = [h("Your medications"), p("Lisinopril 10 mg once a day")];
    const [row, ...more] = read(...list, h("Medication changes"), p(line));
    expect(more).toEqual([]);
    expect(row).toMatchObject({ name: "Lisinopril", doubt: "unsure" });
    expect(row).not.toHaveProperty("said");
  });

  it("is a stop already made, whenever that was", () =>
    expect(changes("We stopped lisinopril when your potassium was high.")).toMatchObject([
      { name: "Lisinopril", said: "stop" },
    ]));

  it.each([
    "Do not take lisinopril anymore, call us if you get hives.",
    "Do not take lisinopril anymore, you got hives when you took it.",
    "Stop lisinopril and call us if you feel dizzy.",
    "Stop lisinopril, and if you feel dizzy, call us.",
    "When you get home, stop taking lisinopril.",
    "Stop lisinopril until we tell you when to restart.",
    "Stop lisinopril and do not restart it unless your doctor says so.",
    "You get dizzy when you stand, so stop lisinopril.",
    "Stop lisinopril and check your blood pressure when you wake up.",
    "Stop lisinopril and get help if you feel dizzy.",
    "Stop lisinopril, but if your pressure goes over 160 start it again.",
  ])("is stopped where the condition is another clause's: %s", (line) => {
    expect(changes(line)).toMatchObject([{ name: "Lisinopril", said: "stop", doubt: "stopped" }]);
  });

  it("is on hold whatever to call about, and not stopped by an 'if' it stands in", () => {
    expect(changes("Your lisinopril is on hold, call us if you feel dizzy.")).toMatchObject([
      { name: "Lisinopril", said: "hold" },
    ]);
    for (const line of [
      "If your lisinopril was stopped, call us.",
      "If you feel dizzy, stop lisinopril and call us.",
      "Put your lisinopril on hold if you feel dizzy.",
      "Stop lisinopril and drink fluids if you are vomiting.",
      "Stop lisinopril, unless your doctor tells you to take it.",
    ])
      for (const rows of [changes(line), read(h("Instructions"), p(line))]) {
        expect(rows, line).toMatchObject([{ name: "Lisinopril", doubt: "unsure" }]);
        expect(rows[0], line).not.toHaveProperty("said");
      }
  });

  it("shows the line of a stop that only may come beside the list's own", () => {
    const line = "Stop lisinopril if you feel dizzy.";
    const list = [h("Your medications"), p("Lisinopril 10 mg once a day")];
    expect(read(...list, h("Medication changes"), p(line))[0]!.source).toContain(line);
  });

  it("is each medicine's own where one sentence of changes names several", () => {
    const of = (line: string) => changes(line).map(({ name, said }) => [name, said]);
    expect(of("Stop lisinopril and start losartan 50 mg daily.")).toEqual([
      ["Lisinopril", "stop"],
      ["Losartan", "new"],
    ]);
    expect(of("We stopped meloxicam, sertraline and warfarin.")).toEqual([
      ["Meloxicam", "stop"],
      ["Sertraline", "stop"],
      ["Warfarin", "stop"],
    ]);
    expect(of("Because lisinopril made you cough, stop it, and start losartan 50 mg daily.")).toEqual([
      ["Lisinopril", "stop"],
      ["Losartan", "new"],
    ]);
    // A stop on a condition is of both, and one medicine's never of another spoken of beside it.
    expect(of("If you get a rash, stop lisinopril and metformin.")).toEqual([
      ["Lisinopril", undefined],
      ["Metformin", undefined],
    ]);
    expect(of("Stop taking lisinopril while you take warfarin.")).toEqual([["Lisinopril", "stop"]]);
    for (const line of [
      "Lisinopril and metformin were stopped.",
      "Stop your lisinopril and your metformin.",
      "Stop both lisinopril and metformin.",
      "Stop lisinopril, and also metformin.",
    ])
      expect(of(line), line).toEqual([
        ["Lisinopril", "stop"],
        ["Metformin", "stop"],
      ]);
    // One verb for one medicine: never of the one before it.
    for (const line of [
      "You are now on losartan and lisinopril was stopped.",
      "Take losartan, lisinopril was stopped.",
      "Losartan 50 mg and lisinopril was stopped.",
    ])
      expect(of(line), line).not.toContainEqual(["Losartan", "stop"]);
    expect(of("Lisinopril was stopped and you were started on losartan 50 mg daily.")).toEqual([
      ["Lisinopril", "stop"],
      ["Losartan", "new"],
    ]);
    expect(of("CONTINUE lisinopril 10 mg daily STOP warfarin 5 mg daily")).toEqual([
      ["Lisinopril", "continue"],
      ["Warfarin", "stop"],
    ]);
  });

  it("is none of it for a remark after the line, and is for one only spoken of", () => {
    expect(read(h("Instructions"), p("Lisinopril 10 mg daily, discussed with patient"))).toMatchObject([
      { name: "Lisinopril" },
    ]);
    expect(changes("We discussed metformin 500 mg.")).toEqual([]);
    for (const line of [
      "Warfarin was discussed.",
      "Naproxen can raise your blood pressure.",
      "Do not take levofloxacin, you had hives.",
      "We discussed stopping metformin.",
      "Avoid ibuprofen, it can raise your blood pressure.",
    ])
      expect(changes(line), line).toEqual([]);
  });

  it("gives its form and its way to no other", () => {
    const rows = medicines(
      "Sertraline 50 mg daily. You had a flu injection today.",
      "Warfarin 5 mg daily. Stop the enoxaparin injection on Friday.",
      "Amlodipine 5 mg daily. Use hydrocortisone cream on the rash.",
    );
    for (const name of ["Sertraline", "Warfarin", "Amlodipine"]) {
      const row = rows.find((one) => one.name === name);
      expect(row, name).toMatchObject({ directions: "daily." });
      expect(row, name).not.toHaveProperty("form");
    }
  });
});

describe("a portal's line of what was prescribed", () => {
  const LINES = [
    "Rx New NewMeloxicam 15 mg Tab 1 tablet orally daily #30 tablet RFx1",
    "Rx D/C DiscontinueNaproxen 500 mg Tab 1 tablet orally twice daily as needed for",
    "pain #60 tablet RFx0",
    "Rx Refill RefillMetoprolol Tartrate 25 mg Tab 1 tablet orally twice a day #180 tablet RFx3",
  ];

  it("starts, stops and refills under any heading, with its own printed lines", () => {
    expect(read(h("Assessment and Plan"), p("Knee pain", ...LINES))).toMatchObject([
      {
        name: "Meloxicam",
        strength: "15 mg",
        directions: "1 tablet orally daily",
        said: "new",
        source: LINES[0],
      },
      {
        name: "Naproxen",
        directions: "1 tablet orally twice daily as needed for pain",
        said: "stop",
        doubt: "stopped",
        source: `${LINES[1]}\n${LINES[2]}`,
      },
      { name: "Metoprolol tartrate", directions: "1 tablet orally twice a day", said: "continue" },
    ]);
  });

  it("stands over what the paper's own words say of the same medicine", () => {
    const rows = read(h("Plan"), p("Continue naproxen for now.", ...LINES));
    expect(rows.filter(({ name }) => name === "Naproxen")).toMatchObject([{ said: "stop" }]);
  });
});

describe("a name or a dose a printer writes its own way", () => {
  it("is one medicine, shown as printed", () => {
    expect(
      medicines(
        "Nitrofurantoin Monohyd/M-Cryst 100 mg capsule twice a day",
        "Losartan-",
        "hydrochlorothiazide 50-12.5 mg tablet once a day",
        "Fluticasone propion-",
        "salmeterol 250-50 mcg/dose inhaler 1 puff twice a day",
        "Lisin-",
        "opril 10 mg tablet once a day",
      ).map(({ name, source }) => [name, source]),
    ).toEqual([
      ["Nitrofurantoin", "Nitrofurantoin Monohyd/M-Cryst 100 mg capsule twice a day"],
      ["Losartan-hydrochlorothiazide", "Losartan-\nhydrochlorothiazide 50-12.5 mg tablet once a day"],
      [
        "Fluticasone-salmeterol",
        "Fluticasone propion-\nsalmeterol 250-50 mcg/dose inhaler 1 puff twice a day",
      ],
      ["Lisinopril", "Lisin-\nopril 10 mg tablet once a day"],
    ]);
  });

  it("keeps two names no list has apart", () => {
    const rows = medicines(
      "Zzyrelbo 5 gram powder mix in water daily",
      "Ferumetra 325 (65 Fe) mg tablet once a day",
    );
    expect(rows[0]).toMatchObject({
      nameRead: "Zzyrelbo",
      strength: "5 g",
      directions: "mix in water daily",
    });
  });
});
