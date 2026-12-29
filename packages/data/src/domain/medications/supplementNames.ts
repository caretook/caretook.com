// The one list of supplement names: a scanned facts panel is read by it (`scan/factsPanel.ts`), and the
// medication form's ingredient boxes suggest from it. Each is one substance, spelled as it is shown.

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

const BY_LOWER = new Map(SUPPLEMENT_NAMES.map((name) => [name.toLowerCase(), name]));

/** A listed name inside a line: "acetaminophen", but "S-adenosylmethionine" and "DHA" as they are. */
export const smallName = (name: string) =>
  /^\p{Lu}\p{Ll}/u.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;

/** How an ingredient line writes a listed name, scanned or suggested alike: a supplement as its list does, a medicine small. */
export const ingredientName = (name: string) => BY_LOWER.get(name.toLowerCase()) ?? smallName(name);
