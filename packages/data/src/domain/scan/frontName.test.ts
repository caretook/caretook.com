import type { TurnPart, TurnSpec, TurnState } from "./turn";

import { describe, expect, it } from "vitest";
import { drugNames, matchDrug, nearDrug } from "./drugMatch";
import { listedName, nearListed, supplementMeant } from "./factsPanel";
import { bigLines } from "./frontName";
import { BOX_LIMIT_MS, NOT_TURNED, TURN_LIMIT_MS, turnAgain, turnReading, turnStep } from "./turn";

const LISTED = drugNames(["Examplol (Brandexa)", "Aspirin", "Etodolac (Lodine)"]);
const matchName = (text: string) => matchDrug(text, LISTED);
/** Rows of a made-up box, from the top down: its words and how tall they are. */
const view = (...rows: [text: string, height: number][]) =>
  rows.map(([text, height], i) => ({ text, box: { x: 0, y: i * 10, width: text.length, height } }));
const FRONT = view(["MAPLE EXAMPLE", 8], ["Daily Glow", 10], ["60 tablets of made-up size", 3]);

const SPEC: TurnSpec<"name" | "strength"> = {
  vital: ["name", "strength"],
  links: [],
  filled: [],
  safe: [],
  signs: [],
  lists: {
    listed: (line) => listedName(line, matchName),
    near: (word) => nearListed(word, (text) => nearDrug(text, LISTED)),
  },
};
type State = TurnState<"name" | "strength">;
const part = (name: string, amount: string, kind: TurnPart["kind"] = "supplement") => ({
  name,
  amount,
  kind,
});
const [ZINC, IRON] = [part("Zinc", "11 mg"), part("Iron", "18 mg")];
/** Looks a fifth of a second apart, on from `state`. */
const scan = () => {
  let state: State = NOT_TURNED;
  let at = 0;
  return {
    see(
      times: number,
      lines: ReturnType<typeof view>,
      parts: readonly TurnPart[] = [],
      name?: string,
      more: { strength?: string; panel?: TurnPart["kind"] } = {},
    ) {
      for (let i = 0; i < times; i++) {
        at += 200;
        state = turnStep(SPEC, state, {
          at,
          words: 12,
          look: {
            reading: {
              values: { ...(name && { name }), ...(more.strength && { strength: more.strength }) },
              unsure: [],
            },
            ...(more.panel && { panel: more.panel }),
            big: bigLines(lines),
            ...(parts.length && { panel: parts[0]!.kind, parts }),
          },
        });
      }
      return state;
    },
    goOn: () => (state = turnAgain(SPEC, state)),
    read: () => turnReading(SPEC, state),
  };
};
const PANEL = view(["Supplement Facts", 6], ["Zinc", 4], ["11 mg", 4]);

describe("a box's name", () => {
  it("is asked for where more ingredients than a card shows are all there is, and is still the front's words", () => {
    const parts = ["Biotin", "Copper", "Iodine", "Iron", "Zinc"].map((name) => part(name, "2 mg"));
    const few = scan();
    few.see(4, PANEL, parts);
    expect(few.read().reading.values.name).toBe("Biotin, Copper, Iodine, Iron, Zinc");
    expect(few.read().nameless).toBeUndefined();
    const many = scan();
    many.see(4, PANEL, [...parts, part("Selenium", "2 mg")]);
    expect(many.read().nameless).toBe(true);
    expect(many.read().reading.doubt).toContain("name");
    expect(many.read().ingredients?.lines).toHaveLength(6);
    many.see(6, FRONT);
    expect(many.read().reading.values.name).toContain("Daily Glow");
    expect(many.read().nameless).toBeUndefined();
  });

  it("keeps a front's line that says an amount and a percent in its words", () => {
    const box = scan();
    box.see(8, view(["Protein 25 g 100% Whey", 10]));
    box.see(3, PANEL, [ZINC, IRON]);
    expect(box.read().reading.values.name).toContain("100% Whey");
  });

  it("is the big words of its front in place of its ingredients, which stay its lines", () => {
    const box = scan();
    box.see(8, FRONT);
    box.see(3, PANEL, [ZINC, IRON]);
    const { reading, ingredients, others, from } = box.read();
    expect(reading.values.name).toBe("MAPLE EXAMPLE Daily Glow");
    expect(reading.doubt).toEqual(["strength"]);
    expect(from.name).toEqual(["MAPLE EXAMPLE", "Daily Glow"]);
    expect(others.name).toEqual(["Iron, Zinc"]);
    expect(ingredients?.lines.map(({ name }) => name)).toEqual(["Iron", "Zinc"]);
  });

  it("is asked about where few views showed a word no list has, or it is long, and never for a listed one", () => {
    const doubt = (times: number, ...rows: [string, number][]) => {
      const box = scan();
      box.see(times, view(...rows));
      box.see(3, PANEL, [ZINC, IRON]);
      return box.read().reading.doubt?.includes("name") ?? false;
    };
    expect(doubt(4, ["Daily Glow", 10])).toBe(true);
    expect(doubt(5, ["Daily Glow", 10])).toBe(false);
    expect(doubt(3, ["Brandexa", 10])).toBe(false);
    expect(doubt(8, ["Daily Glow for all", 10], ["of the made-up", 9])).toBe(true);
  });

  it("keeps its one ingredient as a line, unless the name says it", () => {
    const box = scan();
    box.see(3, FRONT);
    box.see(3, PANEL, [ZINC]);
    expect(box.read().ingredients?.lines).toEqual([{ name: "Zinc", strength: "11 mg" }]);
    const plain = scan();
    plain.see(3, view(["Glow Zinc", 10]));
    plain.see(3, PANEL, [ZINC]);
    expect(plain.read()).toMatchObject({ reading: { values: { name: "Glow Zinc", strength: "11 mg" } } });
    expect(plain.read().ingredients).toBeUndefined();
    const within = scan();
    within.see(3, view(["Ironwood Glow", 10]));
    within.see(3, PANEL, [IRON]);
    expect(within.read().ingredients?.lines).toEqual([{ name: "Iron", strength: "18 mg" }]);
  });

  it("is spelled as most looks did, with no line seen twice, only now and then, or in part", () => {
    const box = scan();
    box.see(2, view(["Daily Glow", 10]));
    box.see(1, view(["Daly Glow", 10]));
    box.see(2, view(["Hand cream", 10]));
    box.see(3, view(["Daily Glow", 10], ["Glow", 9]));
    box.see(3, PANEL, [ZINC, IRON]);
    expect(box.read().reading.values.name).toBe("Daily Glow");
  });

  it("may be no larger than the panel's heading where nothing else names the box, and is then asked about", () => {
    const box = scan();
    box.see(5, view(["Daily Glow", 5.8]));
    box.see(3, PANEL, [ZINC, IRON]);
    expect(box.read().reading.values.name).toBe("Daily Glow");
    expect(box.read().reading.doubt).toContain("name");
  });

  it("is larger than the panel's own words, and no sentence, amount or piece of a heading", () => {
    const named = (...rows: [string, number][]) => {
      const box = scan();
      box.see(5, view(...rows));
      box.see(3, PANEL, [part("Examplol", "11 mg")]);
      return box.read().reading.values.name;
    };
    expect(named(["Something behind", 5])).toBe("Examplol");
    expect(named(["Something behind", 5], ["Daily Glow", 7])).toBe("Daily Glow");
    expect(named(["Daily Glow", 7], ["for sleep", 5.6])).toBe("Daily Glow for sleep");
    expect(named(["Daily Glow", 7], ["for sleep", 5.2])).toBe("Daily Glow for sleep");
    expect(named(["ask a made-up person before you take this", 10])).toBe("Examplol");
    expect(named(["50 MCG", 10], ["ion Facts", 9])).toBe("Examplol");
    // The panel says all of a name cut on the front.
    expect(named(["xamplol", 10])).toBe("Examplol");
    expect(named(["Examplol", 10], ["Glow", 9])).toBe("Examplol Glow");
    const hyphened = scan();
    hyphened.see(5, view(["Glow", 10], ["L-Theanine", 9]));
    hyphened.see(3, PANEL, [part("L-Theanine", "11 mg")]);
    expect(hyphened.read().reading.values.name).toBe("Glow L-Theanine");
  });

  /** What a box is called whose front was read so, a text or a view of rows each time, and whether that is asked about. */
  const called = (views: readonly (string | [string, number][])[], parts = [ZINC, IRON]) => {
    const box = scan();
    for (const one of views)
      box.see(1, view(...(typeof one === "string" ? [[one, 10] as [string, number]] : one)));
    box.see(3, PANEL, parts);
    const { values, doubt } = box.read().reading;
    return [values.name, doubt?.includes("name") ?? false];
  };
  const times = <T>(n: number, one: T) => Array.from({ length: n }, () => one);

  it("has a misread word as the lists do: by the look of its letters, a view that read it well, or its panel", () => {
    expect(called(times(5, "Exampiol Glow"))).toEqual(["Examplol Glow", false]);
    expect(called([...times(4, "Zimc Calm"), "Zlnc Calm"])).toEqual(["Zinc Calm", false]);
    expect(called([...times(4, "Aspiran Glow"), "Aspirin Glow"])).toEqual(["Aspirin Glow", false]);
    expect(called(times(5, "Aspiran Glow"), [part("Aspirin", "20 mg", "drug")])).toEqual([
      "Aspirin Glow",
      false,
    ]);
    expect(called(times(5, "BRANDEXAPE"))).toEqual(["Brandexa PE", false]);
    expect(called(times(5, "Calm L-Theanine"))).toEqual(["Calm L-Theanine", false]);
  });

  it("keeps an ordinary word that is a letter or two off a medicine, asked about where its views don't agree", () => {
    expect(called(times(5, "Examples Glow"))).toEqual(["Examples Glow", false]);
    expect(called([...times(4, "Examples Glow"), ...times(2, "Exampleo Glow")])).toEqual([
      "Examples Glow",
      true,
    ]);
  });

  it("has two lines of one view as two, however near, and two readings of one line as one", () => {
    const both = (a: string, b: string) =>
      times(5, [
        [a, 10],
        [b, 10],
      ] as [string, number][]);
    expect(called(both("Vitamin D3", "Vitamin K2"))).toEqual(["Vitamin D3 Vitamin K2", false]);
    expect(called(both("Glow Day", "Glow Dax"))).toEqual(["Glow Day Glow Dax", false]);
    expect(called(both("Ironwood", "Iron"))).toEqual(["Ironwood Iron", false]);
    // One print on two faces, misread on one.
    expect(called(both("GLOW 5", "CLOW S"))[0]).toBe("GLOW 5");
    expect(called([...times(5, "Vitamin C"), ...times(3, "Vitamin E")])).toEqual(["Vitamin C", true]);
    expect(called([...times(5, "Ironwood"), ...times(3, "Ironwoo")])).toEqual(["Ironwood", false]);
  });

  it("leaves out how much is in it, and nothing else", () => {
    const cases = {
      "Glow Cream 1%": "Glow Cream",
      "Glow D3 50 µg": "Glow D3",
      "Glow Syrup 100 mg/5 mL": "Glow Syrup",
      "Glow (500 mg/65 mg)": "Glow",
      "100% Glow": "100% Glow",
      "Glow 7-QZX": "Glow 7-QZX",
      "Glow 50+": "Glow 50+",
      Act: "Act",
    };
    for (const [front, name] of Object.entries(cases)) expect(called(times(5, front))[0]).toBe(name);
  });

  it("is looked up in the lists only once a facts panel was seen", () => {
    let asked = 0;
    const lists = { listed: () => (asked++, null), near: () => (asked++, null) };
    let state: State = NOT_TURNED;
    const see = (panel?: "drug") => {
      const look = { reading: { values: {}, unsure: [] }, big: bigLines(FRONT), ...(panel && { panel }) };
      state = turnStep({ ...SPEC, lists }, state, { at: state.looks * 200, words: 9, look });
    };
    for (let i = 0; i < 9; i++) see();
    expect(asked).toBe(0);
    see("drug");
    expect(asked).toBeGreaterThan(0);
  });

  it("is, with no look at the front, a listed name beside the panel, never an ingredient's nor other words", () => {
    const beside = (...rows: [string, number][]) => {
      const box = scan();
      box.see(4, view(["Drug Facts", 6], ...rows), [part("Examplol", "10 mg", "drug")]);
      return box.read().reading.values.name;
    };
    expect(beside(["Brandexa", 12], ["Fast glow", 12])).toBe("Brandexa");
    expect(beside(["Fast glow", 12])).toBe("Examplol");
    expect(beside(["Examplol", 12])).toBe("Examplol");
    // As small as the panel's own words: a warning's.
    expect(beside(["Aspirin", 5])).toBe("Examplol");
  });

  it("ends the scan with the panel's settled rows, in either order, and at the box's limit without it", () => {
    for (const parts of [[part("Examplol", "10 mg", "drug")], [ZINC, IRON]]) {
      const frontFirst = scan();
      frontFirst.see(4, FRONT);
      expect(frontFirst.see(5, PANEL, parts).phase).toBe("turning");
      expect(frontFirst.see(3, PANEL, parts)).toMatchObject({ phase: "decided", why: "held" });
      const panelFirst = scan();
      expect(panelFirst.see(20, PANEL, parts).phase).toBe("turning");
      expect(panelFirst.see(2, FRONT).phase).toBe("turning");
      expect(panelFirst.see(1, FRONT)).toMatchObject({ phase: "decided", why: "held" });
      const panelOnly = scan();
      expect(panelOnly.see(BOX_LIMIT_MS / 200, PANEL, parts).phase).toBe("turning");
      expect(panelOnly.see(1, PANEL, parts)).toMatchObject({ phase: "decided", why: "limit" });
    }
  });

  it("asks for the front alone once a panel is read surely, or its time is up, and never where it was seen", () => {
    for (const parts of [[part("Examplol", "10 mg", "drug")], [ZINC, IRON]]) {
      const panelFirst = scan();
      panelFirst.see(3, PANEL, parts);
      expect(panelFirst.read().asksFront).toBeUndefined();
      panelFirst.see(6, PANEL, parts);
      expect(panelFirst.read()).toMatchObject({ asksFront: true, frontUnread: true });
      panelFirst.see(3, FRONT);
      expect(panelFirst.read().asksFront).toBeUndefined();
      expect(panelFirst.read().frontMs).toBeDefined();
      const frontFirst = scan();
      frontFirst.see(4, FRONT);
      frontFirst.see(8, PANEL, parts);
      expect(frontFirst.read().asksFront).toBeUndefined();
    }
    // An amount still to come: the panel stays in view, and its photo is asked for at the end.
    const unsure = scan();
    const parts = [ZINC, { ...part("Iron", ""), untold: true as const }];
    unsure.see(30, PANEL, parts);
    expect(unsure.read().asksFront).toBeUndefined();
    unsure.see(BOX_LIMIT_MS / 200, PANEL, parts);
    expect(unsure.read()).toMatchObject({ photo: true });
    expect(unsure.read().asksFront).toBeUndefined();
  });

  it("counts a front's time only while its words are in view, and anew after the panel", () => {
    let state: State = NOT_TURNED;
    const moment = (at: number, lines?: ReturnType<typeof view>, words = 9) => {
      const look = lines && { reading: { values: {}, unsure: [] }, big: bigLines(lines) };
      state = turnStep(SPEC, state, { at, words: 9, inView: lines ? words : 0, look });
      return turnReading(SPEC, state).frontMs;
    };
    // A printed side passes by, then nothing readable while the box is turned.
    expect(moment(1000, FRONT)).toBe(0);
    expect(moment(1200)).toBe(200);
    expect(moment(5000)).toBe(200);
    expect(moment(5200, FRONT)).toBe(200);
    // Held still, it goes on counting with no new look.
    state = turnStep(SPEC, state, { at: 6200, words: 9 });
    expect(turnReading(SPEC, state).frontMs).toBe(1200);
    // Nor do a stray word or two of a blurred view count.
    expect(moment(6300, FRONT, 2)).toBe(1300);
    expect(moment(6400, FRONT, 2)).toBe(1300);
    expect(moment(6600, PANEL)).toBeUndefined();
    expect(moment(6800, FRONT)).toBe(0);
    // Nothing read for a while, the front in view before and after: the gap is no time in view.
    state = NOT_TURNED;
    moment(0, FRONT);
    expect(moment(5000, FRONT)).toBe(1000);
  });

  it("waits longer on an ingredient that one look only has named, but for a form of one read", () => {
    const box = scan();
    box.see(4, FRONT);
    box.see(1, PANEL, [ZINC, IRON]);
    expect(box.see(9, PANEL, [ZINC]).phase).toBe("turning");
    box.see(1, PANEL, [IRON]);
    expect(box.see(8, PANEL, [ZINC])).toMatchObject({ phase: "decided", why: "held" });
    expect(box.read().ingredients?.lines).toHaveLength(2);
    const salt = scan();
    salt.see(4, FRONT);
    salt.see(1, PANEL, [part("Examplol", "10 mg", "drug")]);
    expect(salt.see(8, PANEL, [part("Examplol HBr", "10 mg", "drug")])).toMatchObject({ why: "held" });
  });

  it("doesn't end the scan while the panel still gives new rows or amounts", () => {
    const box = scan();
    box.see(4, FRONT);
    box.see(5, PANEL, [ZINC]);
    expect(box.see(5, PANEL, [ZINC, { ...part("Iron", ""), untold: true }]).phase).toBe("turning");
    expect(box.see(5, PANEL, [ZINC, IRON]).phase).toBe("turning");
    // Read in as many looks as it wasn't: it is what was read.
    expect(box.read().ingredients?.lines[0]).toEqual({ name: "Iron", strength: "18 mg" });
  });

  it("has a strength printed elsewhere where its panel's rows give none, which ends no scan before them", () => {
    const box = scan();
    const more = { strength: "70 mg", panel: "drug" as const };
    expect(box.see(20, FRONT, [], "Examplol", more).phase).toBe("turning");
    expect(box.read().reading).toMatchObject({ values: { strength: "70 mg" } });
    expect(box.read().reading.doubt).toBeUndefined();
    expect(box.see(8, PANEL, [part("Examplol", "10 mg", "drug")])).toMatchObject({ why: "held" });
    expect(box.read().reading.values.strength).toBe("10 mg");
  });

  it("keeps a strength printed elsewhere where its rows are read with no amount, and gives one more time", () => {
    const box = scan();
    const unread = [{ ...part("Examplol", "", "drug"), untold: true as const }];
    const more = { strength: "10 mg", panel: "drug" as const };
    box.see(4, FRONT, [], "Examplol", more);
    expect(box.see(8, PANEL, unread, "Examplol", more).phase).toBe("turning");
    expect(box.see(10, PANEL, unread, "Examplol", more)).toMatchObject({ phase: "decided", why: "held" });
    expect(box.read().reading.values.strength).toBe("10 mg");
    // One strength of two ingredients is not both's, whether the panel gives an amount or none.
    for (const other of [part("Aspirin", "20 mg", "drug"), { ...unread[0]!, name: "Aspirin" }]) {
      const two = scan();
      two.see(4, FRONT, [], "Examplol", more);
      two.see(8, PANEL, [...unread, other], "Examplol", more);
      expect(two.read().reading.values.strength).toBeUndefined();
      expect(two.read().ingredients?.lines).toHaveLength(2);
    }
  });

  it("is no name of a bottle with no facts panel, which keeps its own limit", () => {
    const bottle = scan();
    expect(bottle.see(TURN_LIMIT_MS / 200, FRONT, [], "Examplol").phase).toBe("turning");
    expect(bottle.see(1, FRONT, [], "Examplol")).toMatchObject({ phase: "decided", why: "limit" });
    expect(bottle.read().reading).toEqual({ values: { name: "Examplol" }, unsure: [] });
  });

  it("is kept as the person scans on, the panel first and the front after", () => {
    const box = scan();
    box.see(3, PANEL, [ZINC, IRON]);
    box.goOn();
    box.see(3, FRONT);
    expect(box.read().reading.values.name).toBe("MAPLE EXAMPLE Daily Glow");
  });
});

describe("a nutrient misread", () => {
  it("is no medicine a list has", () => {
    expect(["Lodine", "Biotan", "Biotin", "Aspirin"].map(supplementMeant)).toEqual([
      "Iodine",
      "Biotin",
      null,
      null,
    ]);
    const box = scan();
    box.see(4, view(["Supplement Facts", 6]), [part("", "")], "Lodine");
    expect(box.read().reading.values.name).toBeUndefined();
  });
});

it("takes a medicine before a supplement as near on a Drug Facts box, and the supplement on any other", () => {
  const near = (text: string) => (text.toLowerCase() === "vysine" ? "Visine" : null);
  expect(nearListed("VYSINE", near, "otc")).toBe("Visine");
  expect(nearListed("VYSINE", near, "supplement")).toBe("Lysine");
  expect(nearListed("VYSINE", near)).toBe("Lysine");
  expect(nearListed("VYSINE", () => null, "otc")).toBe("Lysine");
});
