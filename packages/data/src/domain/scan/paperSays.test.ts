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
    "Stop lisinopril, if you feel dizzy, and do not start it again.",
    "Stop lisinopril and take no more if you get a rash.",
    "Stop lisinopril, but if your pressure goes over 160 you should not take it.",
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
    "Stop lisinopril, but if your pressure goes over 160 start taking it.",
    "Stop lisinopril, but if your pressure goes over 160 take it.",
    "Stop lisinopril, but if your pressure goes over 160 you can start taking it.",
    "Stop lisinopril and take no more unless your doctor says so.",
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

  it.each([
    "Do not stop taking lisinopril.",
    "Don't stop lisinopril.",
    "Never stop lisinopril without asking us.",
    "Do not miss a dose or stop lisinopril.",
    "Lisinopril should not be stopped suddenly.",
    "No deje de tomar lisinopril.",
    "Do not withhold lisinopril.",
    "No descontinúe lisinopril.",
  ])("goes on where the paper says not to stop it: %s", (line) => {
    expect(changes(line)).toMatchObject([{ name: "Lisinopril", said: "continue" }]);
    const list = [h("Your medications"), p("Lisinopril 10 mg once a day")];
    // Under this heading a stop is taken: "Stop lisinopril." there stops the one on the list.
    expect(read(...list, h("What to do next"), p(line))[0]).not.toMatchObject({ doubt: "stopped" });
  });

  it("is neither where a stop is only spoken of, and is stopped on a condition not meant of 'not'", () => {
    for (const line of [
      "Ask your doctor before you stop warfarin.",
      "Pregunte antes de suspender warfarin.",
    ]) {
      expect(changes(line), line).toHaveLength(1);
      expect(changes(line)[0], line).not.toHaveProperty("said");
      expect(read(h("Instructions"), p(line)), line).toEqual([]);
    }
    expect(changes("Before surgery, stop warfarin.")).toMatchObject([{ said: "stop" }]);
    expect(changes("If you have not stopped lisinopril, stop it now.")).toMatchObject([{ said: "stop" }]);
  });

  it("is said of the medicine it is meant of, and of each that it is", () => {
    const of = (line: string) => changes(line).map(({ name, said }) => [name, said]);
    expect(of("Hold warfarin tonight and do not stop metformin.")).toEqual([
      ["Warfarin", "hold"],
      ["Metformin", "continue"],
    ]);
    for (const line of [
      "Warfarin is on hold and metformin is unchanged.",
      "Warfarin is on hold, metformin stays the same.",
      "Warfarin is on hold, metformin: unchanged.",
      "Warfarin is on hold and metformin (unchanged).",
      "Hold warfarin, metformin - no change.",
    ])
      expect(of(line), line).toEqual([["Warfarin", "hold"]]);
    for (const line of [
      "Stop lisinopril, metformin - same as before.",
      "Stop lisinopril, metformin: continue as before.",
    ])
      expect(of(line), line).toEqual([["Lisinopril", "stop"]]);
    for (const line of [
      "Stop ibuprofen and naproxen, may cause bleeding.",
      "Stop ibuprofen and naproxen, no change to the rest.",
      "Stop ibuprofen and naproxen (can hurt your kidneys).",
      "Stop ibuprofen 200 mg and naproxen 500 mg, can be restarted Monday.",
    ])
      expect(of(line), line).toEqual([
        ["Ibuprofen", "stop"],
        ["Naproxen", "stop"],
      ]);
    expect(of("Keep taking your other medicines (metformin and sertraline) the same way.")).toEqual([
      ["Metformin", "continue"],
      ["Sertraline", "continue"],
    ]);
    for (const line of [
      "In the hospital, lisinopril and metformin were stopped.",
      "On Monday lisinopril and metformin were stopped.",
      "Your home medicines lisinopril and metformin were stopped.",
      "Lisinopril and metformin have both been stopped.",
      "Lisinopril y metformin han sido suspendidos.",
      "Because lisinopril and metformin made you dizzy, stop them.",
      "Because lisinopril and metformin made you dizzy, stop these two medicines.",
      "At your new clinic visit, lisinopril and metformin were stopped.",
      "To lower your potassium, lisinopril and metformin were stopped.",
      "Your list has changed: lisinopril and metformin were stopped.",
    ])
      expect(of(line), line).toEqual([
        ["Lisinopril", "stop"],
        ["Metformin", "stop"],
      ]);
    // An order right before the first name is its own.
    expect(of("Increase lisinopril and metformin were stopped.")).toEqual([
      ["Lisinopril", "change"],
      ["Metformin", "stop"],
    ]);
    for (const them of ["them", "them both", "these two", "the two"])
      expect(
        of(
          `Because ibuprofen and naproxen hurt your stomach, stop ${them}, and start metformin 500 mg daily.`,
        ),
        them,
      ).toEqual([
        ["Ibuprofen", "stop"],
        ["Naproxen", "stop"],
        ["Metformin", "new"],
      ]);
  });

  it("is no start where the paper says not to, and is one where it only says later", () => {
    const list = [h("Your medications"), p("Lisinopril 10 mg once a day")];
    for (const line of [
      "Do not start losartan instead of lisinopril.",
      "Do not start losartan 50 mg daily.",
      "Don't start taking losartan 50 mg daily.",
      "Do not start losartan 50 mg daily without talking to your doctor.",
      "Do not start losartan 50 mg daily unless your doctor tells you to.",
    ])
      for (const heading of ["Medication changes", "What to do next"]) {
        expect(read(h(heading), p(line)), `${heading}: ${line}`).toEqual([]);
        const rows = read(...list, h(heading), p(line));
        expect(rows, `${heading}: ${line}`).toMatchObject([{ name: "Lisinopril" }]);
        expect(rows[0], `${heading}: ${line}`).not.toHaveProperty("said");
      }
    expect(read(...list, h("Medication changes"), p("Do not start lisinopril again."))).toMatchObject([
      { name: "Lisinopril", said: "stop" },
    ]);
    for (const line of [
      "Do not start losartan until Monday.",
      "Do not start losartan 50 mg daily without food.",
      "Any new medicines? No, start losartan 50 mg daily.",
    ])
      expect(changes(line), line).toMatchObject([{ name: "Losartan", said: "new" }]);
  });

  it("ends the medicine another is taken instead of, and leaves those words out of how to take it", () => {
    for (const instead of ["instead of lisinopril.", "in place of your lisinopril."])
      expect(changes(`Start losartan 50 mg daily ${instead}`)).toMatchObject([
        { name: "Losartan", said: "new", directions: "daily", source: "Start losartan 50 mg daily" },
        { name: "Lisinopril", said: "stop" },
      ]);
    for (const order of ["Do not take", "Never take", "Don't use", "Avoid"])
      expect(changes(`${order} losartan instead of lisinopril.`), order).toEqual([]);
    expect(changes("No tome losartan en lugar de lisinopril.")).toEqual([]);
    expect(changes("Never take losartan or metformin instead of lisinopril.")).toEqual([]);
    // The one that takes its place is named with no dose too.
    expect(changes("Take losartan instead of lisinopril.")).toMatchObject([
      { name: "Losartan", doubt: "unsure" },
      { name: "Lisinopril", said: "stop" },
    ]);
  });

  it("stops the one said so with no verb among changes told side by side, and no other", () => {
    const said = (line: string) => changes(line).map(({ name, said: what }) => [name, what]);
    expect(said("Lisinopril stopped, metformin unchanged.")).toEqual([["Lisinopril", "stop"]]);
    expect(said("Lisinopril and metformin unchanged, warfarin stopped.")).toEqual([["Warfarin", "stop"]]);
    expect(said("Lisinopril and warfarin stopped, metformin 500 mg twice a day.")).toEqual([
      ["Lisinopril", "stop"],
      ["Warfarin", "stop"],
      ["Metformin", undefined],
    ]);
    expect(said("Lisinopril stopped, metformin held.")).toEqual([
      ["Lisinopril", "stop"],
      ["Metformin", "hold"],
    ]);
    for (const line of [
      "last week but restarted today",
      "last week, restarted today",
      "last week, started again today",
    ])
      expect(said(`Lisinopril stopped ${line}, metformin unchanged.`), line).toEqual([]);
    expect(said("Continue metformin and warfarin, lisinopril stopped.")).toEqual([
      ["Metformin", "continue"],
      ["Warfarin", "continue"],
      ["Lisinopril", "stop"],
    ]);
  });

  it("ends it under any heading, where the paper says to start the other", () => {
    const list = [h("Your medications"), p("Lisinopril 10 mg once a day")];
    const under = (line: string) => read(...list, h("What to do next"), p(line));
    expect(under("Start losartan 50 mg daily instead of lisinopril.")).toMatchObject([
      { name: "Lisinopril", said: "stop", doubt: "stopped" },
      { name: "Losartan", said: "new", directions: "daily" },
    ]);
    // Why it is taken, and from today, leave it a lasting swap.
    for (const line of [
      "Start losartan 50 mg daily instead of lisinopril for your blood pressure.",
      "For your blood pressure, start losartan 50 mg daily instead of lisinopril.",
      "Start losartan 50 mg daily instead of lisinopril today.",
      "Empiece losartan 50 mg por la mañana en lugar de lisinopril.",
    ])
      expect(under(line)[0], line).toMatchObject({ name: "Lisinopril", said: "stop" });
    for (const line of [
      "Some people take losartan 50 mg daily instead of lisinopril.",
      "You can take losartan instead of lisinopril.",
      "If you cough, start losartan instead of lisinopril.",
      "Start losartan instead of lisinopril for 2 weeks.",
      "Start losartan instead of lisinopril for pain.",
      "Start losartan instead of lisinopril for one whole month.",
      "Start losartan instead of lisinopril just for today.",
      "Start losartan instead of lisinopril until Monday.",
      "Start losartan as needed instead of lisinopril.",
      "Start losartan instead of lisinopril tonight.",
      "Start losartan instead of lisinopril from Monday.",
      "Ask your doctor about starting losartan instead of lisinopril.",
      "Your doctor will decide whether to start losartan instead of lisinopril.",
    ])
      expect(under(line)[0], line).not.toHaveProperty("said");
  });

  it("is read behind a reason that names another's medicine, and never cuts a list of names", () => {
    expect(changes("Because your mother takes warfarin, ibuprofen was stopped.")).toMatchObject([
      { name: "Ibuprofen", said: "stop" },
    ]);
    expect(changes("Because your lisinopril, losartan and metformin were stopped, call us.")).toHaveLength(3);
  });

  it("raises no doubt on another medicine of its sentence", () => {
    const rows = read(
      h("Your medications"),
      p("Lisinopril 10 mg once a day", "Losartan 50 mg once a day"),
      h("Medication changes"),
      p("Stop lisinopril and take losartan 50 mg daily."),
    );
    expect(rows.find(({ name }) => name === "Losartan")!.source).toBe("Losartan 50 mg once a day");
    expect(changes("Stop lisinopril and take losartan 50 mg daily.")[1]!.source).toBe(
      "take losartan 50 mg daily.",
    );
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
