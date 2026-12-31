import { strengthKey } from "../../db/schema/medications/medicationIngredients";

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
