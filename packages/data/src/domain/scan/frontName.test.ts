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
            big: bigLines(
              lines,
              (line) => listedName(line, matchName),
              (word) => nearListed(word, (text) => nearDrug(text, LISTED)),
            ),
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
    expect(named(["ask a made-up person before you take this", 10])).toBe("Examplol");
    expect(named(["50 MCG", 10], ["ion Facts", 9])).toBe("Examplol");
    // The panel says all of a name cut on the front.
    expect(named(["xamplol", 10])).toBe("Examplol");
    expect(named(["Examplol", 10], ["Glow", 9])).toBe("Examplol Glow");
  });

  it("has a misread word as the lists do where a view read it so, and else the word as printed", () => {
    const named = (...texts: string[]) => {
      const box = scan();
      for (const text of texts) box.see(1, view([text, 10]));
      box.see(3, PANEL, [ZINC, IRON]);
      return box.read().reading.values.name;
    };
    expect(named("Exampiol Glow", "Exampiol Glow", "Examplol Glow")).toBe("Examplol Glow");
    // A word of its own, two letters off a medicine, read well or now and then badly.
    expect(named("Examples Glow", "Examples Glow", "Examples Glow")).toBe("Examples Glow");
    expect(named("Examples Glow", "Examples Glow", "Example5 Glow")).toBe("Examples Glow");
    expect(named("Zimc Calm", "Zimc Calm", "Zinc Calm")).toBe("Zinc Calm");
    expect(named("Aspiran Glow", "Aspiran Glow", "Aspiran Glow")).toBe("Aspiran Glow");
    expect(named("BRANDEXAPE", "BRANDEXAPE", "BRANDEXAPE")).toBe("Brandexa PE");
    expect(named("Calm L-Theanine", "Calm L-Theanine", "Calm L-Theanine")).toBe("Calm L-Theanine");
  });

  it("has both of two listed names a letter or two apart, and no amount", () => {
    const box = scan();
    box.see(5, view(["Vitamin D3 50 mcg", 10], ["Vitamin K2", 10]));
    box.see(3, PANEL, [ZINC, IRON]);
    expect(box.read().reading.values.name).toBe("Vitamin D3 Vitamin K2");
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
    // One amount of two is no strength of both.
    const two = scan();
    two.see(4, FRONT, [], "Examplol", more);
    two.see(8, PANEL, [...unread, part("Aspirin", "20 mg", "drug")], "Examplol", more);
    expect(two.read().reading.values.strength).toBeUndefined();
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
