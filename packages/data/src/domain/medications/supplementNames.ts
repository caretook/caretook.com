import { shownIngredientName } from "./ingredientCase";

// The supplement names every app has from the start: a scanned facts panel is read by them (`scan/factsPanel.ts`),
// and the medication form's ingredient boxes suggest from them. Each is one substance, spelled as it is shown. The
// long list (`supplementNames.txt`, the web's `drugNames.ts`) adds to them once it is here.

/** Common supplements that the list of medicines lacks, or has only with more words. */
const COMMON = `
  Alpha lipoic acid,Ashwagandha,Astaxanthin,Beta carotene,Biotin,Black cohosh,Boron,Bromelain,Calcium,Chamomile,
  Choline,Chondroitin,Chromium,Cinnamon,Coenzyme Q10,Collagen,Copper,CoQ10,Cranberry,Creatine,DHA,Echinacea,
  Elderberry,EPA,Evening primrose oil,Fish oil,Flaxseed,Folate,GABA,Garlic,Ginger,Ginkgo biloba,Ginseng,Glucosamine,
  Green tea,Inositol,Iodine,Iron,Krill oil,L-Theanine,Lutein,Lysine,Magnesium,Milk thistle,Molybdenum,MSM,Potassium,
  Psyllium,Quercetin,Resveratrol,Rhodiola,Saw palmetto,Selenium,Spirulina,Thiamin,Turmeric,Valerian,Zeaxanthin,Zinc
`;
const VITAMINS = "A B1 B2 B3 B5 B6 B7 B9 B12 C D D2 D3 E K K1 K2";

export const SUPPLEMENT_NAMES: readonly string[] = [
  ...COMMON.split(","),
  ...VITAMINS.split(" ").map((letter) => `Vitamin ${letter}`),
].map((name) => name.trim());

/** The listed supplement that words are, as its list spells it, or null. */
export type FindSupplement = (text: string) => string | null;

/** Spaces, hyphens and dots aside: "Coenzyme Q-10" is Coenzyme Q10. */
const keyOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Finds a name of `names`, the first of two that differ only in hyphens; one with an "L-" without it too, and the other way round, and one of many or one ("Raspberry ketone"). */
export function supplementFinder(names: readonly string[]): FindSupplement {
  const byKey = new Map<string, string>();
  const add = (key: string, name: string) => byKey.has(key) || byKey.set(key, name);
  for (const name of names) add(keyOf(name), name);
  for (const name of names) if (/^L-/.test(name)) add(keyOf(name.slice(2)), name);
  return (text) => {
    const key = keyOf(text);
    const other = key.length < 4 ? undefined : key.endsWith("s") ? key.slice(0, -1) : `${key}s`;
    return (
      byKey.get(key) ??
      (/^\s*l[-\s]/i.test(text) ? byKey.get(key.slice(1)) : undefined) ??
      (other && byKey.get(other)) ??
      null
    );
  };
}

/** The supplements there are to look among: the common ones, then a long list's others. */
export type SupplementList = { names: readonly string[]; find: FindSupplement };

const findCommon = supplementFinder(SUPPLEMENT_NAMES);

/** `long`: the long list, less those the common ones spell their own way ("Beta-Carotene"). */
export function supplementList(long: readonly string[] = []): SupplementList {
  const names = [...SUPPLEMENT_NAMES, ...long.filter((name) => !findCommon(name))];
  return { names, find: supplementFinder(names) };
}

export const COMMON_SUPPLEMENTS = supplementList();

/** A listed name inside a line: "acetaminophen", but "S-adenosylmethionine" and "DHA" as they are. */
export const smallName = (name: string) =>
  /^\p{Lu}\p{Ll}/u.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;

/** How an ingredient line writes a listed name, scanned or suggested alike: a supplement as its list does, a medicine with a capital first. */
export const ingredientName = (name: string, find: FindSupplement = findCommon) =>
  find(name) ?? shownIngredientName(name);
