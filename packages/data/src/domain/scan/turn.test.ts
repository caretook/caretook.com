import type { TurnLook, TurnSpec, TurnState } from "./turn";

import { describe, expect, it } from "vitest";
import { addsRelease } from "./drugMatch";
import { NOT_TURNED, turnAgain, turnReading, turnStep } from "./turn";

type Key = "name" | "strength" | "prescriberName" | "pharmacyName" | "rxNumber" | "quantity";
const SPEC: TurnSpec<Key> = {
  vital: ["name", "strength"],
  links: ["prescriberName", "pharmacyName"],
  filled: ["rxNumber", "quantity"],
  safe: ["quantity"],
  signs: ["rxNumber", "prescriberName"],
  more: addsRelease,
};
type Values = Partial<Record<Key, string>>;
/** A look that reads these values, `doubt` those it isn't sure of. */
const look = (values: Values, doubt: Key[] = [], more: Partial<TurnLook<Key>> = {}): TurnLook<Key> => ({
  reading: { values, unsure: [], ...(doubt.length && { doubt }) },
  ...more,
});

/** A scan told what it sees, a tick every 200 ms. */
const scan = () => {
  let state: TurnState<Key> = NOT_TURNED;
  let at = 0;
  const step = (seen: TurnLook<Key> | undefined, words: number) => {
    at += 200;
    state = turnStep(SPEC, state, { at, words, ...(seen && { look: seen }) });
    return state;
  };
  return {
    see: (...looks: TurnLook<Key>[]) => looks.map((one) => step(one, 12)).at(-1)!,
    hold: (ms: number, words = 12) => {
      for (let gone = 0; gone < ms; gone += 200) step(undefined, words);
      return state;
    },
    read: () => turnReading(SPEC, state),
    goOn: () => (state = turnAgain(SPEC, state)),
    now: () => state,
  };
};

const NAME = { name: "Lisinopril", strength: "10 mg" };
const LINKS = { prescriberName: "Dr. A. Placeholder", pharmacyName: "Maple Example Pharmacy" };

describe("a bottle's turn", () => {
  it("ends at once when name and strength were seen twice and both links guessed, and changes no more", () => {
    const turn = scan();
    turn.see(look({ ...NAME, ...LINKS }));
    expect(turn.now().phase).toBe("turning");
    expect(turn.see(look(NAME))).toMatchObject({ phase: "decided", why: "all" });
    const said = turn.read();
    expect(said.reading).toEqual({ values: { ...NAME, ...LINKS }, unsure: [], doubt: Object.keys(LINKS) });
    turn.see(look({ name: "Atenolol", strength: "50 mg" }), look({ name: "Atenolol" }));
    expect(turn.read()).toEqual(said);
  });

  it("ends when nothing new came for two seconds, whatever rows a misreading makes", () => {
    const turn = scan();
    turn.see(look({ ...NAME, pharmacyName: LINKS.pharmacyName }), look(NAME));
    // New looks all along, none with a new guess: the prescriber isn't asked for, with no sign of a pharmacy label.
    for (let i = 0; i < 8; i++) turn.see(look({ quantity: `${i}1` }));
    expect(turn.now().phase).toBe("turning");
    turn.see(look({}), look({}));
    expect(turn.now()).toMatchObject({ phase: "decided", why: "quiet" });
  });

  it("counts a look held for ten ticks once", () => {
    const turn = scan();
    turn.see(look({ ...NAME, ...LINKS }));
    expect(turn.hold(1800).phase).toBe("turning");
    expect(turn.now().counts.name).toMatchObject([{ looks: 1, clean: 1 }]);
    expect(turn.read().reading.doubt).toContain("name");
  });

  it("runs no quiet clock before the first guess, nor with few words in view", () => {
    const turn = scan();
    expect(turn.hold(5000).phase).toBe("turning");
    turn.see(look(NAME), look(NAME));
    expect(turn.hold(5000, 2).phase).toBe("turning");
    expect(turn.hold(2000).phase).toBe("decided");
  });

  it("is sure of a value twice its rival's, and asks with both offered when it isn't", () => {
    const sure = scan();
    sure.see(look(NAME), look({ ...NAME, name: "Losartan" }), look(NAME));
    expect(sure.read().reading.doubt).toBeUndefined();
    const asked = scan();
    asked.see(look(NAME), look({ name: "Losartan" }), look(NAME), look({ name: "Losartan" }));
    expect(asked.read()).toMatchObject({ reading: { doubt: ["name"] }, others: { name: ["Losartan"] } });
    // Two looks that both doubted it make nothing sure.
    const doubted = scan();
    doubted.see(look(NAME, ["strength"]), look(NAME, ["strength"]));
    expect(doubted.read().reading.doubt).toEqual(["strength"]);
  });

  it("keeps the printed row of each other strength, so what is offered can be shown", () => {
    const turn = scan();
    const read = (strength: string) =>
      look({ name: "Lisinopril", strength }, [], { from: { strength: [`LISINOPRIL ${strength}`] } });
    turn.see(read("20 mg"), read("80 mg"), read("20 mg"), read("80 mg"));
    expect(turn.read()).toMatchObject({
      from: { strength: ["LISINOPRIL 20 mg"] },
      others: { strength: ["80 mg"] },
      othersFrom: { strength: { "80 mg": ["LISINOPRIL 80 mg"] } },
    });
  });

  it("asks about a name that another look read with a release more", () => {
    const turn = scan();
    turn.see(look(NAME), look(NAME), look(NAME), look(NAME), look({ name: "Lisinopril ER" }));
    expect(turn.read()).toMatchObject({ reading: { doubt: ["name"] }, others: { name: ["Lisinopril ER"] } });
  });

  it("asks once, for what is missing alone, and decides after it whatever is empty", () => {
    const turn = scan();
    turn.see(look({ ...NAME, rxNumber: "7735102" }), look({ ...NAME, pharmacyName: LINKS.pharmacyName }));
    const asking = turn.hold(2000);
    expect(asking).toMatchObject({ phase: "asking", asks: { fields: ["prescriberName"] } });
    expect(turn.hold(200).phase).toBe("asking");
    expect(turn.now().counts).toEqual(asking.counts);
    expect(turn.hold(1800)).toMatchObject({ phase: "decided", why: "asked" });
    expect(turn.read().reading.values.prescriberName).toBeUndefined();
  });

  it("ends the ask as soon as it brought what was missing, and after eight seconds with the bottle put down", () => {
    const start = () => {
      const turn = scan();
      turn.see(look({ ...NAME, ...LINKS }, ["name"]), look({ ...NAME, ...LINKS }, ["name"]));
      expect(turn.now()).toMatchObject({ phase: "asking", asks: { fields: ["name"] } });
      return turn;
    };
    const brought = start();
    expect(brought.see(look(NAME)).phase).toBe("asking");
    expect(brought.see(look(NAME))).toMatchObject({ phase: "decided", why: "asked" });
    expect(brought.read().reading.doubt).toEqual(Object.keys(LINKS));
    const down = start();
    expect(down.hold(7800, 0).phase).toBe("asking");
    expect(down.hold(200, 0).phase).toBe("decided");
  });

  it("never makes a second bottle's name or strength the first one's with no mark", () => {
    const second = look({ name: "Atenolol", strength: "50 mg", quantity: "90", rxNumber: "88" });
    const turn = scan();
    turn.see(look(NAME), look(NAME), ...Array.from({ length: 6 }, () => second));
    expect(turn.read().reading.doubt).toEqual(expect.arrayContaining(["name", "strength", "quantity"]));
    // The first one seen for one look only, and its strength read in no look that says its name.
    const glimpsed = scan();
    glimpsed.see(look(NAME), ...Array.from({ length: 5 }, () => second));
    expect(glimpsed.read().reading.doubt).toEqual(expect.arrayContaining(["name", "strength"]));
    const nameless = scan();
    nameless.see(look({ name: NAME.name }), look({ name: NAME.name }), look({ strength: "50 mg" }));
    nameless.see(look({ strength: "50 mg" }));
    expect(nameless.read().reading.doubt).toEqual(["strength"]);
    // The first one's strength never read: the second's isn't lent to it.
    const lent = scan();
    lent.see(...Array.from({ length: 5 }, () => look({ name: NAME.name })), second, second);
    const { values, doubt } = lent.read().reading;
    expect(values).toMatchObject({ name: NAME.name, strength: "50 mg" });
    expect(doubt).toEqual(expect.arrayContaining(["strength", "quantity"]));
  });

  it("decides a box with a barcode without asking, and gives a package no prescriber or pharmacy", () => {
    const box = scan();
    expect(box.see(look(NAME, [], { coded: ["name", "strength"] }))).toMatchObject({
      phase: "decided",
      why: "all",
    });
    expect(box.read().reading.doubt).toBeUndefined();
    const facts = scan();
    const front = look({ ...NAME, pharmacyName: "Maple Example Pharmacy" });
    facts.see(front, { reading: { ...front.reading, absent: ["rxNumber"] } });
    expect(facts.now()).toMatchObject({ phase: "decided", why: "all" });
    expect(facts.read().reading).toEqual({
      values: NAME,
      unsure: [],
      absent: ["rxNumber", "prescriberName"],
    });
  });

  it("offers a pharmacy's label on a package its contacts, whichever side was seen first", () => {
    const facts = { reading: { ...look(NAME).reading, absent: ["rxNumber" as const] } };
    const label = look({ ...NAME, rxNumber: "9988776", pharmacyName: "Maple Example Pharmacy" });
    for (const sides of [
      [facts, label],
      [label, facts],
    ]) {
      const turn = scan();
      turn.see(...sides);
      expect(turn.read().reading.values.pharmacyName).toBe("Maple Example Pharmacy");
      expect(turn.read().reading.absent).toBeUndefined();
    }
  });

  it("takes spellings of one shop a letter apart for one, as most looks spell it, and keeps its row", () => {
    const turn = scan();
    turn.see(
      look({ pharmacyName: "Mapel Example Pharmacy" }, [], {
        from: { pharmacyName: ["MAPEL EXAMPLE PHARMACY"] },
      }),
      look({ pharmacyName: "Maple Example Pharmacy" }),
      look({ pharmacyName: "Maple Example Pharmacy" }),
    );
    expect(turn.read()).toMatchObject({
      reading: { values: { pharmacyName: "Maple Example Pharmacy" } },
      others: {},
      from: { pharmacyName: ["MAPEL EXAMPLE PHARMACY"] },
    });
  });
});

// The user, 2026-12-27: "keep scanning shouldn't clear what was read. Start over should".
describe("another turn after one that is over", () => {
  /** Name and strength sure, the pharmacy guessed, no prescriber. */
  const over = () => {
    const turn = scan();
    turn.see(
      look({ ...NAME, pharmacyName: LINKS.pharmacyName, rxNumber: "6104427" }),
      look(NAME),
      look(NAME),
    );
    turn.hold(12_000);
    expect(turn.now().phase).toBe("decided");
    return turn;
  };

  it("says all it said before anything new is seen, with the same doubts, and takes its own time", () => {
    const turn = over();
    const said = turn.read();
    turn.goOn();
    expect(turn.now().phase).toBe("turning");
    expect(turn.read()).toEqual(said);
    // And once more, nothing seen between.
    turn.goOn();
    expect(turn.read()).toEqual(said);
  });

  it("fills what was empty and takes nothing away", () => {
    const turn = over();
    turn.goOn();
    turn.see(look({ prescriberName: LINKS.prescriberName }), look({ prescriberName: LINKS.prescriberName }));
    turn.hold(2400);
    expect(turn.now().phase).toBe("decided");
    expect(turn.read().reading.values).toEqual({ ...NAME, ...LINKS, rxNumber: "6104427" });
    expect(turn.read().reading.doubt).not.toContain("name");
  });

  it("makes a value sure that one look had left in doubt", () => {
    const turn = scan();
    turn.see(look({ name: NAME.name, ...LINKS }), look(NAME));
    turn.hold(12_000);
    expect(turn.read().reading.doubt).toContain("strength");
    turn.goOn();
    turn.see(look(NAME), look(NAME));
    expect(turn.read().reading.doubt).not.toContain("strength");
  });

  it("asks for a name that was sure once another is read, shows the first, and holds nothing beside it sure", () => {
    const turn = over();
    turn.goOn();
    const other = look({ name: "Atenolol", strength: NAME.strength });
    turn.see(other);
    const { reading, others } = turn.read();
    expect(reading.values).toMatchObject(NAME);
    expect(reading.doubt).toEqual(expect.arrayContaining(["name", "strength"]));
    expect(others.name).toEqual(["Atenolol"]);
    // However often the second bottle is seen, the first stays the one shown; going on again forgets no doubt.
    turn.see(...Array.from({ length: 9 }, () => other));
    turn.goOn();
    turn.see(look(NAME), look(NAME));
    expect(turn.read().reading.values.name).toBe(NAME.name);
    expect(turn.read().reading.doubt).toContain("name");
  });

  it("asks for a strength that was sure once another is read, and not for a name read in part or in doubt", () => {
    const turn = over();
    turn.goOn();
    turn.see(look({ name: "Atenolol" }, ["name"]));
    expect(turn.read().reading.doubt).not.toContain("name");
    turn.see(look({ name: NAME.name, strength: "20 mg" }));
    expect(turn.read().reading.doubt).toContain("strength");
    expect(turn.read().reading.doubt).not.toContain("name");
    expect(turn.read().reading.values.strength).toBe("10 mg");
  });
});
