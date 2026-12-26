import { describe, expect, test } from "vitest";

import { parseQuickEntry, type QuickEntryContext } from "../../db/schema/assistant/quickEntry";

// Lines that once saved a wrong record with no question: a dose given that wasn't, refused that was given, lost, or
// with another's amount, time or medication. Each rule is tried on more lines than the one it was found on, and on
// the near ones it must leave alone.

const names = ["Tylenol", "Metformin", "Lisinopril", "Lactulose", "Lasix"] as const;
const usual = { Tylenol: "2 tablets", Lactulose: "15 ml" } as Record<string, string>;
const context: QuickEntryContext = {
  now: new Date("2026-11-20T21:30:00.000Z"),
  timeZone: "America/Los_Angeles",
  units: { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL", energy: "kcal" },
  medications: names.map((name) => ({ id: name, name, strength: null, dose: usual[name] ?? "1 tablet" })),
  providers: [],
};

const best = (line: string) => parseQuickEntry(line, context).parts.map((part) => part.readings[0]!);
/** Each dose the line saves unless changed, as "Metformin given 1 tablet"; one that waits for an answer "asks". */
const doses = (line: string) =>
  best(line).flatMap(({ asksAmount, actions }) =>
    actions.flatMap((a) =>
      a.type === "logDose" ? [`${a.medicationId} ${a.status} ${asksAmount ? "asks" : a.amount}`] : [],
    ),
  );
const hoursOf = (line: string) =>
  best(line).flatMap(({ actions: [a] }) =>
    a?.type === "logDose"
      ? [
          new Date(a.occurredAt).toLocaleString("en-US", {
            timeZone: context.timeZone,
            weekday: "short",
            hour: "numeric",
          }),
        ]
      : [],
  );

const GIVEN = "Metformin given 1 tablet";
const REFUSED = "Metformin refused 1 tablet";

describe("a refusal", () => {
  test.each([
    "Refused metformin, was it given later?",
    "Refused metformin, was it given later",
    "Refused metformin but she denied that it was given",
    "Refused metformin but I doubt she took it",
    "Refused metformin but took it with her to the appointment",
    "Refused metformin but took it to the pharmacy",
    "Refused metformin but took it along to the appointment",
    "Refused metformin but took it along with her to church",
    "Refused metformin but took it later?",
    "Refused metformin but took it later is that right?",
    "Refused metformin but took it later did she?",
    "Refused metformin but took it do you think?",
    "Refused metformin but I doubt that it was given",
  ])("stands past a question, a denial or carrying it off: %s", (line) => {
    expect(doses(line)).toEqual([REFUSED]);
  });
  test("is a skip when it was held", () => {
    expect(doses("Held metformin, has it been given?")).toEqual(["Metformin skipped 1 tablet"]);
  });
  test.each([
    "Refused metformin but took it later",
    "Refused metformin but took it with her lunch",
    "Refused metformin but took it to help her sleep",
    "Refused metformin but took it along with her lunch",
    "Refused metformin but took it along with juice",
    "Refused metformin but took it later is that ok?",
    "Refused metformin but took it at 9 should I give another?",
    "Refused metformin but took it at 9, what do I do now?",
    "Refused metformin but took it at 9 need another?",
    "Refused metformin but she denied nausea and took it",
    "Refused metformin but took it at 9 any side effects?",
    "metformin, she said no then took it",
  ])("is taken back by a giving: %s", (line) => {
    expect(doses(line)).toEqual([GIVEN]);
  });
  test("taken back has the giving's time, on the refusal's day", () => {
    expect(hoursOf("Refused metformin at 6am, then took it at 8am")).toEqual(["Fri 8 AM"]);
    expect(hoursOf("Refused metformin yesterday at 6am, took it at 8am")).toEqual(["Thu 8 AM"]);
    expect(hoursOf("Refused metformin at 6am then took it")).toEqual(["Fri 6 AM"]);
    for (const how of ["with food", "in applesauce", "after breakfast", "again"])
      expect(hoursOf(`Refused metformin at 6am, then took it ${how} at 8am`), how).toEqual(["Fri 8 AM"]);
    expect(hoursOf("Refused metformin at 6am but took it before her appointment at 8am")).toEqual([
      "Fri 6 AM",
    ]);
  });
  test("keeps a second dose beside it", () => {
    for (const which of ["second dose of metformin later", "evening metformin", "next dose of metformin"])
      expect(doses(`Refused metformin but took her ${which}`), which).toEqual([REFUSED, GIVEN]);
  });
  test("keeps a second dose told with when or that it was", () => {
    for (const told of ["later took", "she later took", "he finally took", "she has taken"])
      expect(doses(`refused metformin but ${told} her second dose of metformin`), told).toEqual([
        REFUSED,
        GIVEN,
      ]);
  });
  test("keeps no second dose that was never or only maybe given", () => {
    for (const told of ["she never took", "she might have taken", "she will be given"])
      expect(doses(`refused metformin but ${told} her second dose of metformin`), told).toEqual([REFUSED]);
  });
  test("is only of what it names", () => {
    expect(doses("she said no to lisinopril but swallowed the lactulose, gave it")).toEqual([
      "Lisinopril refused 1 tablet",
      "Lactulose given 15 ml",
    ]);
    for (const line of ["she might have swallowed metformin", "has she swallowed metformin?"])
      expect(doses(line), line).toEqual([]);
    expect(doses("she declined metformin but took it later tylenol 2 tabs")).toEqual([
      GIVEN,
      "Tylenol given 2 tabs",
    ]);
    expect(doses("metformin she refused the walk")).toEqual([]);
    expect(doses("she refused her breakfast metformin")).toEqual([REFUSED]);
  });
  test("of a name misheard is not of the dose said after it", () => {
    expect(doses("Few rows a mide was not given at the noon round., Metformin 2 tabs")).toEqual([]);
    expect(doses("it was not given, metformin")).toEqual(["Metformin skipped 1 tablet"]);
  });
});

describe("a given dose", () => {
  test.each(["Gave metformin. Didn't.", "gave metformin, didn't", "metformin given. I didn't"])(
    "denied right after is skipped: %s",
    (line) => {
      expect(doses(line)).toEqual(["Metformin skipped 1 tablet"]);
    },
  );
  test("stands when something else didn't happen", () => {
    for (const rest of [", she didn't eat", ". Didn't help", ". She didn't sleep"])
      expect(doses(`gave metformin${rest}`), rest).toEqual([GIVEN]);
  });
  test("said with maybe is a note first; an hour said with maybe is still a dose", () => {
    expect(doses("gave metformin maybe")).toEqual([]);
    expect(doses("gave metformin at 8 maybe")).toEqual([GIVEN]);
    expect(doses("gave metformin maybe an hour ago")).toEqual([GIVEN]);
  });
  test("keeps the one before it past also actually", () => {
    expect(doses("Gave metformin and also actually lisinopril")).toEqual([
      GIVEN,
      "Lisinopril given 1 tablet",
    ]);
    expect(doses("Gave metformin, actually lisinopril")).toEqual(["Lisinopril given 1 tablet"]);
  });
  test("is logged, now, with a bowel movement or a day in its reason", () => {
    const line = "I gave her twenty mils of lactulose because she's had no bowel movement since Monday.";
    expect(doses(line)).toEqual(["Lactulose given twenty mils"]);
    expect(hoursOf(line)).toEqual(["Fri 1 PM"]);
    expect(hoursOf("gave tylenol for pain since Monday")).toEqual(["Fri 1 PM"]);
    expect(hoursOf("gave metformin on Monday")).toEqual(["Mon 1 PM"]);
    expect(best("no bm since Monday, gave lactulose").map((r) => r.kind)).toEqual(["vital", "dose"]);
    expect(doses("gave lactulose because she hasn't really had a good bowel movement")).toHaveLength(1);
    // One that happened is a vital, whatever the dose was for.
    for (const rest of [
      "had a bowel movement at 9",
      "had a large bm",
      "no fever had bm at 9",
      "no bm had bm at 9",
      "no trouble with bowel movement",
    ])
      expect(best(`gave lactulose for constipation ${rest}`)[0]!.kind, rest).toBe("vital");
  });
  test("of a tablet is one", () => {
    for (const line of ["gave her a Tylenol", "she took a tylenol for her hip", "had a tylenol"])
      expect(doses(line), line).toEqual(["Tylenol given 1 tablet"]);
    expect(doses("gave a tylenol 2 tabs")).toEqual(["Tylenol given 2 tabs"]);
    // Not where a number is told with it, which may be how many: the usual stands.
    for (const rest of [
      " x2",
      " 2",
      " this morning x2",
      " for pain x2",
      ", two",
      ", two of them",
      ", she took two",
    ])
      expect(doses(`gave a tylenol${rest}`), rest).toEqual(["Tylenol given 2 tablets"]);
    expect(doses("gave a tylenol, 2 tablets")).toEqual(["Tylenol given 2 tablets"]);
    const liquid = { id: "Liquid", name: "Tylenol", strength: null, dose: "15 ml" };
    const both = parseQuickEntry("gave a tylenol", {
      ...context,
      medications: [...context.medications, liquid],
    });
    expect(
      both.parts[0]!.readings.flatMap((r) =>
        r.actions.flatMap((a) => (a.type === "logDose" ? [a.amount] : [])),
      ),
    ).toEqual(expect.arrayContaining(["1 tablet", "15 ml"]));
    expect(doses("gave her a lactulose")).toEqual(["Lactulose given 15 ml"]);
  });
  test("never has another's amount", () => {
    expect(doses("no pain tylenol given 2 tylenol given")).toEqual([
      "Tylenol given asks",
      "Tylenol given 2 tablets",
    ]);
    expect(doses("Mom had half a Lasix, just the half Met foreman was given at 8:05 AM")).toEqual([
      "Lasix given half a tablet",
      GIVEN,
    ]);
  });
});

test("what left the body is no drink", () => {
  for (const line of ["output 300 ml", "drain output 40 ml", "emesis 200 ml coffee colored"])
    expect(
      best(line).map((r) => r.kind),
      line,
    ).toEqual(["note"]);
  for (const drink of [
    "juice 300 ml",
    "blood orange juice 300 ml",
    "water 8 oz before blood test",
    "juice 4 oz for low blood sugar",
  ])
    expect(
      best(drink).map((r) => r.kind),
      drink,
    ).toEqual(["nutrition"]);
});

describe("two medications joined by plus, with or the like", () => {
  const JOINS = ["plus", "with", "along with", "together with", "y", "con", "más"];
  test("are two doses, each with its own amount", () => {
    for (const join of JOINS) {
      expect(doses(`gave metformin ${join} lisinopril`), join).toEqual([GIVEN, "Lisinopril given 1 tablet"]);
      expect(doses(`gave 2 tylenol ${join} 1/2 tablet of lisinopril at 8`), join).toEqual([
        "Tylenol given 2 tablets",
        "Lisinopril given 1/2 tablet",
      ]);
      expect(doses(`refused metformin ${join} lisinopril`), join).toEqual([
        REFUSED,
        "Lisinopril refused 1 tablet",
      ]);
    }
    expect(doses("gave tylenol plus lisinopril plus metformin")).toHaveLength(3);
  });
  test("share a time said once at the end", () => {
    for (const join of ["and", "with", "plus", "&"])
      expect(hoursOf(`gave metformin ${join} lasix at 8am`), join).toEqual(["Fri 8 AM", "Fri 8 AM"]);
    expect(hoursOf("gave metformin and lasix and lisinopril at 8am")).toEqual(Array(3).fill("Fri 8 AM"));
    // A time or a verb of its own, or "then", keeps them apart.
    for (const rest of [
      "and then lasix at 8am",
      "and at 8am lasix",
      "and gave lasix at 8am",
      "and she had her lasix at 8am",
    ])
      expect(hoursOf(`gave metformin ${rest}`), rest).toEqual(["Fri 1 PM", "Fri 8 AM"]);
    // The day a reason began is neither's.
    expect(hoursOf("gave metformin and lasix at 8am for swelling since Monday")[0]).toMatch(/^Fri/);
    // Nor is it the first's where more is told of that one, which may say when.
    for (const first of [
      "metformin now",
      "metformin right now",
      "metformin at lunch",
      "metformin with dinner",
    ])
      expect(hoursOf(`gave ${first} and lasix at 8am`), first).not.toEqual(["Fri 8 AM", "Fri 8 AM"]);
    for (const line of ["just gave metformin", "currently giving metformin", "gave her lunchtime metformin"])
      expect(hoursOf(`${line} and lasix at 6am`), line).not.toEqual(["Fri 6 AM", "Fri 6 AM"]);
  });

  test("are both kept when one asks its amount, each amount offered once", () => {
    expect(doses("gave a few metformin with 1 lasix")).toEqual([
      "Metformin given asks",
      "Lasix given 1 tablet",
    ]);
    expect(doses("gave metformin with 1 or 2 lasix")).toEqual([
      "Metformin given 1 tablet",
      "Lasix given asks",
    ]);
    const [asked] = parseQuickEntry("gave metformin 1 tab or 1 tablet with lasix", context).parts;
    expect(asked!.readings.flatMap((r) => r.amountChoice ?? [])).toHaveLength(1);
    expect(doses("gave metformin 1 maybe 2 with lasix")).toEqual([
      "Metformin given asks",
      "Lasix given 1 tablet",
    ]);
    expect(doses("gave metformin for her sugar with lasix")).toEqual([
      "Metformin given 1 tablet",
      "Lasix given 1 tablet",
    ]);
  });

  test("only the first is held where more is told of the second", () => {
    expect(doses("held lasix with metformin still going")).toEqual(["Lasix skipped 1 tablet"]);
  });
  test("are none when asked or planned", () => {
    expect(doses("will give tylenol with lisinopril")).toEqual([]);
    for (const rest of ["not yet", "due at 8pm", "still due", "tomorrow", "when she wakes"])
      expect(doses(`gave metformin with lisinopril ${rest}`), rest).not.toContain(
        "Lisinopril given 1 tablet",
      );
    expect(doses("did I give tylenol with lisinopril?")).not.toContain("Lisinopril given 1 tablet");
  });
  test("what a dose was taken with is no medication", () => {
    expect(doses("gave metformin with food")).toEqual([GIVEN]);
    expect(doses("gave metformin with 240 ml of water")).toEqual([GIVEN]);
  });
});
