import type { TurnLook, TurnSpec, TurnState } from "./turn";

import { describe, expect, it } from "vitest";
import { BOX_LIMIT_MS, FACTS_MS, NOT_TURNED, TURN_LIMIT_MS, turnAgain, turnReading, turnStep } from "./turn";

type Key = "name" | "strength" | "prescriberName" | "pharmacyName" | "rxNumber" | "quantity";
const SPEC: TurnSpec<Key> = {
  vital: ["name", "strength"],
  links: ["prescriberName", "pharmacyName"],
  filled: ["rxNumber", "quantity"],
  safe: ["quantity"],
  signs: ["rxNumber", "prescriberName"],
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
  it("ends once the four values stay the same for a second over new looks, and changes no more", () => {
    const turn = scan();
    turn.see(look(NAME), look({ ...NAME, ...LINKS }));
    turn.see(...Array.from({ length: 4 }, () => look(NAME)));
    expect(turn.now().phase).toBe("turning");
    expect(turn.see(look(NAME))).toMatchObject({ phase: "decided", why: "held" });
    const said = turn.read();
    expect(said.reading).toEqual({ values: { ...NAME, ...LINKS }, unsure: [], doubt: Object.keys(LINKS) });
    turn.see(look({ name: "Atenolol", strength: "50 mg" }), look({ name: "Atenolol" }));
    expect(turn.read()).toEqual(said);
  });

  it("counts the second anew from a value that changes, and never ends early on a doubted name or strength", () => {
    const turn = scan();
    turn.see(...Array.from({ length: 4 }, () => look({ ...NAME, ...LINKS })));
    turn.see(...Array.from({ length: 5 }, () => look({ name: "Lisinopril HCTZ" })));
    expect(turn.now().phase).toBe("turning");
    expect(turn.see(look({}))).toMatchObject({ phase: "decided", why: "held" });
    const doubted = scan();
    doubted.see(look({ ...NAME, ...LINKS }, ["strength"]), look({ name: NAME.name }));
    doubted.see(...Array.from({ length: 20 }, () => look({ name: NAME.name })));
    expect(doubted.now().phase).toBe("turning");
  });

  it("ends at the limit from the first words of any kind, with what is there, moved or not", () => {
    const turn = scan();
    turn.see(look({}), look({ name: NAME.name }));
    expect(turn.hold(TURN_LIMIT_MS - 400).phase).toBe("turning");
    expect(turn.hold(200)).toMatchObject({ phase: "decided", why: "limit" });
    // Every value there, but the bottle never moved: nothing new was seen to hold still against.
    const still = scan();
    still.see(look({ ...NAME, ...LINKS }), look({ ...NAME, ...LINKS }));
    expect(still.hold(TURN_LIMIT_MS - 400).phase).toBe("turning");
    expect(still.hold(200)).toMatchObject({ phase: "decided", why: "limit" });
  });

  it("counts a look held for ten ticks once", () => {
    const turn = scan();
    turn.see(look({ ...NAME, ...LINKS }));
    expect(turn.hold(1800).phase).toBe("turning");
    expect(turn.now().counts.name).toMatchObject([{ looks: 1, clean: 1 }]);
    expect(turn.read().reading.doubt).toContain("name");
  });

  it("is sure of a value twice its rival's, and asks with both offered when it isn't", () => {
    const sure = scan();
    sure.see(look(NAME), look({ ...NAME, name: "Losartan" }), look(NAME));
    expect(sure.read().reading.doubt).toBeUndefined();
    const asked = scan();
    asked.see(look(NAME), look({ name: "Losartan" }), look(NAME), look({ name: "Losartan" }));
    expect(asked.read()).toMatchObject({ reading: { doubt: ["name"] }, others: { name: ["Losartan"] } });
    // Two looks that both doubted it make nothing sure, and a third that says the same does.
    const doubted = scan();
    doubted.see(look(NAME, ["strength"]), look(NAME, ["strength"]));
    expect(doubted.read().reading.doubt).toEqual(["strength"]);
    doubted.see(look(NAME, ["strength"]));
    expect(doubted.read().reading.doubt).toBeUndefined();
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

  // The user, 2026-12-28, of a real bottle: "it gets it right and then decides on just" the first word.
  it.each([
    ["Pantoprazole", "Pantoprazole Sod DR"],
    ["Losartan", "Losartan Hydrochlorothiazide"],
    ["Metoprolol", "Metoprolol ER"],
  ])(
    "shows %s as %s once one look read it so, whichever came first, and counts both for it",
    (short, long) => {
      for (const said of [
        [short, short, short, short, long],
        [long, short, short, short, short, short],
      ]) {
        const turn = scan();
        turn.see(...said.map((name) => look({ ...NAME, name })));
        expect(turn.read()).toMatchObject({ reading: { values: { name: long } }, others: { name: [short] } });
        expect(turn.read().reading.doubt).toBeUndefined();
      }
    },
  );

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

  it("waits for no prescriber or pharmacy, and says none, once a facts panel was seen", () => {
    const facts = scan();
    const front = look({ ...NAME, pharmacyName: LINKS.pharmacyName });
    facts.see(front, { ...look(NAME), panel: "drug" });
    facts.see(...Array.from({ length: 5 }, () => look({})));
    expect(facts.now()).toMatchObject({ phase: "decided", why: "held" });
    expect(facts.read().reading).toEqual({
      values: NAME,
      unsure: [],
      absent: ["rxNumber", "prescriberName"],
    });
    // A box with no such panel may be a prescription's: both are tried for to the end.
    const box = scan();
    box.see(...Array.from({ length: 20 }, () => look(NAME)));
    expect(box.now().phase).toBe("turning");
  });

  it("asks for a photo of a panel with more lines than a card shows, or at its limit, while an amount isn't sure", () => {
    const row = (name: string, amount: string, kind: "drug" | "supplement" = "supplement") => ({
      name,
      amount,
      kind,
    });
    const sure = ["Biotin", "Copper", "Folate", "Iodine", "Iron"].map((name) => row(name, "11 mg"));
    const seen = (parts: TurnLook<Key>["parts"], looks = 4) => {
      const turn = scan();
      turn.see(
        ...Array.from({ length: looks }, () => ({ ...look({}), panel: "supplement" as const, parts })),
      );
      return turn;
    };
    expect(seen([...sure, row("Zinc", "8 mg")]).read().photo).toBeUndefined();
    expect(seen([...sure, row("Zinc", "")]).read().photo).toBe(true);
    // Few lines may still be read as it is turned, till the time is up.
    const few = seen([row("Aspirin", "500 mg", "drug"), row("Caffeine", "", "drug")]);
    expect(few.read().photo).toBeUndefined();
    expect(few.hold(BOX_LIMIT_MS).why).toBe("limit");
    expect(few.read().photo).toBe(true);
  });

  it("asks a food's panel for its photo once it had its chance, and for its front whatever it read there", () => {
    const seen = look({}, [], { panel: "nutrition", facts: { kind: "nutrition", printed: 0 } });
    const turn = scan();
    turn.see(seen, seen);
    expect(turn.read().photo).toBeUndefined();
    turn.hold(FACTS_MS);
    expect(turn.read()).toMatchObject({ photo: true, facts: { kind: "nutrition" } });
    // A target that reads names off a front says it is unread still: no moving camera is sure of a food's.
    const spec: TurnSpec<Key> = { ...SPEC, lists: { listed: () => null, near: () => null } };
    const front = look({}, [], { big: { beside: false, lines: [{ text: "Oat Crunch", height: 9, y: 1 }] } });
    let state: TurnState<Key> = NOT_TURNED;
    state = turnStep(spec, state, { at: 0, words: 9, look: seen });
    for (const at of [1, 2, 3, 4, 5, 6]) state = turnStep(spec, state, { at, words: 9, look: front });
    expect(turnReading(spec, state)).toMatchObject({
      reading: { values: { name: "Oat Crunch" } },
      frontUnread: true,
    });
  });

  describe("a facts panel the camera can't read", () => {
    const facts = (printed: number, kind: "drug" | "supplement" = "supplement") => ({
      facts: { kind, printed },
    });
    const row = (name: string) => ({ name, amount: "11 mg", kind: "supplement" as const });

    it("asks for its photo once it stood in view for long, whether or not its heading was read", () => {
      const turn = scan();
      turn.see(look({}, [], facts(0)), look({}, [], facts(0)));
      turn.hold(FACTS_MS - 400, 0);
      expect(turn.read().photo).toBeUndefined();
      turn.hold(400, 0);
      // Nothing said it was a label, so no clock ran: its time in view is enough.
      expect(turn.now()).toMatchObject({ phase: "turning", panel: "supplement" });
      expect(turn.read()).toMatchObject({ photo: true, facts: { kind: "supplement", told: 0 } });
    });

    it("takes one seen by its table alone for a panel once a bottle's time is up", () => {
      const turn = scan();
      turn.see(look({}, [], facts(6)));
      turn.hold(TURN_LIMIT_MS);
      expect(turn.now()).toMatchObject({ phase: "turning", panel: "supplement" });
      expect(turn.hold(BOX_LIMIT_MS - TURN_LIMIT_MS).why).toBe("limit");
      expect(turn.read().photo).toBe(true);
    });

    it("counts only the time it is in view", () => {
      const turn = scan();
      turn.see(look({}, [], facts(0)), look({}, [], facts(0)), look({}));
      turn.hold(FACTS_MS, 0);
      expect(turn.read().photo).toBeUndefined();
    });

    it("asks where a few of its many rows are read, and not where the rows it prints are", () => {
      const seen = (printed: number) => {
        const turn = scan();
        const parts = ["Biotin", "Copper", "Iron"].map(row);
        turn.see(...Array.from({ length: 3 }, () => look({}, [], { ...facts(printed), parts })));
        turn.hold(FACTS_MS);
        return turn.read().photo;
      };
      expect(seen(19)).toBe(true);
      expect(seen(3)).toBeUndefined();
    });

    it("asks nothing of a medicine's box whose strength is sure from elsewhere on it", () => {
      const seen = (kind: "drug" | "supplement") => {
        const turn = scan();
        turn.see(...Array.from({ length: 3 }, () => look(NAME, [], { ...facts(0, kind), panel: kind })));
        turn.hold(FACTS_MS);
        return turn.read().photo;
      };
      expect(seen("drug")).toBeUndefined();
      expect(seen("supplement")).toBe(true);
    });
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
    turn.hold(TURN_LIMIT_MS);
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

  it("keeps what was sure whatever is read for it since, but a name read longer takes its place", () => {
    const turn = over();
    turn.goOn();
    turn.see(...Array.from({ length: 9 }, () => look({ name: "Atenolol", strength: "50 mg" })));
    expect(turn.read().reading.values).toMatchObject(NAME);
    expect(turn.read().reading.doubt).not.toEqual(expect.arrayContaining(["name"]));
    expect(turn.read().reading.doubt).not.toEqual(expect.arrayContaining(["strength"]));
    const longer = over();
    longer.goOn();
    longer.see(look({ name: "Lisinopril HCTZ" }));
    expect(longer.read().reading.values.name).toBe("Lisinopril HCTZ");
    expect(longer.read().reading.doubt).not.toContain("name");
  });

  it("has the whole limit again", () => {
    const turn = over();
    turn.goOn();
    expect(turn.hold(TURN_LIMIT_MS).phase).toBe("turning");
    expect(turn.hold(200)).toMatchObject({ phase: "decided", why: "limit" });
  });
});
