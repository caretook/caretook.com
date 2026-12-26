import { expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// The rule for a dose's amount, over lines made from its parts rather than a list of wordings: the amount said is
// read whole, on the medication it was said of, or it is asked for. Plain lines never ask.

const MET = "0190a0a0-0000-7000-8000-000000000001";
const LIS = "0190a0a0-0000-7000-8000-000000000002";
const context: QuickEntryContext = {
  now: new Date("2026-11-20T06:30:00.000Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: [
    { id: MET, name: "Metformin", strength: "500 mg", dose: "2 tablets" },
    { id: LIS, name: "Lisinopril", strength: "10 mg", dose: "1 tablet" },
  ],
  providers: [],
};

/** Each dose the line saves unless changed: its medication and amount, "asks" for one that waits. */
const doses = (line: string) =>
  parseQuickEntry(line, context).parts.flatMap(({ readings: [top] }) =>
    top!.actions.flatMap((action) =>
      action.type === "logDose"
        ? [[action.medicationId, top!.asksAmount ? "asks" : action.amount] as const]
        : [],
    ),
  );

const WHEN = [
  ...["", "at 8", "at 8:30 pm", "around 9", "this morning", "half an hour ago", "2 hours ago", "before bed"],
  ...["at a quarter past 8", "30 minutes before dinner"],
];
const WHY = [
  ...["", "with food", "for pain", "for pain 4/5", "with half a glass of water", "crushed in applesauce"],
  ...["and she ate half her lunch", "and pain 5", "and bp 120/80"],
];
const around = WHEN.flatMap((when) => WHY.map((why) => (when + " " + why).trim()));

test("a plain amount is read, whatever else the line tells", () => {
  const wrong = around.flatMap((rest) =>
    ["1 tablet", "2 tablets", "half a tablet", "one tablet", "500 mg"].flatMap((amount) =>
      [`gave metformin ${amount} ${rest}`, `gave ${amount} of metformin ${rest}`].filter((line) => {
        const [dose, ...more] = doses(line);
        return more.length > 0 || dose?.[0] !== MET || dose[1] !== amount;
      }),
    ),
  );
  expect(wrong).toEqual([]);
});

test.each(["1 1/2", "1½", "1-1/2", "one and a half", "1 and 1/2"])(
  "an amount with a half is read whole or asked for: %s",
  (amount) => {
    const wrong = [...around, "a day", "the usual", "slowly", "and a nap", "room 4", "to be safe"].flatMap(
      (rest) =>
        [
          `gave metformin ${amount} tablets ${rest}`,
          `gave ${amount} tablets of metformin ${rest}`,
          `gave metformin ${amount} ${rest}`,
          `gave ${amount} metformin ${rest}`,
        ].filter((line) => {
          const [dose, ...more] = doses(line);
          return (
            more.length > 0 || dose?.[0] !== MET || ![`${amount} tablets`, "asks"].includes(dose[1] ?? "")
          );
        }),
    );
    expect(wrong).toEqual([]);
  },
);

test("a range, or a half given besides, is asked for", () => {
  const ranges = [
    "1-2",
    "1/2-1",
    "1 to 2",
    "1 or 2",
    "one or two",
    "half to one",
    "1 maybe 2",
    "1-1½",
  ].flatMap((range) => [`${range} tablets`, range]);
  const later = [
    "and another half",
    "and later a half",
    "plus another half",
    "and half crushed",
    "and dad gave a half",
  ];
  const lines = ["", "at 8", "crushed", "with food", "for pain", "slowly", "a day"].flatMap((rest) => [
    ...ranges.map((range) => `gave metformin ${range} ${rest}`),
    ...later.map((half) => `gave metformin 1 tablet ${half} ${rest}`),
  ]);
  expect(lines.filter((line) => doses(line).every(([, amount]) => amount !== "asks"))).toEqual([]);
});

test("no amount is saved on the other of two medications, and neither is dropped unasked", () => {
  const amounts = ["", "1 tablet", "3 tablets", "1 1/2 tablets"];
  const wrong = ["and", "&", ",", "then", "plus", "with", "along with", "y", "con"].flatMap((joiner) =>
    amounts.flatMap((a) =>
      amounts.flatMap((b) =>
        [
          `gave metformin ${a} ${joiner} lisinopril ${b}`,
          `gave ${a && `${a} of`} metformin ${joiner} ${b && `${b} of`} lisinopril`,
        ].filter((line) => {
          const read = doses(line);
          if (read.some(([, amount]) => amount === "asks")) return false;
          const said = new Map(read);
          return said.get(MET) !== (a || "2 tablets") || said.get(LIS) !== (b || "1 tablet");
        }),
      ),
    ),
  );
  expect(wrong).toEqual([]);
});

/** Times, readings and scores, as they are said and as they are typed bare. */
const SAID = [
  ...["at seven thirty", "at nine oh five", "around half past six", "by six thirty", "at quarter to nine"],
  ...["ten minutes ago", "twenty five minutes ago", "five or ten minutes ago", "two to three hours ago"],
  ...["pulse seventy two", "her heart rate was one ten", "temp ninety nine point one", "oxygen ninety six"],
  ...[
    "bp one thirty over eighty",
    "blood sugar one hundred ten",
    "weight one forty two",
    "she weighs one fifty",
  ],
  ...["pain four", "pain level seven", "pain five out of ten", "at eight ten minutes ago", "hr eighty four"],
  ...["730", "at 730", "1015", "0800", "@ 915", "2130", "at eight 730"],
];

test("a number said in words, or a bare time, beside a dose is no doubt of its amount", () => {
  const wrong = SAID.flatMap((rest) => {
    const none = [`gave metformin ${rest}`, `gave her the metformin ${rest}`].map((line) => [
      line,
      "2 tablets",
    ]);
    const said = ["1 tablet", "one tablet", "half a tablet", "one and a half tablets"].flatMap((amount) => [
      [`gave metformin ${amount} ${rest}`, amount],
      [`gave ${amount} of metformin ${rest}`, amount],
      [`gave ${amount} of metformin and ${rest}`, amount],
    ]);
    const counts = [
      [`gave metformin one ${rest}`, "one tablet"],
      [`gave metformin 1 ${rest}`, "1 tablet"],
      [`gave metformin one and a half ${rest}`, "one and a half tablets"],
    ];
    return [...none, ...said, ...counts].filter(([line, amount]) => {
      const read = doses(line!);
      return read.length !== 1 || read[0]![0] !== MET || read[0]![1] !== amount;
    });
  });
  expect(wrong).toEqual([]);
});

test("a bare number that may be a strength still asks", () => {
  for (const line of [
    "gave metformin 850",
    "gave metformin 1000",
    "gave lisinopril 145",
    "gave metformin 1500",
  ])
    expect(doses(line), line).toEqual([[expect.any(String), "asks"]]);
});

test("one of two is one, and how many there were stays in the note", () => {
  const lines = [
    ...["gave 1 of 2 tablets of metformin", "gave metformin 1 of the 2", "took 1 of her 2 metformin at 8"],
    ...["gave 1 out of 2 tablets of metformin this morning", "gave metformin 1 of 3 tablets, pulse 72"],
  ];
  for (const line of lines) {
    expect(doses(line), line).toEqual([[MET, "1 tablet"]]);
    const action = parseQuickEntry(line, context).parts[0]!.readings[0]!.actions[0];
    const note = action?.type === "logDose" ? action.note : null;
    expect(note, line).toMatch(/1 (?:out )?of (?:the |her )?[23]/);
  }
  for (const line of [
    "one of two metformin given",
    "gave mom 1 of 2 metformin",
    "gave only 1 of 2 metformin",
  ])
    expect(doses(line)[0]?.[1], line).toMatch(/^(?:1|one) tablet$/);
  // A dose's place among several is no count.
  expect(doses("gave metformin 2 of 3 doses")).not.toEqual([[MET, "2 tablets"]]);
});

test("a dose that asks offers the amounts the line said first, then the usual one", () => {
  const chips = (line: string) =>
    parseQuickEntry(line, context).parts[0]!.readings.flatMap((r) => r.amountChoice ?? []);
  expect(chips("gave metformin 1 tablet and another half")).toEqual(["1 tablet", "2 tablets"]);
  expect(chips("gave metformin one or two tablets at 8")).toEqual(["one tablet", "two tablets"]);
  expect(chips("gave metformin 1-3 tablets")).toEqual(["1 tablet", "3 tablets", "2 tablets"]);
  expect(chips("gave metformin one and a half slowly")).toEqual(["one and a half tablets", "2 tablets"]);
  expect(chips("gave metformin 850")).toEqual(["2 tablets"]);
});

test("a range between two amounts asks with both ends, however large and wherever it stands", () => {
  const insulin = { id: "0190a0a0-0000-7000-8000-000000000003", name: "Insulin glargine", dose: "10 units" };
  const withInsulin = {
    ...context,
    medications: [...context.medications, { ...insulin, strength: "100 units/ml" }],
  };
  const lines = ["between 10 and 12 units", "between ten and twelve units", "10-12 units"].flatMap(
    (range) => [
      ...[`gave insulin ${range}`, `gave ${range} of insulin`, `she had ${range} of insulin at 8`],
      ...[`${range} of insulin`, `insulin ${range}`, `I gave her insulin, ${range}`],
      ...[`${range} of insulin given, she was dizzy`, `her sugar was high so I gave ${range} of insulin`],
    ],
  );
  for (const line of lines) {
    const part = parseQuickEntry(line, withInsulin).parts.find((p) => p.readings[0]!.kind === "dose");
    expect(part?.readings[0]!.asksAmount, line).toBe(true);
    expect(
      part!.readings.flatMap((r) => r.amountChoice ?? []),
      line,
    ).toEqual(["10 units", "12 units"]);
  }
  // Two hours with no unit are when.
  expect(doses("gave metformin between 8 and 9")).toEqual([[MET, "2 tablets"]]);
});

test("a score or a share of something else is never the dose's count", () => {
  for (const why of [
    ...["for her knee 3 out of 10", "she rated it 3 out of 10", "for discomfort three out of ten"],
    ...["she ate 2 of 3 meals", "after 2 of 3 meals", "she answered 2 of 5 questions", "2 of 3 meals eaten"],
  ]) {
    expect(doses(`gave metformin ${why}`), why).toEqual([[MET, "2 tablets"]]);
    expect(doses(`gave metformin 1 tablet ${why}`), why).toEqual([[MET, "1 tablet"]]);
  }
});

test("a liquid's measure is the dose, but for what it was taken with", () => {
  const liquids = {
    ...context,
    medications: [
      ...context.medications,
      { id: "0190a0a0-0000-7000-8000-000000000004", name: "Milk of Magnesia", strength: null, dose: "15 ml" },
      { id: "0190a0a0-0000-7000-8000-000000000005", name: "Lactulose", strength: null, dose: "15 ml" },
    ],
  };
  const amountOf = (line: string) => {
    const [action] = parseQuickEntry(line, liquids).parts[0]!.readings[0]!.actions;
    return action?.type === "logDose" ? action.amount : undefined;
  };
  for (const line of ["gave 30 ml milk of magnesia", "gave her 30 ml of milk of magnesia for constipation"])
    expect(amountOf(line), line).toBe("30 ml");
  for (const after of ["am dose", "pm", "lunch", "lunch at 12", "empty stomach", "bottle is almost empty"])
    expect(amountOf(`gave lactulose 20 ml ${after}`), after).toBe("20 ml");
  for (const line of [
    "with 20 ml dose",
    "with 20 ml po",
    "with 20 ml daily",
    "in 20 ml syringe",
    "20 ml juice",
  ])
    expect(amountOf(`gave lactulose ${line}`), line).toBe("20 ml");
  for (const drink of [
    "and 240 ml water",
    ", 30 ml water",
    "with 100 ml orange juice",
    "and 100 ml cold water",
    "with 200 ml ginger ale",
    "then 60 ml flush",
    "30 ml water flush",
    "1 tbsp applesauce",
    "and 45 g lunch",
  ]) {
    expect(amountOf(`gave metformin 1 tablet ${drink}`), drink).toBe("1 tablet");
    expect(amountOf(`gave lactulose 20 ml ${drink}`), drink).toBe("20 ml");
  }
  expect(amountOf("gave metformin with about 100 ml water")).toBe("2 tablets");
  expect(amountOf("gave lactulose with 240 ml water")).toBe("15 ml");
  for (const rest of [
    "pm 5 ml spilled",
    "bottle has 100 ml left",
    "pm with 100 ml water",
    "dinner with 240 ml of water",
  ])
    expect(["20 ml", null], rest).toContain(amountOf(`gave lactulose 20 ml ${rest}`));
  // A drink said before its measure: the first measure is the dose's.
  for (const rest of [
    "flush 30 ml",
    "flush with 30 ml",
    "water 240 ml",
    "prune juice 120 ml",
    "flush 30 ml water",
  ]) {
    expect(amountOf(`gave lactulose 10 ml ${rest}`), rest).toBe("10 ml");
    expect(amountOf(`gave metformin 1 tablet ${rest}`), rest).toBe("1 tablet");
  }
  expect(amountOf("gave 2 tbsp water 10 ml lactulose")).toBe("10 ml");
  // Right after the name it is the dose's, whatever stands between the drink and its measure.
  for (const rest of ["water about 240 ml", "flush - 30 ml", "flush tube with 30 ml", "water at 8 240 ml"])
    expect(["10 ml", null], rest).toContain(amountOf(`gave lactulose 10 ml ${rest}`));
  expect(["20 ml", null]).toContain(amountOf("gave lactulose with 240 ml water 20 ml"));
  expect(amountOf("gave metformin with 200 ml milk")).toBe("2 tablets");
  // With a word between the name and its amount, nothing says which measure is the drink's: it asks (B-4046).
  for (const lead of ["at 8", "today", "this morning"])
    expect(amountOf(`gave lactulose ${lead} 15 ml water about 240 ml`), lead).toBeNull();
  // The dose's own count, before the name or after the drink, settles it (B-4047).
  expect(amountOf("gave 2 tablets of metformin 240 ml water")).toBe("2 tablets");
  expect(amountOf("gave 1 tablet metformin 1 tbsp applesauce")).toBe("1 tablet");
  expect(amountOf("gave 15 ml lactulose 100 ml juice")).toBe("15 ml");
  expect(amountOf("gave metformin 240 ml water 1 tablet")).toBe("1 tablet");
  // A count of something else in the drink is never the dose: it asks.
  for (const rest of ["with 2 drops of lemon juice", "containing 500 mg sodium"])
    expect(amountOf(`gave lactulose 15 ml water ${rest}`), rest).toBeNull();
  // Nothing says which the 10 ml is: it stays what was typed.
  expect(amountOf("gave metformin 10 ml water after")).toBe("10 ml");
  expect(amountOf("gave lactulose with 240 ml of water")).toBe("15 ml");
});

test("a reading said before its label is kept when a small number in words follows", () => {
  const vitals = (line: string) =>
    parseQuickEntry(line, context).parts.flatMap(({ readings: [top] }) =>
      top!.actions.flatMap((action) =>
        action.type === "logVital" ? action.readings.map((r) => r.type) : [],
      ),
    );
  for (const line of [
    ...["142 weight one pound down", "142 weight three days ago", "72 heart rate two times today"],
    ...["98.6 temp two loose stools", "101 temp one metformin given", "16 respirations nine pm"],
    ...["220 glucose forty five carbs", "150 weight one hundred fifty two last week"],
  ])
    expect(vitals(line), line).toHaveLength(1);
});

test("two readings in a row each keep their own number, whatever number in words follows", () => {
  const values = (line: string) =>
    parseQuickEntry(line, context).parts.flatMap(({ readings: [top] }) =>
      top!.actions.flatMap((action) =>
        action.type === "logVital" ? action.readings.map((r) => ("value" in r ? r.value : null)) : [],
      ),
    );
  expect(values("72 pulse 98 oxygen seventy percent")).toEqual([72, 98]);
  expect(values("220 glucose 72 pulse ninety eight oxygen")).toEqual([220, 72]);
  expect(values("98 oxygen 72 pulse sixty earlier")).toEqual([98, 72]);
  expect(values("this morning 220 glucose forty five carbs")).toEqual([220]);
});

test("a later piece about doses to come, stock, meals or hours leaves a sure amount alone", () => {
  for (const after of [
    ...["will give 2 more at 8", "can have 2 more at 8", "one more tomorrow", "2 more pills left"],
    ...["need 2 more tablets from pharmacy", "lunch half eaten", "breakfast 1/2 eaten", "make dinner for 4"],
    ...["make 2 calls", "actually has 2 bruises", "nurse here 1-3", "napped from 1-3"],
    ...["next dose 2 tablets at 8", "2 tablets due at 8", "10 pills in the bottle", "dropped 1 tablet"],
  ])
    expect(doses(`gave metformin 1 tablet, ${after}`), after).toEqual([[MET, "1 tablet"]]);
  for (const after of [
    "no make it 3",
    "actually gave 2",
    "at lunch 2 more tablets",
    "Will gave another half",
    "actually mom took 2",
  ])
    expect(doses(`gave metformin 1 tablet, ${after}`), after).toEqual([[MET, "asks"]]);
});

test("a time of day before or after the amount is no doubt, whatever its shape", () => {
  for (const line of ["gave metformin at 830 1 tablet", "gave metformin at seven, 1 tablet"])
    expect(doses(line), line).toEqual([[MET, "1 tablet"]]);
  expect(doses("gave lisinopril 1900")).toEqual([[LIS, "1 tablet"]]);
});

test("the part or amount said again after a comma is no more of it", () => {
  expect(doses("mom had half a lisinopril, just the half.")).toEqual([[LIS, "half a tablet"]]);
  expect(doses("gave metformin last night, the full 2 tablets")).toEqual([[MET, "2 tablets"]]);
  expect(doses("gave metformin last night, the full 3 tablets")).toEqual([[MET, "asks"]]);
  expect(doses("gave metformin 3 tablets, the full 3 tablets")).toEqual([[MET, "3 tablets"]]);
});

test("a part of the dose that was lost is never more of it", () => {
  for (const lost of [
    "half of it was spat out",
    "half of it fell on the floor",
    "half of it she dropped",
    "half of it was not taken",
    "half of it wasn't given",
    "half of it is in the cup",
    "half of it on the floor",
    "half of the metformin was not taken",
  ])
    expect(["1 tablet", "asks"], lost).toContain(doses(`gave metformin 1 tablet and ${lost}`)[0]![1]);
  expect(doses("gave metformin a tablet and a half of it")).toEqual([[MET, "a tablet and a half"]]);
  for (const rest of ["", " in applesauce", " to mom", " at 8"])
    expect(doses(`gave a tablet and a half of metformin${rest}`), rest).toEqual([
      [MET, "a tablet and a half"],
    ]);
});

test("a half-hour is a time, and a half-tablet half a tablet", () => {
  for (const span of ["a half-hour before dinner", "a quarter-hour ago"])
    expect(doses(`gave metformin ${span}`), span).toEqual([[MET, "2 tablets"]]);
  for (const time of ["half an hour ago", "a quarter to 8", "half past 7", "a quarter past 8"])
    expect(["1 tablet", "asks"], time).toContain(doses(`gave metformin 1 tablet and ${time}`)[0]![1]);
  expect(doses("gave metformin a tablet and a half an hour ago")).toEqual([[MET, "a tablet and a half"]]);
  // The word's own unit is kept, whatever the usual dose is counted in (B-4057).
  for (const part of ["a half-tablet", "a half-capsule", "half-tab"])
    expect(doses(`gave metformin ${part}`), part).toEqual([[MET, part]]);
});

test("a sugar in mmol/L before its label is kept, whatever is counted after it", () => {
  const mmol = { ...context, units: { ...context.units, glucose: "mmol/L" as const } };
  const read = (line: string) => parseQuickEntry(line, mmol).parts[0]!.readings[0]!.kind;
  expect(read("5 glucose forty five grams carbs")).toBe("vital");
});

test("each medication a dose may be of asks for its own amount", () => {
  const two = ["Metoprolol tartrate", "Metoprolol succinate"].map((name) => ({
    id: name,
    name,
    strength: null,
    dose: "1 tablet",
  }));
  const [part] = parseQuickEntry("gave metoprolol 1 tablet and another half", {
    ...context,
    medications: two,
  }).parts;
  const asking = part!.readings.filter((r) => r.asksAmount).flatMap((r) => r.actions);
  expect(asking.map((a) => a.type === "logDose" && a.medicationId).sort()).toEqual(
    two.map((m) => m.id).sort(),
  );
});
