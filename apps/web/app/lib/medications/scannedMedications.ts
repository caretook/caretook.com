import type { ListedField, ScannedMedication, ScanRow } from "@caretook/data/domain";
import type { MedicationContentInput, MedicationIngredients } from "@caretook/data/schema";
import type { Here } from "../scan/reviewRows";

import {
  MEDICATION_FORMS,
  MEDICATION_LIMITS,
  namedLines,
  strengthKey,
  strengthsTogether,
} from "@caretook/data/schema";
import { fold } from "../providers/providerDirectory";

// A scanned list's rows on their way to the group's medications: which are here
// already, what a typed value may be, and what one is saved as. Pure.

export { strengthKey };

type Listed = Partial<Record<ListedField, string>>;

const nameKey = (name: string | null | undefined) =>
  fold(name ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Whether two texts say the same, however they are spaced or cased; none is the empty one. */
export const sameText = (one: string | null | undefined, other: string | null | undefined) => {
  const said = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return said(one) === said(other);
};

/** Words in brackets that say how a medicine comes out, not a brand: with them it is another medicine. */
const RELEASE =
  /\b(?:cd|cr|dr|ec|er|ir|la|odt|sa|sr|xl|xr|xt|(?:extended|delayed|immediate|sustained|controlled|modified|slow|prolonged)[ -]release|(?:long|short|rapid|fast)[ -]acting|enteric)\b/;

/** What may stand beside a release that is said by itself ("extended release oral tablets", "ER once daily"). */
const BESIDE_RELEASE =
  /\b(?:tablets?|capsules?|caplets?|film|coated|oral|once|daily|hours?|hr|form|formula)\b|[^\p{L}]/gu;
const isReleaseAlone = (part: string) => {
  // Without its digits: "24hr" is one word to `\b`.
  const words = part.replace(/\d+/g, " ");
  return RELEASE.test(words) && !words.replace(new RegExp(RELEASE, "g"), "").replace(BESIDE_RELEASE, "");
};

/** Brackets that open by adding something to the medicine, in the app's two languages. */
const WITH_MORE = /^(?:w\/|(?:with|plus|and|con|más|mas|y)\b|[+&])/;

/**
 * A name as "Generic (Brand, Brand)" holds it: the generic, and each brand in the brackets. A release said there
 * by itself is the whole medicine's: only the whole name is it. One in a brand's name ("Wellbutrin XL") is that
 * brand's: the brand as written is it, the generic alone isn't.
 */
const nameParts = (name: string) => {
  const whole = nameKey(name);
  const [, generic, inside] = /^([^()]+?) ?\(([^()]+)\)$/.exec(whole) ?? [];
  if (!generic || !inside) return { generic: whole, brands: [] };
  // Something more in it ("with vitamin D", "plus…") is no brand: only the whole name is that medicine.
  if (WITH_MORE.test(inside)) return { generic: whole, brands: [] };
  const brands = inside.split(/[,;/]/).map((brand) => brand.trim());
  if (brands.some(isReleaseAlone)) return { generic: whole, brands: [] };
  return { generic: RELEASE.test(inside) ? whole : generic, brands: brands.filter(Boolean) };
};

/**
 * Whether two names are one medicine's: the same, or one of them the other's without its brands, or a brand
 * alone. Two that each give a brand share one: "Insulin (Lantus)" isn't "Insulin (Humalog)".
 */
export const isSameName = (one: string | null | undefined, other: string | null | undefined) => {
  if (!nameKey(one) || !nameKey(other)) return false;
  if (nameKey(one) === nameKey(other)) return true;
  const [a, b] = [nameParts(one!), nameParts(other!)];
  if (a.brands.length && b.brands.length)
    return a.generic === b.generic && a.brands.some((brand) => b.brands.includes(brand));
  return a.generic === b.generic || a.brands.includes(b.generic) || b.brands.includes(a.generic);
};

type Strong = { name: string; strength: string | null; ingredients?: MedicationIngredients | null };

/**
 * Whether a page's strength is another than the medication's: both say one, and the page's is none of the ways the
 * medication's is said. Those are its ingredients' together as a label prints them ("325 mg", "5-325 mg"), with or
 * without what the amounts are for ("250 mg/5 mL", "250 mg"), or the text it shows, each in any unit ("1000 mg" for
 * "1 g"). The one rule wherever a page's strength is weighed against the group's.
 */
export const isOtherStrength = (
  page: string | null | undefined,
  { name = "", strength, ingredients }: Partial<Strong>,
) => {
  const together = ingredients
    ? [false, true].map((basis) => strengthsTogether({ name, ingredients }, { basis }))
    : [strength];
  const ways = together.some(strengthKey) ? [...together, strength] : [];
  return !!strengthKey(page) && ways.length > 0 && !ways.some((way) => isSameAmount(page, way));
};

/** A strength as numbers: its amount or amounts, their unit, and what they are for ("/5 mL"). */
const AMOUNT = /^([\d.]+(?:-[\d.]+)*)([a-z%µμ]+)(?:\/([\d.]*)([a-z]+))?$/;
/** The units of mass in micrograms: the ones that can be said as another. */
const MASS: Partial<Record<string, number>> = { g: 1e6, mg: 1e3, mcg: 1, µg: 1, μg: 1, ug: 1 };
const amountOf = (strength: string | null | undefined) => {
  const [, amounts, unit = "", per, volume = ""] = AMOUNT.exec(strengthKey(strength)) ?? [];
  if (!amounts) return null;
  const mass = MASS[unit];
  // "6 mg/140 mg" and "4 g/0.5 g" are two amounts, not one for a volume; a cream's "1 mg/g" is one for its weight.
  const second = volume === "g" && unit !== "g" ? undefined : MASS[volume];
  if (second && per)
    return mass && !amounts.includes("-")
      ? { each: [Number(amounts) * mass, Number(per) * second], unit: "mass/" }
      : null;
  const each = amounts.split("-").map((one) => (Number(one) * (mass ?? 1)) / (volume ? Number(per || 1) : 1));
  return each.every(Number.isFinite) ? { each, unit: `${mass ? "mass" : unit}/${volume}` } : null;
};
/**
 * How two strengths stand to each other as amounts: "1000 mg" is `same` as "1 g". Null where they can't be compared:
 * another kind of unit, one for a volume and one for none, or words that are no amount.
 */
export const compareStrengths = (
  one: string | null | undefined,
  other: string | null | undefined,
): "same" | "other" | null => {
  const [a, b] = [amountOf(one), amountOf(other)];
  if (!a || !b || a.unit !== b.unit || a.each.length !== b.each.length) return null;
  const near = a.each.every((amount, i) => Math.abs(amount - b.each[i]!) <= amount * 1e-9);
  return near ? "same" : "other";
};
/** Whether two strengths say the same: as text, however it is spaced or cased, or as amounts. */
const isSameAmount = (one: string | null | undefined, other: string | null | undefined) =>
  strengthKey(one) === strengthKey(other) || compareStrengths(one, other) === "same";

/**
 * Whether a scan is as strong as a medication of the same name: no ingredient both name is at another amount
 * ("Zinc 11 mg" for its "Zinc 8 mg"), nor is the strength another. An ingredient that either side lacks, or gives
 * no amount, tells nothing: a panel is often read in part. So a strength made of the scan's lines alone is weighed
 * only where they may be the whole panel under other names: none is one of the medication's, and no fewer were read.
 */
export const isSameStrength = (
  { name = "", strength, ingredients }: Partial<Strong>,
  one: Pick<Strong, "name" | "strength" | "ingredients">,
) => {
  const [read, kept] = [namedLines(ingredients), namedLines(one.ingredients)];
  const shared = read.flatMap((line) => {
    const its = kept.filter((other) => isSameName(other.name, line.name));
    return its.length ? [{ line, its }] : [];
  });
  const differs = shared.some(({ line, its }) => {
    const amounts = its.flatMap(({ strength }) => (strength ? [strength] : []));
    return (
      !!line.strength && amounts.length > 0 && !amounts.some((amount) => isSameAmount(line.strength, amount))
    );
  });
  if (differs) return false;
  const inPart = shared.length > 0 || (read.length > 0 && read.length < kept.length);
  const together = ingredients && strengthsTogether({ name, ingredients });
  return (inPart && strengthKey(strength) === strengthKey(together)) || !isOtherStrength(strength, one);
};

/**
 * Whether the group has this medicine among its current ones: `here` by the same name (`isSameName`) and
 * strength (`isSameStrength`, with a box's `ingredients`; or where one of the two says no strength, so nothing tells
 * them apart), `other` by the same name at another strength.
 */
export function isMedicationHere(
  values: Listed,
  current: readonly Strong[],
  ingredients?: MedicationIngredients | null,
): Here {
  const named = current.filter((one) => isSameName(one.name, values.name));
  if (!named.length) return false;
  return named.some((one) => isSameStrength({ ...values, ingredients }, one)) ? "here" : "other";
}

/** What two rows of one medicine share: its name and strength. */
export const sameMedication = (values: Listed) =>
  nameKey(values.name) && `${nameKey(values.name)}|${strengthKey(values.strength)}`;

const LONGEST: Partial<Record<ListedField, number>> = {
  name: MEDICATION_LIMITS.name,
  strength: MEDICATION_LIMITS.strength,
  directions: MEDICATION_LIMITS.directions,
  reason: MEDICATION_LIMITS.reason,
};

/**
 * The rows as the review may hold them: a value longer than its field takes is left out and its field unsure,
 * for one cut short would say something else.
 */
export const fitListed = (found: readonly ScanRow<ListedField>[]): ScanRow<ListedField>[] =>
  found.map((row) => {
    const long = (Object.keys(row.reading.values) as ListedField[]).filter(
      (key) => (row.reading.values[key]?.length ?? 0) > (LONGEST[key] ?? Infinity),
    );
    if (!long.length) return row;
    const values = { ...row.reading.values };
    for (const key of long) delete values[key];
    return { ...row, reading: { values, unsure: [...new Set([...row.reading.unsure, ...long])] } };
  });

/** A value typed into a row, as it is kept: no longer than its field, and a form only if it is one. */
export const acceptListed = (key: ListedField, value: string) =>
  key === "form"
    ? (MEDICATION_FORMS as readonly string[]).includes(value)
      ? value
      : ""
    : value.slice(0, LONGEST[key] ?? Infinity);

/**
 * What a list's row is saved as. Its type is the draft's best guess (`guessMedicationType`), none where its
 * name tells nothing. Its schedule is the one its directions plainly say,
 * else unknown. `stopped`: the page says it isn't taken now, so it is saved as stopped, for a reason and since
 * a day nobody read, and with no schedule to follow.
 */
export const listedMedicationInput = (scan: ScannedMedication, stopped: boolean): MedicationContentInput => ({
  name: scan.name,
  strength: scan.strength,
  form: scan.form,
  directions: scan.directions,
  ...(scan.reason && { reason: scan.reason }),
  type: scan.type,
  schedule: (!stopped && scan.schedule) || { type: "unknown" },
  ...(stopped && { status: "discontinued" as const, stopReason: "other" as const }),
});
