import { foldHead } from "./pageColumns";

// Which kind of unit a common test is measured in. It proves no unit and names no value's meaning: it only says
// when a unit CAN'T be its test's (a chloride in U/L), which shows a value read beside the wrong test. A test or
// a unit it doesn't know, it says nothing of. Kinds, not units: every unit of a kind fits, in either system.

type Kind = "mass" | "moles" | "activity" | "hormone" | "share" | "count" | "volume" | "weight" | "time";

/** The kind a unit is of, or nothing where it is none of these. Folded: lower case, "µ" as "u", no spaces. */
function kindOf(unit: string): Kind | undefined {
  // A capital G or T before the litre is a count (giga, tera), where a small g is grams: told before folding.
  if (/^[GT]\s?\/\s?[Ll]$/.test(unit.trim())) return "count";
  const folded = unit.toLowerCase().replace(/[µμ]/g, "u").replace(/mcg/g, "ug").replace(/\s+/g, "");
  if (/^(?:[munp]?g)\/(?:[dm]?l)$/.test(folded)) return "mass";
  if (/^(?:[munp]?mol\/l|meq\/l)$/.test(folded)) return "moles";
  if (/^(?:u\/l|iu\/l|[un]?kat\/l)$/.test(folded)) return "activity";
  if (/^(?:[mu]iu\/(?:m?l)|mu\/l)$/.test(folded)) return "hormone";
  if (folded === "%") return "share";
  if (
    /^(?:(?:x|×)?10(?:\^|e|\*)?(?:3|6|9|12)\/(?:u?l)|[kmt]\/ul|thou\/ul|mill?\/ul|(?:cells)?\/ul)$/.test(
      folded,
    )
  )
    return "count";
  if (folded === "fl") return "volume";
  if (folded === "pg") return "weight";
  if (/^(?:s|sec|secs|seconds?)$/.test(folded)) return "time";
  return undefined;
}

/** Tests by their whole name, folded, with the kinds of unit each is given in. */
const TESTS: readonly (readonly [RegExp, readonly Kind[]])[] = [
  [
    /^(?:sodium|sodio|potassium|potasio|chloride|cloro|cloruros?|bicarbonate|bicarbonato|co2|carbon dioxide)$/,
    ["moles"],
  ],
  [/^(?:calcium|calcio|magnesium|magnesio|phosphorus|phosphate|fosforo|fosfato)$/, ["mass", "moles"]],
  [
    /^(?:glucose|glucosa|creatinine|creatinina|urea|bun|uric acid|acido urico|cholesterol|colesterol|ldl|triglycerides|trigliceridos|bilirubin|bilirrubina|iron|hierro)$/,
    ["mass", "moles"],
  ],
  [/^hdl$/, ["mass", "moles", "share"]],
  // A protein's fraction is given as a share of the whole too, and an enzyme's activity per millilitre.
  [/^(?:albumin|albumina|globulin|globulina)$/, ["mass", "moles", "share"]],
  [/^(?:h[ae]?moglobin|hemoglobina|hgb|hb)$/, ["mass", "moles"]],
  [
    /^(?:alt|ast|alp|ggt|ldh|ck|cpk|sgot|sgpt|tgo|tgp|amylase|amilasa|lipase|lipasa)$/,
    ["activity", "hormone"],
  ],
  [/^(?:h[ae]?matocrit|hematocrito|hct|hto)$/, ["share"]],
  [/^(?:wbc|rbc|platelets?|plaquetas|plt|leu[ck]ocytes|leucocitos|erythrocytes|eritrocitos)$/, ["count"]],
  [/^(?:mcv|vcm|mpv|vpm)$/, ["volume"]],
  [/^(?:mch|hcm)$/, ["weight"]],
  [/^(?:tsh|thyroid stimulating hormone)$/, ["hormone"]],
];

/** What a name carries beside the test: where it was taken from, or that it is the whole of it. */
const BESIDE = /\b(?:serum|plasma|blood|total|level|suero|plasma|sangre)\b/g;

const bare = (name: string) => foldHead(name).replace(BESIDE, " ").replace(/\s+/g, " ").trim();

/** A test's name with nothing beside the test in it: "Sodium" and "Sodium, Serum" are one test. */
export const unitTest = (name: string): string => bare(name);

/**
 * Whether a unit can't be its test's: both are known here, and the unit is of no kind the test is given in.
 * False for any test or unit this list doesn't hold.
 */
export function unitMisfits(name: string, unit: string): boolean {
  const test = bare(name);
  const kinds = TESTS.find(([pattern]) => pattern.test(test))?.[1];
  const kind = kindOf(unit);
  return !!kinds && !!kind && !kinds.includes(kind);
}
