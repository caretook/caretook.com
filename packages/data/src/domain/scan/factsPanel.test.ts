import { describe, expect, it } from "vitest";
import { MEDICATION_LIMITS } from "../../db/schema/medications/medication";
import { supplementList } from "../medications/supplementNames";
import { drugNames, matchDrug, nearDrug } from "./drugMatch";
import { factsSigns, joinedParts, panelIngredients, panelParts, servingIn } from "./factsPanel";
import { NOT_TURNED, stillReading, type TurnPart, turnReading, type TurnSpec, turnStep } from "./turn";

const LISTED = drugNames(["Aspirin", "Doxylamine", "Examplol", "Riboflavin", "Etodolac (Lodine)"]);
const NAMES = {
  matchName: (text: string) => matchDrug(text, LISTED),
  nearName: (text: string) => nearDrug(text, LISTED),
};
/** Rows of a made-up panel: its words, how far right, how far down. */
const at = (text: string, x: number, y: number) => ({
  text,
  box: { x: x / 100, y: y / 100, width: text.length / 150, height: 0.02 },
});
const said = (...lines: ReturnType<typeof at>[]) =>
  panelParts(lines, NAMES).map(({ name, amount }) => `${name}: ${amount}`.trim());

const DRUG = [
  at("Drug Facts", 10, 10),
  at("Active ingredients (in each tablet)", 10, 13),
  at("Purpose", 45, 13),
  at("Asperin 500 mg.", 10, 16),
  at("Made-up purpose", 42, 16),
  at("Doxy/amine 7 mg", 10, 19),
  at("Uses", 10, 22),
  at("no more than 4,000 mg aspirin a day", 10, 25),
  // The next column's.
  at("Riboflavin 9 mg", 70, 16),
];

describe("a facts panel", () => {
  it("gives a drug's ingredients from its own column and no further than its uses, a letter misread or not", () => {
    expect(said(...DRUG)).toEqual(["Aspirin: 500 mg", "Doxylamine: 7 mg"]);
    expect(said(...DRUG.slice(3))).toEqual([]);
  });

  it("keeps each ingredient's printed row, in one piece, in two side by side, or with its name above", () => {
    const rows = (...lines: ReturnType<typeof at>[]) =>
      panelParts([at("Supplement Facts", 10, 10), ...lines], NAMES).map(({ row }) => row);
    expect(rows(at("Zinc 11 mg", 10, 16))).toEqual(["Zinc 11 mg"]);
    expect(rows(at("Zinc", 10, 16), at("11 mg", 30, 16))).toEqual(["Zinc 11 mg"]);
    expect(rows(at("Zinc", 10, 16), at("11 mg", 11, 19))).toEqual(["Zinc\n11 mg"]);
  });

  it("says what a liquid's amount is in, printed with it or once over them all", () => {
    const liquid = (heading: string, row: string) =>
      said(at("Active ingredient", 10, 10), at(heading, 10, 13), at(row, 10, 16));
    expect(liquid("(in each 5 mL)", "Examplol 160 mg")).toEqual(["Examplol: 160 mg/5 mL"]);
    expect(liquid("(in each teaspoon 5 mL)", "Examplol 160 mg")).toEqual(["Examplol: 160 mg/5 mL"]);
    expect(liquid("Purpose", "Examplol 160 mg / 5 ml")).toEqual(["Examplol: 160 mg/5 mL"]);
    expect(liquid("(in each tablet)", "Examplol 160 mg")).toEqual(["Examplol: 160 mg"]);
  });

  it.each([
    ["Examplol 0.5 mg", "0.5 mg"],
    ["Examplol 2.5 mg", "2.5 mg"],
    ["Examplol 1,000 mg", "1,000 mg"],
    ["Examplol: 65 mg", "65 mg"],
    ["Examplol (65 mg)", "65 mg"],
    // A point before the digits, alone.
    ["Examplol .5 mg", "0.5 mg"],
    ["Examplol: .5 mg", "0.5 mg"],
    ["Examplol (.5 mg)", "0.5 mg"],
    ["Examplol (USP) .5 mg", "0.5 mg"],
    // Dots that lead to the amount.
    ["Examplol....65 mg", "65 mg"],
    ["Examplol .... 65 mg", "65 mg"],
    ["Examplol . . . .65 mg", "65 mg"],
    ["Examplol\u2026.65 mg", "65 mg"],
    ["Examplol\u202665 mg", "65 mg"],
    // Not to be told: the ingredient, and no amount, nor a later one in its place.
    ["Examplol.5 mg", ""],
    ["Examplol (USP).5 mg", ""],
    ["Examplol 2 .5 mg", ""],
    ["Examplol ,500 mg", ""],
    ["Examplol ,500 mg (20 mg)", ""],
  ])("reads the amount of %j whole or not at all: %j", (row, amount) => {
    const parts = panelParts([at("Active ingredient", 10, 10), at(row, 10, 13)], NAMES);
    expect(parts).toEqual([{ name: "Examplol", amount, kind: "drug", row }]);
  });

  it("says a drug is there though its amount's unit was misread, and takes no other words with a number for one", () => {
    const panel = [at("Active ingredients", 10, 10), at("Aspirin 500 mg", 10, 13)];
    expect(said(...panel, at("Doxylamine 7 rng", 10, 16))).toEqual(["Aspirin: 500 mg", "Doxylamine:"]);
    expect(said(...panel, at("if you ever took Doxylamine for 7 days", 10, 16))).toEqual(["Aspirin: 500 mg"]);
  });

  it("gives a supplement's rows, the name beside or above its amount, and says when it holds more than is known", () => {
    const table = [
      at("Supplement Facts", 10, 10),
      at("Serving Size 1 capsule", 10, 12),
      at("Vitamin K (as made up)", 10, 15),
      at("70 mcg", 50, 15),
      at("Lodine 90 mcg 60%", 10, 18),
      at("Echinacea", 10, 21),
      at("340 mg", 12, 23),
      at("Other ingredients: rice flour 5 mg", 10, 30),
    ];
    expect(said(...table)).toEqual(["Vitamin K: 70 mcg", "Iodine: 90 mcg", "Echinacea: 340 mg"]);
    // Near a medicine is not that medicine.
    expect(said(...table.slice(0, 2), at("Examplal 70 mg", 10, 15))).toEqual(["Examplal: 70 mg"]);
  });

  it("calls a supplement's row no list knows by its printed words, never what is there as food", () => {
    const head = at("Supplement Facts", 10, 10);
    expect(said(head, at("Madeup-root extract (leaf) .... 120 mg 12%", 10, 15))).toEqual([
      "Madeup-root extract (leaf): 120 mg",
    ]);
    expect(said(head, at("Blue made up moss", 10, 15), at("45 mg", 60, 15))).toEqual([
      "Blue made up moss: 45 mg",
    ]);
    for (const row of ["Total Carbohydrate 2 g", "Dietary Flber 1 g", "Includes 2 g"])
      expect(said(head, at(row, 10, 15))).toEqual([":"]);
    // Nothing says it is a supplement's.
    expect(said(at("Serving Size 1 cup", 10, 10), at("Madeup root 120 mg", 10, 15))).toEqual([":"]);
  });
});

describe("a facts panel as a camera reads it", () => {
  const rows = [at("Biotin", 10, 16), at("30 mcg", 50, 16), at("Zinc", 10, 19), at("11 mg", 50, 19)];
  const both = ["Biotin: 30 mcg", "Zinc: 11 mg"];

  it.each([
    [["Supplement Fact"]],
    [["Supplement Factss"]],
    [["Snpplement Facts"]],
    [["Supplemert Facks"]],
    [["Supplemert Faces"]],
    [["Supplement Pacts"]],
    [["Supplement Focts"]],
    [["SupplementFacts"]],
    [["Amounl Per Serving"]],
    [["Am0unt Per Serving"]],
    [["Supplement Fac7s"]],
    [["Serving Size 1 capsule", "Amount", "Per Serving"]],
    [["Serwing Size 1 capsule"]],
    [["Serving Size15mL", "Amount", "Per Serving"]],
    [["Serwing Size15mL"]],
  ])("starts at the heading %j", (heading) => {
    expect(said(...heading.map((text, i) => at(text, 10, 10 + 2 * i)), ...rows)).toEqual(both);
  });

  it("starts at no other words near a heading's", () => {
    for (const text of [
      "Supplement factory",
      "Dietary supplement",
      "Supplement pack",
      "Support facts",
      // Two letters short, as one the edge of view cut: the names under it are cut too.
      "Supplent Facts",
      "Per Serving",
      "4 per serving",
      "Family size",
    ])
      expect(said(at(text, 10, 10), ...rows), text).toEqual([]);
  });

  it("names a supplement's row a letter off one common supplement, never a short or a doubtful one", () => {
    const row = (text: string) => said(at("Supplement Facts", 10, 10), at(text, 10, 16));
    expect(row("Vitamim A (as made up) 90 mcg")).toEqual(["Vitamin A: 90 mcg"]);
    expect(row("Magnezium 90 mg")).toEqual(["Magnesium: 90 mg"]);
    // Iron or another; vitamin B1, B2 or another.
    expect(row("Iran 9 mg")).toEqual(["Iran: 9 mg"]);
    expect(row("Vitamin B4 9 mg")).toEqual(["Vitamin B4: 9 mg"]);
    // A drug's panel has no supplement a letter off.
    expect(said(at("Active ingredient", 10, 10), at("Magnezium 90 mg", 10, 13))).toEqual([]);
  });

  it("gives an amount the name nearest on its left where two tables stand side by side", () => {
    // The left table's name is nearer by height.
    const two = [at("Biotin", 10, 16), at("30 mcg", 30, 16), at("Zinc", 50, 16.6), at("11 mg", 70, 16)];
    expect(said(at("Supplement Facts", 10, 10), ...two)).toEqual(both);
  });
});

const SPEC: TurnSpec<"name" | "strength"> = {
  vital: ["name", "strength"],
  links: [],
  filled: [],
  safe: [],
  signs: [],
};
/** Looks at a box, a fifth of a second apart, each reading a wrong name and strength from the rest of it. */
const turned = (...looks: (readonly TurnPart[])[]) => {
  let state = NOT_TURNED as Parameters<typeof turnStep<"name" | "strength">>[1];
  looks.forEach((parts, i) => {
    const reading = { values: { name: "Riboflavin", strength: "9 mg" }, unsure: [] };
    state = turnStep(SPEC, state, {
      at: i * 200,
      words: 12,
      look: { reading, panel: parts[0]?.kind ?? "supplement", parts },
    });
  });
  const { reading, lineReads } = turnReading(SPEC, state);
  return { state, reading, lineReads };
};
const part = (name: string, amount: string, kind: TurnPart["kind"] = "supplement") => ({
  name,
  amount,
  kind,
});

describe("a supplement's panel with the long list of supplements", () => {
  const supplements = supplementList(["Madeup root", "Samplenine", "Iodide"]);
  const parts = (row: string, heading = "Supplement Facts") =>
    panelParts([at(heading, 10, 10), at(row, 10, 16)], { ...NAMES, supplements }).map(({ name }) => name);

  it("names a row by it, whatever its hyphens, with its L- or without it", () => {
    expect(parts("Madeup-Root extract 50 mg")).toEqual(["Madeup root"]);
    expect(parts("L-Samplenine 50 mg")).toEqual(["Samplenine"]);
    // A letter off Iodine, and a name of its own.
    expect(parts("Iodide 50 mcg")).toEqual(["Iodide"]);
  });

  it("takes what a row's ingredient is, never what it is made from", () => {
    expect(parts("Vitamin E as madeup root 5 mg")).toEqual(["Vitamin E"]);
    expect(parts("Unheard of from madeup root 5 mg")).toEqual(["Madeup root"]);
  });

  const panel = (list: string[], ...rows: string[]) =>
    panelParts([at("Supplement Facts", 10, 10), ...rows.map((row, i) => at(row, 10, 16 + 4 * i))], {
      ...NAMES,
      supplements: supplementList(list),
    }).map(({ name, amount }) => `${name}: ${amount}`.trim());

  it("takes a group's name only where the row names none of it", () => {
    const list = ["Omega-3", "Omega-3 fatty acids", "Madeup root"];
    expect(panel(list, "Omega-3 Fatty Acids 600 mg", "Omega-3 EPA 300 mg")).toEqual([
      "Omega-3 fatty acids: 600 mg",
      "EPA: 300 mg",
    ]);
    expect(panel(list, "Fish oil 1000 mg", "Omega-3 EPA 300 mg", "Omega-3 DHA 200 mg")).toEqual([
      "Fish oil: 1000 mg",
      "EPA: 300 mg",
      "DHA: 200 mg",
    ]);
    expect(panel(list, "Vitamin B complex madeup root 5 mg", "Omega-3 9 mg")).toEqual([
      "Madeup root: 5 mg",
      "Omega-3: 9 mg",
    ]);
  });

  it("keeps the name a row has without it, but for a longer one with that name inside", () => {
    const list = ["Madeup", "Madeup zinc", "Samplenine", "Folinic acid"];
    expect(panel(list, "Madeup resveratrol 5 mg")).toEqual(["Resveratrol: 5 mg"]);
    expect(panel(list, "Madeup zinc 5 mg")).toEqual(["Madeup zinc: 5 mg"]);
    // Of two only it has, the plant stands first; what an acid is bound to is no ingredient of its own.
    expect(panel(list, "Madeup samplenine 5 mg")).toEqual(["Samplenine: 5 mg"]);
    expect(panel(list, "Folinic acid calcium 5 mg")).toEqual(["Folinic acid: 5 mg"]);
  });

  it("counts another row by a name already taken as one it doesn't know, never as nothing", () => {
    expect(panel(["Madeup"], "Madeup seed 5 mg", "Madeup leaf 6 mg")).toEqual(["Madeup: 5 mg", ":"]);
    // The same row, read twice.
    expect(panel(["Madeup"], "Madeup seed 5 mg", "Madeup seed 5 mg")).toEqual(["Madeup: 5 mg"]);
  });

  it("knows none of its names without it, nor on a drug's panel", () => {
    expect(said(at("Supplement Facts", 10, 10), at("Madeup root 50 mg", 10, 16))).toEqual([
      "Madeup root: 50 mg",
    ]);
    expect(parts("Madeup root 50 mg", "Active ingredients")).toEqual([]);
  });

  it("reads SAMe's long name whole, never the ingredient its end alone says", () => {
    const names = { ...NAMES, supplements: supplementList(["Methionin", "Methionina"]) };
    for (const row of ["S-Adenozil Methionin 90 mg", "3-Adenoxi/ L-Methionina 90 mg"])
      expect(
        panelParts([at("Supplement Facts", 10, 10), at(row, 10, 16)], names).map(({ name }) => name),
        row,
      ).toEqual(["SAMe"]);
  });
});

describe("what a medicine keeps of a panel", () => {
  const counted = (kind: TurnPart["kind"], all: Record<string, Record<string, number>>) =>
    Object.fromEntries(Object.entries(all).map(([name, amounts]) => [name, { kind, looks: 3, amounts }]));

  it("is a line for each ingredient, with its amount only where two looks agree, for the serving printed", () => {
    const zinc = { "11 mg": 3 };
    expect(
      panelIngredients(counted("supplement", { Zinc: zinc, Iron: { "18 mg": 1, "8 mg": 1 } }), {
        "2 capsules": 2,
        "7 capsules": 1,
      }),
    ).toEqual({ per: "2 capsules", lines: [{ name: "Iron" }, { name: "Zinc", strength: "11 mg" }] });
    expect(
      panelIngredients(counted("drug", { Doxylamine: { "7 mg": 3 }, Aspirin: { "500 mg": 3 } }), {}),
    ).toEqual({
      lines: [
        { name: "Aspirin", strength: "500 mg" },
        { name: "Doxylamine", strength: "7 mg" },
      ],
    });
    // No panel lists what there is none of.
    expect(
      panelIngredients(counted("supplement", { Zinc: zinc, Iron: { "0 mg": 3 } }), {})?.lines[0],
    ).toEqual({
      name: "Iron",
    });
    // One alone is the medicine itself, unless its amount is for a serving.
    expect(panelIngredients(counted("supplement", { Zinc: zinc }), {})).toBeNull();
    expect(panelIngredients(counted("supplement", { Zinc: zinc }), { "2 capsules": 2 })).toEqual({
      per: "2 capsules",
      lines: [{ name: "Zinc", strength: "11 mg" }],
    });
  });

  it("keeps an ingredient's whole name though a few looks lost its salt, and the short one where both are read", () => {
    const [many, few] = [
      { kind: "drug" as const, looks: 9, amounts: { "10 mg": 9 } },
      { kind: "drug" as const, looks: 3, amounts: { "70 mg": 3 } },
    ];
    expect(joinedParts({ Examplol: few, "Examplol HBr": many })).toMatchObject({
      name: "Examplol HBr",
      strength: "10 mg",
    });
    expect(joinedParts({ Examplol: many, "Examplol HBr": many })?.name).toBe("Examplol");
  });

  it("keeps a supplement and a longer name that starts with it apart where they are two rows, but for a salt", () => {
    const lines = (all: Parameters<typeof counted>[1], beside?: string[]) =>
      joinedParts(
        Object.fromEntries(
          Object.entries(counted("supplement", all)).map(([name, one], i) => [
            name,
            i || !beside ? one : { ...one, beside },
          ]),
        ),
      )?.name.split(", ");
    const same = { "9 mg": 3 };
    // Each has an amount of its own, or one look read both.
    expect(lines({ Madeup: { "4 mg": 3 }, "Madeup seed": same })).toEqual(["Madeup", "Madeup seed"]);
    expect(lines({ Madeup: same, "Madeup seed": same }, ["Madeup seed"])).toEqual(["Madeup", "Madeup seed"]);
    // Else some looks lost the end of its one row.
    expect(lines({ Madeup: same, "Madeup seed": same })).toEqual(["Madeup seed"]);
    expect(lines({ Zinc: { "4 mg": 3 }, "Zinc oxide": same }, ["Zinc oxide"])).toEqual(["Zinc"]);
  });

  it("writes a supplement's lines as the lists do, one only the medicines' list has too, and a drug's the same", () => {
    // Beside "Copper", which the common supplements have.
    const names = [
      ...["Aspartate", "Copper", "Lycopene", "Manganese", "Niacin"],
      ...["Pantothenic acid", "Riboflavin", "Tryptophan"],
    ];
    const rows = Object.fromEntries(names.map((name) => [name, { "9 mg": 3 }]));
    const written = (kind: "supplement" | "drug") =>
      panelIngredients(counted(kind, rows), {})?.lines.map(({ name }) => name);
    expect(written("supplement")).toEqual(names);
    expect(written("drug")).toEqual(names);
  });

  it("reads the serving as printed, on its row or beside it", () => {
    expect(servingIn([at("Serving Size: 1 Tablespoon (15 mL)", 10, 10)])).toBe("1 Tablespoon (15 mL)");
    expect(servingIn([at("Serving size 2 gummies Servings per container 30", 10, 10)])).toBe("2 gummies");
    expect(servingIn([at("Serving Size", 10, 10), at("2 capsules", 50, 10), at("9 mg", 50, 14)])).toBe(
      "2 capsules",
    );
    expect(servingIn([at("Serving Size", 10, 10), at(".5 mL", 50, 10)])).toBe("0.5 mL");
    expect(servingIn([at("Serving Size", 10, 10), at("Servings per container 30", 10, 12)])).toBeNull();
  });

  it.each([
    [" 1 fl oz (30 mL)", "1 fl oz (30 mL)"],
    [" 1 fl oz", "1 fl oz"],
    [" 8 fl. oz. (240 mL)", "8 fl. oz. (240 mL)"],
    [" 1 oz", "1 oz"],
    [" 15 mL", "15 mL"],
    [" 2.5 mL", "2.5 mL"],
    [" 1 g", "1 g"],
    [" 1/2 tsp", "1/2 tsp"],
    [" 1 1/2 oz", "1 1/2 oz"],
    [" ½ tsp", "½ tsp"],
    [" 2 capsules", "2 capsules"],
    [" 2 Gummies", "2 Gummies"],
    [" One tablet", "One tablet"],
    [" 1 scoop (5 g)", "1 scoop (5 g)"],
    [" 1 packet", "1 packet"],
    [" 2 capsules Amount Per Serving", "2 capsules"],
    [" .5 mL", "0.5 mL"],
    [": .5 g", "0.5 g"],
    [" .... 5 mL", "5 mL"],
    // Not to be told whole: none.
    [".5 mL", null],
    [" ,5 mL", null],
    [" 2 c", null],
  ])("reads the serving of 'Serving Size%s' whole or not at all: %s", (row, serving) => {
    expect(servingIn([at(`Serving Size${row}`, 10, 10)])).toBe(serving);
  });
});

describe("how a line's amount was read", () => {
  const iron = part("Iron", "18 mg");
  const zinc = (...amounts: string[]) =>
    turned(...amounts.map((amount) => [part("Zinc", amount), iron])).lineReads?.Zinc;

  it("is in doubt where another was read more than half as often, or none has enough looks", () => {
    expect(zinc("11 mg", "11 mg", "11 mg", "11 mg", "1 mg", "1 mg")).toEqual({
      amounts: [
        { amount: "11 mg", looks: 4 },
        { amount: "1 mg", looks: 2 },
      ],
    });
    expect(zinc("11 mg", "11 mg", "11 mg", "1 mg", "1 mg")?.doubt).toBe(true);
    expect(zinc("11 mg", "11 mg", "1 mg", "1 mg")?.doubt).toBe(true);
    // One that couldn't be told is no answer, and leaves the other short of looks.
    expect(zinc("11 mg", "", "")).toEqual({ amounts: [{ amount: "11 mg", looks: 1 }], doubt: true });
    expect(zinc("", "0 mg")).toEqual({ amounts: [] });
  });

  it("is asked of a row no list knows only where its words may be misread, its spellings one line", () => {
    const row = (name: string, amount = "40 mg"): TurnPart => ({ ...part(name, amount), unlisted: true });
    const reads = (...names: string[]) => turned(...names.map((name) => [row(name), iron])).lineReads ?? {};
    const clear = reads("Madeup root", "Madeup root", "Madeup root", "Madeuq root");
    expect(Object.keys(clear)).toEqual(["Iron", "Madeup root"]);
    expect(clear["Madeup root"]).toMatchObject({ amounts: [{ amount: "40 mg", looks: 4 }], unlisted: true });
    expect(clear["Madeup root"]?.doubt).toBeUndefined();
    expect(reads("Madeup root", "Madeuq root")["Madeup root"]?.doubt).toBe(true);
    expect(reads("Madeup r00t", "Madeup r00t")["Madeup r00t"]?.doubt).toBe(true);
    // A listed name a few letters off is that one, misread.
    const selenium = [part("Selenium", "40 mg"), iron];
    const looks = [selenium, selenium, [row("Selenlum"), iron], [row("Selenlum"), iron]];
    expect(Object.keys(turned(...looks).lineReads ?? {})).toEqual(["Iron", "Selenium"]);
  });

  it("keeps two rows spelled alike, of one amount, that are two", () => {
    const row = (name: string): TurnPart => ({ ...part(name, "50 mg"), unlisted: true });
    const names = (...looks: TurnPart[][]) => Object.keys(turned(...looks).lineReads ?? {});
    const all = (...rows: TurnPart[]) => names(rows, rows, rows);
    expect(all(row("Madeup red blend"), row("Madeup rod blend"))).toEqual([
      "Madeup red blend",
      "Madeup rod blend",
    ]);
    expect(all(part("Omega-3", "50 mg"), row("Omega-5"), row("Omega-7"))).toEqual([
      "Omega-3",
      "Omega-5",
      "Omega-7",
    ]);
    // One near a listed name, read beside it.
    expect(all(part("Selenium", "50 mg"), row("Selenlum"))).toEqual(["Selenium", "Selenlum"]);
    // Nor where a round bottle shows one at a time.
    const [red, green] = [[row("Red made-up blend")], [row("Green made-up blend")]];
    expect(names(red, red, green, green)).toEqual(["Green made-up blend", "Red made-up blend"]);
    const [epa, dpa] = [[row("EPA")], [row("DPA")]];
    expect(names(epa, epa, dpa, dpa)).toEqual(["DPA", "EPA"]);
    const [oil, other] = [[row("Madeup oil EPA")], [row("Madeup oil DPA")]];
    expect(names(oil, oil, oil, other, other)).toEqual(["Madeup oil DPA", "Madeup oil EPA"]);
    // In one look only, it is the other misread.
    expect(names([...oil, iron], oil, oil, [...other, iron])).toEqual(["Iron", "Madeup oil EPA"]);
    // A photo's one look counts as well.
    const photo = stillReading(SPEC, {
      reading: { values: {}, unsure: [] },
      panel: "supplement",
      parts: [row("Made-up herbal blend"), row("Made-up fruit blend"), iron],
    });
    expect(Object.keys(photo?.lineReads ?? {})).toHaveLength(3);
  });

  it("takes a look that missed what a liquid's amount is in for the same amount", () => {
    const looks = ["160 mg", "160 mg", "160 mg/5 mL", "160 mg/5 mL"].map((amount) => [
      part("Examplol", amount, "drug"),
      part("Doxylamine", "7 mg", "drug"),
    ]);
    expect(turned(...looks).lineReads?.Examplol).toEqual({ amounts: [{ amount: "160 mg/5 mL", looks: 4 }] });
  });

  it("says no count of a photo's one look, and doubts none of its amounts", () => {
    const parts = [iron, part("Zinc", "11 mg"), part("Copper", "")];
    const look = { reading: { values: {}, unsure: [] }, panel: "supplement" as const, parts };
    expect(stillReading(SPEC, look)?.lineReads).toEqual({
      Copper: { amounts: [] },
      Iron: { amounts: [{ amount: "18 mg" }] },
      Zinc: { amounts: [{ amount: "11 mg" }] },
    });
  });
});

describe("a box's turn", () => {
  it("is one medicine of all its ingredients, over whatever else it says, and never ends on the first of them", () => {
    const [one, both] = [panelParts(DRUG.slice(0, 5), NAMES), panelParts(DRUG, NAMES)];
    expect(turned(...Array.from({ length: 5 }, () => []), one).state.phase).toBe("turning");
    const { state, reading } = turned(one, one, one, ...Array.from({ length: 8 }, () => both));
    expect(state).toMatchObject({ phase: "decided", why: "held" });
    expect(reading).toEqual({
      values: { name: "Aspirin-doxylamine", strength: "500 mg-7 mg" },
      unsure: [],
    });
  });

  it("doesn't end as another ingredient comes into view", () => {
    const [one, two] = [part("Aspirin", "500 mg", "drug"), part("Doxylamine", "7 mg", "drug")];
    const first = Array.from({ length: 6 }, () => [one]);
    expect(turned(...first).state.phase).toBe("turning");
    expect(turned(...first, [one, two]).state.phase).toBe("turning");
    const { state, reading } = turned(...first, ...Array.from({ length: 9 }, () => [one, two]));
    expect(state).toMatchObject({ phase: "decided", why: "held" });
    expect(reading.values.name).toBe("Aspirin-doxylamine");
  });

  it("keeps what a liquid's amount is in, though most looks missed it", () => {
    const [bare, whole] = [part("Examplol", "160 mg", "drug"), part("Examplol", "160 mg/5 mL", "drug")];
    const { reading } = turned([bare], [bare], [bare], [whole], [whole]);
    expect(reading.values).toEqual({ name: "Examplol", strength: "160 mg/5 mL" });
  });

  it("asks about a supplement's amounts, and gives none where one of them isn't known", () => {
    const [zinc, iron] = [part("Zinc", "11 mg"), part("Iron", "18 mg")];
    const { state, reading } = turned(...Array.from({ length: 9 }, () => [zinc, iron]));
    expect(state.phase).toBe("turning");
    expect(reading).toEqual({
      values: { name: "Iron, Zinc", strength: "18 mg-11 mg" },
      unsure: [],
      doubt: ["strength"],
    });
    expect(turned([zinc, iron], [zinc, part("Iron", "1 mg")]).reading.values).toEqual({ name: "Iron, Zinc" });
    // One of several, and no other known: not surely what the box is.
    const { doubt } = turned(...Array.from({ length: 9 }, () => [zinc, part("", "")])).reading;
    expect(doubt).toEqual(["name", "strength"]);
    expect(turned(...Array.from({ length: 9 }, () => [zinc])).reading.doubt).toBeUndefined();
  });

  it("asks about a supplement's name that its panel didn't give, however often it was read", () => {
    const { reading } = turned(...Array.from({ length: 9 }, () => []));
    expect(reading).toMatchObject({ values: { name: "Riboflavin", strength: "9 mg" }, doubt: ["name"] });
  });

  it("keeps the longest panel to what a medicine's name and strength take, no ingredient cut short", () => {
    const names = Array.from({ length: 40 }, (_, i) => `Exampline ${String.fromCharCode(65 + (i % 26))}${i}`);
    const joined = joinedParts(
      Object.fromEntries(names.map((name) => [name, { kind: "drug", looks: 3, amounts: { "10 mg": 3 } }])),
    )!;
    expect(joined.name.length).toBeLessThanOrEqual(MEDICATION_LIMITS.name);
    expect(joined.name).toMatch(/xampline [A-Z]\d+$/);
    expect(joined.strength).toBeNull();
  });
});

describe("whether a view shows a panel whole", () => {
  const frame = { x: 0, y: 0, width: 1, height: 1 };
  const rows = [at("Vitamin K 70 mcg", 10, 20), at("Iodine 90 mcg", 10, 30)];
  const head = at("Supplement Facts", 10, 10);
  const end = at("Other ingredients: rice flour", 10, 40);

  it("wants its heading, something under its rows, and no row at the picture's edge", () => {
    expect(factsSigns([head, ...rows, end], frame)).toMatchObject({ head: true, end: true, inside: true });
    expect(factsSigns([head, ...rows], frame)).toMatchObject({ head: true, end: false, inside: false });
    expect(factsSigns([...rows, end], frame)).toMatchObject({ head: false, inside: false });
    const cut = at("Zinc 11 mg", 0, 35);
    expect(factsSigns([head, ...rows, cut, end], frame)).toMatchObject({ end: true, inside: false });
    // What stands under the panel may be cut.
    expect(factsSigns([head, ...rows, end, at("made-up words", 0, 60)], frame).inside).toBe(true);
  });

  it("ends a Drug Facts panel by its own headings", () => {
    const drug = [at("Drug Facts", 10, 10), at("Active ingredient", 10, 20), at("Examplol 5 mg", 10, 30)];
    expect(factsSigns([...drug, at("Warnings", 10, 50)], frame)).toMatchObject({ end: true, inside: true });
    expect(factsSigns(drug, frame).end).toBe(false);
  });
});
