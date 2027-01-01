import type { DrugNames, SupplementList } from "@caretook/data/domain";
import type { MedicationType } from "@caretook/data/schema";

import {
  drugNames,
  foldSearchText,
  genericOfDrug,
  ingredientName,
  JOINED,
  medicineKey,
  SUPPLEMENT_NAMES,
  supplementList,
} from "@caretook/data/domain";
import { useSyncExternalStore } from "react";
import { errorKind } from "~/lib/scan/errorKind";
import url from "./data/drugNames.txt?url";
import supplementsUrl from "./data/supplementNames.txt?url";
import { genericName, MEDICATION_NAMES, MEDICATION_SHORT_NAMES } from "./medicationNameList";

// The long lists of medicine and supplement names (scripts/data/buildDrugNames.mjs,
// buildSupplementNames.mjs): files of their own, asked for once the app is idle
// (`DrugNameLoader`). Until one is here, and if it can't be had, its short list
// stands in.

/** Names to suggest as an ingredient, single substances, never a brand or a combination: the common supplements, the rest of them, the medicines that are none; and those of no known type, after all else where a type is chosen. */
export type IngredientNames = readonly [
  common: readonly string[],
  supplements: readonly string[],
  medicines: readonly string[],
  untyped: readonly string[],
];

/** Names to suggest as a medication's: `untyped` come after all else, where a type is chosen. */
export type SuggestedNames = {
  names: readonly string[];
  untyped: readonly string[];
  /** A name saved with no type, with its brands of this one; as it is where no list has it, null where one has it otherwise. */
  shown: (name: string) => string | null;
};

export type MedicationNameLists = {
  /**
   * To suggest from: the short list, the common supplements, then the long lists' names those don't have. With a
   * type chosen only its own, a name of several under each; with none, or Other, all of them.
   */
  suggestedFor: (type: MedicationType | null) => SuggestedNames;
  ingredientsFor: (type: MedicationType | null) => IngredientNames;
  /**
   * The substances a name stands for, as the lists write them: a brand's or a salt's own, each of a combination's
   * ("Percocet"), none for a brand or a mixture nobody says more of. Null for a name no list has.
   */
  ingredientsIn: (name: string) => readonly string[] | null;
  /** To match a printed name with. */
  names: DrugNames;
  /** To match a printed supplement with. */
  supplements: SupplementList;
};

/** More than one substance, though no hyphen or mark says so: which, where the name tells. */
const MIXED: ReadonlyMap<string, readonly string[]> = new Map([
  ["Calcium with vitamin D", ["Calcium", "Vitamin D"]],
  ["Multivitamin", []],
  ["Vitamin B complex", []],
]);

type SoldAs = Extract<MedicationType, "prescription" | "otc">;
/** By a name (`nameKey`): how its products are sold, and which of those are common. */
export type ListedTypes = ReadonlyMap<
  string,
  { all: ReadonlySet<MedicationType>; common: ReadonlySet<MedicationType> }
>;
/** A name as the types are kept by: one whatever the order of a combination's parts, and "Slow Fe" is "Slow-Fe". */
const nameKey = (name: string) => (foldSearchText(name).match(/[\p{L}\p{N}]+/gu) ?? []).sort().join(" ");
/** The short list's own names. */
const SHORT = new Set(MEDICATION_NAMES.map((entry) => nameKey(genericName(entry))));

/** What `find` keeps of an answer worked out once for each type. */
function byType<Answer>(find: (type: SoldAs | "supplement" | null) => Answer) {
  const kept = new Map<string | null, Answer>();
  return (chosen: MedicationType | null): Answer => {
    const type = chosen === "other" ? null : chosen;
    if (!kept.has(type)) kept.set(type, find(type));
    return kept.get(type)!;
  };
}

/** The medicines of one substance: the short list's, then the long list's. */
const substanceNames = (long: readonly string[]): string[] =>
  [
    ...MEDICATION_NAMES.map(genericName).filter((name) => !name.includes("-")),
    ...long.map(genericName),
  ].filter((name) => !MIXED.has(name));

/**
 * Both lists as one, the short list's entries (with their brands) first. The long list's entries hold their
 * brands too ("Desvenlafaxine (Khedezla, Pristiq)"): to match with, each brand is its generic's, so a scan tells
 * that two rows are one medicine. To suggest, each of its names is a line of its own, as before.
 * `substances`: the long list's entries that are one substance (`listedSubstances`). `longSupplements`: the long
 * list of supplements. `types`: how the long list's names are sold (`listedTypes`).
 */
export function nameLists(
  long: readonly string[],
  substances: readonly string[] = [],
  longSupplements: readonly string[] = [],
  types: ListedTypes = new Map(),
): MedicationNameLists {
  const supplements = supplementList(longSupplements);
  const short = drugNames(MEDICATION_NAMES);
  const known = new Set(short.all.map((one) => one.folded));
  // The short names are matched with and never suggested.
  const names = drugNames([...MEDICATION_NAMES, ...MEDICATION_SHORT_NAMES, ...long]);
  const longNames = drugNames(long);
  // A combination the short list has with its parts the other way round is that one, and no second line.
  const turned = (one: { folded: string; name: string }) =>
    longNames.generic.get(one.folded) === one.name && names.generic.get(one.folded) !== one.name;
  const others = longNames.all.flatMap((one) => (known.has(one.folded) || turned(one) ? [] : [one.name]));
  const lined = new Set([...MEDICATION_NAMES, ...others].map((entry) => nameKey(genericName(entry))));
  const unlined = (some: readonly string[]) => some.filter((name) => !lined.has(nameKey(name)));
  const longer = supplements.names.slice(SUPPLEMENT_NAMES.length);
  const suggested = [...MEDICATION_NAMES, ...unlined(SUPPLEMENT_NAMES), ...others, ...unlined(longer)];
  const ofOne = substanceNames(substances);
  // Those that are no supplement.
  const medicines = [
    ...new Set(ofOne.filter((name) => !supplements.find(name)).map((name) => ingredientName(name))),
  ];

  const mixtures = new Map([...MIXED].map(([name, parts]) => [nameKey(name), parts]));
  const single = new Set(ofOne.map(nameKey));
  const genericOf = (name: string) => genericOfDrug(name, names);
  /** A combination's parts, a substance with a hyphen of its own whole ("P-hydroxyamphetamine-tropicamide"). */
  const partsOf = (name: string): string[] => {
    const words = name.split(JOINED).filter(Boolean);
    const parts: string[] = [];
    for (let from = 0; from < words.length;) {
      const run = (to: number) => words.slice(from, to).join("-");
      let to = words.length;
      while (to > from + 1 && !single.has(nameKey(run(to))) && !supplements.find(run(to))) to--;
      parts.push(run(to));
      from = to;
    }
    return parts;
  };
  const ingredientsIn = (name: string): readonly string[] | null => {
    // A suggestion picked is saved with its brands, "Acetaminophen (Tylenol)"; "Tylenol (with Codeine)" is a name.
    const said = genericOf(name) ? name.trim() : genericName(name).trim();
    // "Metoprolol succinate ER" is no entry, and metoprolol is.
    const generic = genericOf(said) ?? genericOf(medicineKey(said, genericOf));
    const mixture = mixtures.get(nameKey(generic ?? said));
    if (mixture) return mixture;
    // Of one substance, a hyphen in it or not: "Beta-Alanine", "Povidone-iodine".
    const supplement = supplements.find(said);
    if (supplement) return [supplement];
    if (generic && single.has(nameKey(generic))) return [generic];
    const parts = partsOf(generic ?? said);
    if (parts.length < 2) return generic ? [] : null;
    const within = parts.map(ingredientsIn);
    const isSubstance = (part: readonly string[] | null) => part?.length === 1;
    /** A combination is named by its substances, never a brand: "Senokot-s" is one itself. Vitamin B12 is none, though listed as one. */
    const isBrand = (part: string) => {
      const of = supplements.find(part) ? null : genericOf(part);
      return of !== null && nameKey(genericName(of)) !== nameKey(part);
    };
    // A brand with a hyphen is no combination: "Senna-Time" has a capital in it, "Cytra-3" no substance. All of
    // the short list's are combinations.
    if (generic) {
      const listed = !/[-/]\s*\p{Lu}/u.test(generic) && within.some(isSubstance) && !parts.some(isBrand);
      return SHORT.has(nameKey(generic)) || listed ? parts.flatMap((part, i) => within[i] ?? [part]) : [];
    }
    // Typed another way than the lists have it: a combination only if each part is a substance ("Aspirin-free").
    return within.every(isSubstance) ? within.flatMap((part) => part ?? []) : null;
  };

  /** Every type of an entry, its brands' too. None: nobody knows. */
  const findTypes = (entry: string): ReadonlySet<MedicationType> => {
    const found = new Set<MedicationType>();
    if (MIXED.has(genericName(entry))) found.add("supplement");
    for (const name of entry.split(/\s*[(),]\s*/).filter(Boolean)) {
      for (const type of types.get(nameKey(name))?.all ?? []) found.add(type);
      if (supplements.find(name)) found.add("supplement");
    }
    if (found.size || !SHORT.has(nameKey(genericName(entry)))) return found;
    // Of the short list's own, which are known medicines: "Metoprolol succinate" is of metoprolol.
    for (const part of genericName(entry).split("-")) {
      const { all } = types.get(nameKey(part)) ?? types.get(nameKey(part.split(" ")[0]!)) ?? {};
      if (all?.size === 1 && all.has("prescription")) found.add("prescription");
    }
    return found;
  };
  // Asked for each entry at a tap on a type: once is enough.
  const typesKept = new Map<string, ReadonlySet<MedicationType>>();
  const typesOf = (entry: string) => {
    const kept = typesKept.get(entry) ?? findTypes(entry);
    typesKept.set(entry, kept);
    return kept;
  };
  const ofType = (some: readonly string[], type: MedicationType) =>
    some.filter((entry) => typesOf(entry).has(type));
  /** An entry with the brands of that type alone: "Fluticasone (Flonase, Flovent)" is no Flovent over the counter. */
  const brandsOf = (entry: string, type: MedicationType) => {
    return entry.replace(/\s*\(([^()]*)\)/, (whole, said: string) => {
      const brands = said.split(/,\s*/);
      const own = brands.filter((brand) => !typesOf(brand).size || typesOf(brand).has(type));
      if (own.length === brands.length) return whole;
      return own.length ? ` (${own.join(", ")})` : "";
    });
  };
  const suggestedKeys = new Set(suggested.map(nameKey));
  /** A name saved with no type. One of no known type that is suggested anyway stands there, after all else. */
  const savedAs = (name: string, type: MedicationType) => {
    // A short name is its medicine ("HCTZ"), which the form never suggests by it.
    const known = typesOf(name).size ? typesOf(name) : typesOf(genericOfDrug(name, names) ?? name);
    if (known.size) return known.has(type) ? brandsOf(name, type) : null;
    return suggestedKeys.has(nameKey(name)) ? null : name;
  };
  const untyped = (some: readonly string[], type: MedicationType) =>
    type === "supplement" ? [] : some.filter((entry) => !typesOf(entry).size);
  return {
    suggestedFor: byType((type) =>
      type
        ? {
            names: ofType(suggested, type).map((entry) => brandsOf(entry, type)),
            untyped: untyped(suggested, type),
            shown: (name) => savedAs(name, type),
          }
        : { names: suggested, untyped: [], shown: (name) => name },
    ),
    ingredientsFor: byType((type) =>
      type
        ? [
            ofType(SUPPLEMENT_NAMES, type),
            ofType(longer, type),
            ofType(medicines, type),
            untyped(medicines, type),
          ]
        : [SUPPLEMENT_NAMES, longer, medicines, []],
    ),
    ingredientsIn,
    names: {
      ...names,
      mayBe: (name, type) => {
        const common = types.get(nameKey(name))?.common;
        const supplement = supplements.find(name) !== null;
        return (!common && !supplement) || !!common?.has(type) || (supplement && type === "supplement");
      },
    },
    supplements,
  };
}

const linesOf = (file: string) => file.split("\n").filter((line) => line && !line.startsWith("#"));
/** How a name is sold stands after it: "Loratadine:rO". */
const MARK = /:([ro]+)(?=[ ,)*]|$)/gi;
/** The file's names: a line each, under lines that say where they're from. */
export const listedNames = (file: string) =>
  linesOf(file).map((line) => line.replace(/\*$/, "").replace(MARK, ""));
/** Those of one substance: the file marks a brand alone and a combination with a * at the end. */
export const listedSubstances = (file: string) =>
  linesOf(file)
    .filter((line) => !line.endsWith("*"))
    .map((line) => line.replace(MARK, ""));
/** How the file says each name is sold: a brand with no mark as its generic is, a small letter a rare way. */
export function listedTypes(file: string): ListedTypes {
  const types = new Map<string, { all: Set<MedicationType>; common: Set<MedicationType> }>();
  for (const line of linesOf(file)) {
    let generics = "";
    for (const said of line.replace(/\*$/, "").split(/\s*[(),]\s*/)) {
      const [name = "", own = ""] = said.split(":");
      generics ||= own;
      const mark = own || generics;
      const key = nameKey(name);
      if (!mark || !key || types.has(key)) continue;
      const read = (r: RegExp, o: RegExp) =>
        new Set<MedicationType>([
          ...(r.test(mark) ? (["prescription"] as const) : []),
          ...(o.test(mark) ? (["otc"] as const) : []),
        ]);
      types.set(key, { all: read(/r/i, /o/i), common: read(/R/, /O/) });
    }
  }
  return types;
}

let lists: MedicationNameLists | undefined;
/** The long lists' files, each from when it is here. */
const files: { medicines?: string; supplements?: string } = {};
let asked: Promise<void> | undefined;
/** How long a screen holds a page unread for the long list (`useDrugNamesLoading`). */
const WAIT_MS = 5000;
/** The long list of medicines is here, or the last ask for it failed: either way it is no more on its way. */
let settled = false;
const listeners = new Set<() => void>();
const tellAll = () => {
  for (const tell of listeners) tell();
};
const settle = () => {
  settled = true;
  tellAll();
};

/** One list, used from when it comes, whatever becomes of the other: a bottle's scan needs only the medicines. */
async function askFor(which: keyof typeof files, at: string) {
  if (files[which] !== undefined) return;
  try {
    const answer = await fetch(at);
    if (!answer.ok) throw new Error(`The names answered ${answer.status}`);
    files[which] = await answer.text();
    const { medicines = "", supplements = "" } = files;
    lists = nameLists(
      listedNames(medicines),
      listedSubstances(medicines),
      listedNames(supplements),
      listedTypes(medicines),
    );
  } catch (error) {
    // Said, not dropped: the short list stands in, and a scanned name may then be unknown.
    console.warn(`The long list of ${which} didn't load; its short one stands in`, errorKind(error));
  }
  if (which === "medicines") settle();
  else tellAll();
}

/** Asks for the long lists, once; one that failed may be asked for again. */
export function loadDrugNames(): Promise<void> {
  if (asked) return asked;
  if (settled && files.medicines === undefined) {
    settled = false;
    tellAll();
  }
  // Nobody waits on a slow network for longer than this: the short list stands in, and the long one is used
  // from when it comes.
  setTimeout(settle, WAIT_MS);
  asked = Promise.all([askFor("medicines", url), askFor("supplements", supplementsUrl)]).then(() => {
    if (files.medicines === undefined || files.supplements === undefined) asked = undefined;
  });
  return asked;
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
};
const current = () => (lists ??= nameLists([]));

/** The medicine names there are now. */
export const useDrugNames = () => useSyncExternalStore(subscribe, current, current);

/**
 * Whether the long list of medicines is still on its way, for whoever must not read a page by the short list alone (a
 * pasted medication list). False once it is here, and once it couldn't be had: the short list stands in then.
 * Only for a screen that has asked (`loadDrugNames`).
 */
export const useDrugNamesLoading = () =>
  useSyncExternalStore(
    subscribe,
    () => !settled,
    () => !settled,
  );
