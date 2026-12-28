import type { MEDICATION_LIMITS } from "../../db/schema/medications/medication";
import type { LabelLists } from "./medicationRules";
import type { ScanLine } from "./scanText";
import type { TurnPart } from "./turn";

import { STRENGTH_UNITS } from "../medications/medicationWords";

// The table of a Drug Facts or Supplement Facts panel: each ingredient with its amount. A view gives the rows it
// shows (`panelParts`), a turn counts them, and until a medicine can hold its ingredients (B-4569) they are saved as
// one, its name and strength joined (`joinedParts`).

/** Drug Facts print columns side by side; Supplement Facts are one table. */
const PANELS = {
  drug: {
    starts: /(?<!in)active\s+ingredients?/i,
    stops: /^\W*(?:uses?|warnings?|directions?|other\s+information|inactive|questions)\b/i,
    skips: /^\W*\(?\s*in\s+each|^\W*purposes?\W*$/i,
  },
  supplement: {
    starts: /amount\s+per\s+serving|supplement\s*facts/i,
    stops: /other\s+ingredients|not\s+established|^\W*[*†]|percent\s+daily|^\W*(?:directions|warning)/i,
    skips: /serving\s+size|servings?\s+per|amount\s+per|daily\s+value|^\W*%/i,
  },
} as const;

/** Common supplements that the list of medicines lacks, or has only with more words. */
const COMMON = `
  Alpha lipoic acid,Ashwagandha,Astaxanthin,Beta carotene,Biotin,Black cohosh,Boron,Bromelain,Calcium,Chamomile,
  Choline,Chondroitin,Chromium,Cinnamon,Coenzyme Q10,Collagen,Copper,CoQ10,Cranberry,Creatine,DHA,Echinacea,
  Elderberry,EPA,Evening primrose oil,Fish oil,Flaxseed,Folate,GABA,Garlic,Ginger,Ginkgo biloba,Ginseng,Glucosamine,
  Green tea,Inositol,Iodine,Iron,Krill oil,L-Theanine,Lutein,Lysine,Magnesium,Milk thistle,Molybdenum,MSM,Potassium,
  Psyllium,Quercetin,Resveratrol,Rhodiola,Saw palmetto,Selenium,Spirulina,Thiamin,Turmeric,Valerian,Zeaxanthin,Zinc
`;
const VITAMINS = "A B1 B2 B3 B5 B6 B7 B9 B12 C D D2 D3 E K K1 K2";
const SUPPLEMENTS = new Map([
  ...[...COMMON.split(","), ...VITAMINS.split(" ").map((letter) => `Vitamin ${letter}`)]
    .map((name) => name.trim())
    .map((name): [string, string] => [name.toLowerCase().replace("-", " "), name]),
  // A capital I is read as an L, and Lodine is a medicine.
  ["lodine", "Iodine"],
]);

/** A percent is of the daily value, never how much. */
const UNITS = [...STRENGTH_UNITS.split("|").filter((unit) => unit !== "%"), "cfu"].join("|");
/** Never a part of a number: ".5 mg" is no 5 mg. A row of dots before it, or one after a word, is no decimal point. */
const NUMBER = String.raw`(?<!\p{N}|\p{N}[.,]|(?<![\p{L}.])[.,])\d+(?:[.,]\d+)*|(?<![\p{L}\p{N}.,])\.\d+`;
const AMOUNT = new RegExp(String.raw`(${NUMBER})\s*(${UNITS})(?![\p{L}\p{N}])`, "iu");

/** A liquid's amount is in so much of it, said after the amount ("160 mg/5 mL") or once over them all ("in each 5 mL"). */
const VOLUME = String.raw`(\d+(?:\.\d+)?)?\s*ml(?![\p{L}\p{N}])`;
const PER_VOLUME = new RegExp(String.raw`^\s*(?:/|per\b)\s*${VOLUME}`, "iu");
const IN_EACH = new RegExp(String.raw`in\s+each\b\D{0,20}?${VOLUME}`, "iu");
const perVolume = (said: RegExpExecArray | null | undefined) =>
  said ? `/${said[1] ? `${said[1]} ` : ""}mL` : "";

type Placed = ScanLine & { box: NonNullable<ScanLine["box"]> };
const middle = ({ box }: Placed) => box.y + box.height / 2;

type Names = Pick<LabelLists, "matchName" | "nearName">;

/**
 * The longest run of words in it that is a listed name: "Buffered aspirin as below" is aspirin. A drug's may
 * be a letter off; a supplement's never, for a plain word of it may be near a medicine.
 */
const ingredientIn = (text: string, { matchName, nearName }: Names, supplement: boolean) => {
  const said =
    text
      .replace(/[(（][^)）]*[)）]?/g, " ")
      // An l read as a stroke: "Doxy/amine".
      .replace(/(?<=\p{L})[/|](?=\p{L})/gu, "l")
      .match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) ?? [];
  for (let many = Math.min(said.length, 5); many > 0; many--)
    for (let from = 0; from + many <= said.length; from++) {
      const words = said.slice(from, from + many).join(" ");
      const name =
        (supplement && SUPPLEMENTS.get(words.toLowerCase().replaceAll("-", " "))) || matchName(words);
      if (name) return name;
    }
  if (!supplement && nearName)
    for (const word of said) {
      const name = nearName(word);
      if (name) return name;
    }
  return null;
};

/** The ingredients one view shows, or none; one with no name stands for those a supplement has that no list knows. A row's name stands before its amount, beside it or right above it. */
export function panelParts(lines: readonly ScanLine[], names: Names): TurnPart[] {
  const placed = lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
  const firstOf = (test: RegExp) =>
    placed.filter((line) => test.test(line.text)).sort((a, b) => a.box.y - b.box.y)[0];
  const drug = firstOf(PANELS.drug.starts);
  const start = drug ?? firstOf(PANELS.supplement.starts);
  if (!start) return [];
  const kind = drug ? "drug" : "supplement";
  const { stops, skips } = PANELS[kind];
  const { x, y, width, height } = start.box;
  const purpose = placed.filter(
    (line) =>
      /purpose/i.test(line.text) && Math.abs(middle(line) - middle(start)) < 3 * height && line.box.x > x,
  );
  // As far as the word Purpose on the start's row; with none in view, about three times as wide as the start.
  const right = purpose.length ? Math.max(...purpose.map(({ box }) => box.x + box.width)) : x + 3.2 * width;
  const column = placed
    .filter((line) => line.box.y > y + 0.3 * height)
    .filter(({ box }) => !drug || (box.x >= x - 1.2 * height && box.x < right))
    .sort((a, b) => middle(a) - middle(b));
  const end = column.findIndex((line) => stops.test(line.text));
  const rows = (end < 0 ? column : column.slice(0, end)).filter((line) => !skips.test(line.text));

  // On the start's own row, or the one or two right under it.
  const each = drug
    ? [start, ...column.filter((line) => middle(line) - middle(start) < 3 * height)]
        .map((line) => IN_EACH.exec(line.text))
        .find(Boolean)
    : null;

  const parts = new Map<string, TurnPart>();
  for (const row of rows) {
    const amount = AMOUNT.exec(row.text);
    if (!amount) continue;
    const name = ingredientIn(row.text.slice(0, amount.index), names, !drug);
    const own = /\p{L}{3}/u.test(row.text.slice(0, amount.index));
    const above = (one: Placed) => middle(row) - middle(one);
    const level = (one: Placed) => Math.abs(above(one)) < 0.6 * row.box.height;
    const near = own
      ? []
      : rows
          .filter((one) => one !== row && !AMOUNT.test(one.text))
          .filter((one) =>
            level(one)
              ? one.box.x < row.box.x
              : above(one) > 0 &&
                above(one) < 2.2 * row.box.height &&
                Math.abs(one.box.x - row.box.x) < 8 * row.box.height,
          )
          .sort((a, b) => Number(level(b)) - Number(level(a)) || Math.abs(above(a)) - Math.abs(above(b)));
    const found = name ?? (near[0] ? ingredientIn(near[0].text, names, !drug) : null);
    // An amount of something no list knows: the panel holds more than is named.
    if (!found && !drug) parts.set("", { name: "", amount: "", kind });
    if (found && !parts.has(found)) {
      const volume = perVolume(PER_VOLUME.exec(row.text.slice(amount.index + amount[0].length)) ?? each);
      parts.set(found, {
        name: found,
        amount: `${amount[1]!.replace(/^\./, "0.")} ${amount[2]!.toLowerCase()}${volume}`,
        kind,
      });
    }
  }
  return [...parts.values()];
}

/** Views that must name an ingredient, and that must give it one amount. */
const NAMED_IN = 2;
const AMOUNT_IN = 2;
/** The most a medicine's name and strength hold: typed as the schema's, so a change there fails here. */
const NAME_MAX: (typeof MEDICATION_LIMITS)["name"] = 200;
const STRENGTH_MAX: (typeof MEDICATION_LIMITS)["strength"] = 60;

/** An ingredient as a turn counted it. */
export type CountedPart = {
  kind: TurnPart["kind"];
  looks: number;
  amounts: Readonly<Record<string, number>>;
};

/**
 * One medicine of all the ingredients: "Aspirin-caffeine", "500 mg-65 mg", in the order of the alphabet, as
 * the list of medicines writes a combination. A strength is each one's or none: half of it would be another. A
 * supplement's are asked about, for its table is long and its rows are easily taken for each other's. Null: no panel.
 */
export function joinedParts(counted: Readonly<Record<string, CountedPart>>): {
  name: string;
  strength: string | null;
  looks: number;
  doubt: { name: boolean; strength: boolean };
} | null {
  const seen = Object.entries(counted).filter(([name, one]) => name && one.looks >= NAMED_IN);
  const drug = seen.filter(([, one]) => one.kind === "drug");
  const all = drug.length ? drug : seen;
  // "Magnesium oxide" under "Magnesium" says what it is made from.
  const parts = all
    .filter(([name]) => !all.some(([other]) => name.toLowerCase().startsWith(`${other.toLowerCase()} `)))
    .sort(([a], [b]) => a.localeCompare(b, "en"));
  if (!parts.length) return null;
  const more = (counted[""]?.looks ?? 0) >= NAMED_IN;
  const names: string[] = [];
  for (const [name] of parts) {
    const next = drug.length && names.length ? name.charAt(0).toLowerCase() + name.slice(1) : name;
    if ([...names, next].join(", ").length <= NAME_MAX) names.push(next);
  }
  const amounts = parts.map(([, one]) => {
    // Looks that missed what the amount is in still saw the amount.
    const whole = Object.keys(one.amounts).filter(
      (amount) => amount.includes("/") && one.amounts[amount]! >= AMOUNT_IN,
    );
    const [most] = Object.entries(one.amounts)
      .map(([amount, looks]): [string, number] => [
        amount,
        looks + (whole.includes(amount) ? (one.amounts[amount.split("/")[0]!] ?? 0) : 0),
      ])
      .sort(([, a], [, b]) => b - a);
    return most && most[1] >= AMOUNT_IN && most[1] * 2 > one.looks ? most[0] : null;
  });
  const strength = amounts.every((one) => one !== null) ? amounts.join("-") : null;
  return {
    name: names.join(drug.length ? "-" : ", "),
    strength: strength && strength.length <= STRENGTH_MAX ? strength : null,
    looks: Math.min(...parts.map(([, one]) => one.looks)),
    doubt: {
      name: !drug.length && parts.length === 1 && more,
      strength: !drug.length && (parts.length > 1 || more),
    },
  };
}
