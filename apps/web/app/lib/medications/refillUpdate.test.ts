import type { ScannedMedication } from "@caretook/data/domain";
import type { PickableProvider } from "../providers/providerPicker";
import type { RefillCurrent } from "./refillUpdate";

import { expect, it } from "vitest";
import { checkedMedication, labelRow } from "./labelCheck";
import { otherStrengths, refillUpdate } from "./refillUpdate";

// All made up.
const LABEL: ScannedMedication = {
  name: "Lisinopril",
  nameRead: null,
  strength: "10 mg",
  form: "tablet",
  directions: "Take 1 tablet by mouth daily",
  quantity: null,
  refillsLeft: null,
  rxNumber: null,
  lastFilledOn: null,
  type: "prescription",
  schedule: null,
  prescriberName: null,
  pharmacyName: null,
};

const HERE: RefillCurrent = {
  id: "med-1",
  name: "Lisinopril",
  strength: "10 MG",
  refillsLeft: 3,
  lastFilledOn: "2026-10-02",
  rxNumber: "7000001",
  quantity: "30",
  pharmacyId: "elm",
};

const pharmacy = (id: string, name: string): PickableProvider => ({
  id,
  name,
  type: "pharmacy",
  specialty: null,
  placeIds: [],
  status: "current",
  isPrimary: false,
  deletedAt: null,
});
const CONTACTS = [pharmacy("elm", "Elm Street Pharmacy"), pharmacy("oak", "Oak Example Pharmacy")];

it("answers the one match with what the label says anew, and nothing else", () => {
  const label = {
    ...LABEL,
    refillsLeft: 2,
    lastFilledOn: "2026-11-03",
    rxNumber: "7000001",
    directions: "x",
  };
  expect(refillUpdate(label, [HERE], CONTACTS)).toEqual({
    id: "med-1",
    name: "Lisinopril",
    changes: [
      { field: "refillsLeft", from: "3", to: "2" },
      { field: "lastFilledOn", from: "2026-10-02", to: "2026-11-03" },
    ],
    patch: { refillsLeft: 2, lastFilledOn: "2026-11-03" },
    before: { refillsLeft: 3, lastFilledOn: "2026-10-02" },
  });
});

it("answers no change for the same values, however they are spaced, and for what the label lacks", () => {
  const same = {
    ...LABEL,
    refillsLeft: 3,
    lastFilledOn: "2026-10-02",
    rxNumber: " 7000001 ",
    quantity: "30",
  };
  expect(refillUpdate(same, [HERE], CONTACTS)).toMatchObject({ id: "med-1", changes: [], patch: {} });
  expect(refillUpdate(LABEL, [HERE], CONTACTS)).toMatchObject({ changes: [], patch: {} });
});

it("counts no refills left as a value, and fills what the medication had none of", () => {
  const bare = { ...HERE, refillsLeft: null, rxNumber: null, quantity: null };
  const label = { ...LABEL, refillsLeft: 0, rxNumber: "7000002", quantity: "90 tablets" };
  expect(refillUpdate(label, [bare], CONTACTS)).toMatchObject({
    changes: [
      { field: "refillsLeft", from: null, to: "0" },
      { field: "rxNumber", from: null, to: "7000002" },
      { field: "quantity", from: null, to: "90 tablets" },
    ],
    patch: { refillsLeft: 0, rxNumber: "7000002", quantity: "90 tablets" },
    before: { refillsLeft: null, rxNumber: null, quantity: null },
  });
});

it("matches where one side says no strength, and by a brand's name", () => {
  expect(refillUpdate({ ...LABEL, strength: null }, [HERE], CONTACTS)?.id).toBe("med-1");
  expect(refillUpdate(LABEL, [{ ...HERE, strength: null }], CONTACTS)?.id).toBe("med-1");
  expect(refillUpdate(LABEL, [{ ...HERE, name: "Lisinopril (Examplol)" }], CONTACTS)?.name).toBe(
    "Lisinopril (Examplol)",
  );
});

it("answers null for no match, two matches, another strength or a stopped medication", () => {
  expect(refillUpdate(LABEL, [], CONTACTS)).toBeNull();
  expect(refillUpdate(LABEL, [{ ...HERE, name: "Metformin" }], CONTACTS)).toBeNull();
  expect(refillUpdate(LABEL, [HERE, { ...HERE, id: "med-2" }], CONTACTS)).toBeNull();
  expect(refillUpdate(LABEL, [{ ...HERE, strength: "20 mg" }], CONTACTS)).toBeNull();
  expect(refillUpdate(LABEL, [{ ...HERE, status: "discontinued" }], CONTACTS)).toBeNull();
  expect(refillUpdate({ ...LABEL, name: "" }, [HERE], CONTACTS)).toBeNull();
  // The stopped one is no second match.
  expect(refillUpdate(LABEL, [HERE, { ...HERE, id: "med-2", status: "completed" }], CONTACTS)?.id).toBe(
    "med-1",
  );
});

it("changes the pharmacy only to the one contact of that name", () => {
  expect(refillUpdate({ ...LABEL, pharmacyName: "Oak Example Pharmacy" }, [HERE], CONTACTS)).toMatchObject({
    changes: [{ field: "pharmacy", from: "Elm Street Pharmacy", to: "Oak Example Pharmacy" }],
    patch: { pharmacyId: "oak" },
    before: { pharmacyId: "elm" },
  });
  expect(refillUpdate({ ...LABEL, pharmacyName: "Elm Street Pharmacy" }, [HERE], CONTACTS)?.changes).toEqual(
    [],
  );
  // No contact of that name, and two of it: left out.
  expect(
    refillUpdate({ ...LABEL, pharmacyName: "Maple Example Pharmacy" }, [HERE], CONTACTS)?.changes,
  ).toEqual([]);
  const twins = [...CONTACTS, pharmacy("oak-2", "Oak Example Pharmacy")];
  expect(refillUpdate({ ...LABEL, pharmacyName: "Oak Example Pharmacy" }, [HERE], twins)?.changes).toEqual(
    [],
  );
});

it("a pharmacy still asked about changes nothing; the one picked is the one written", () => {
  const label = { ...LABEL, refillsLeft: 5, pharmacyName: "Oak Example Pharmacy" };
  const pharmacyOf = (more: Partial<ScannedMedication>) =>
    refillUpdate({ ...label, ...more }, [HERE], CONTACTS)?.patch.pharmacyId;
  expect(pharmacyOf({})).toBe("oak");
  expect(pharmacyOf({ doubt: ["pharmacyName"] })).toBeUndefined();
  const twin = pharmacy("oak-2", "Oak Example Pharmacy");
  expect(
    refillUpdate({ ...label, picked: { pharmacy: "oak-2" } }, [HERE], [...CONTACTS, twin])?.patch.pharmacyId,
  ).toBe("oak-2");
});

it("a shop entered twice is no other shop: the medicine keeps its own, unless the person picked this one", () => {
  const all = [...CONTACTS, pharmacy("elm-2", "Elm Street")];
  const label = { ...LABEL, pharmacyName: "Elm Street", picked: { pharmacy: "elm-2" } };
  expect(refillUpdate(label, [HERE], all)).toMatchObject({ changes: [], patch: {} });
  expect(refillUpdate(label, [HERE], all, true)?.patch).toEqual({ pharmacyId: "elm-2" });
  // Another shop is a change, answered or not.
  expect(refillUpdate({ ...label, picked: { pharmacy: "oak" } }, [HERE], all)?.patch).toEqual({
    pharmacyId: "oak",
  });
});

it("a combination takes its label's refill in whichever order its ingredients were typed", () => {
  const ingredients = {
    lines: [
      { name: "acetaminophen", strength: "325 mg" },
      { name: "hydrocodone", strength: "5 mg" },
    ],
  };
  const name = "Hydrocodone-acetaminophen";
  const label = { ...LABEL, name, strength: "5-325 mg", refillsLeft: 5 };
  const kept = { ...HERE, name, strength: "5-325 mg", ingredients };
  expect(refillUpdate(label, [kept], CONTACTS)?.patch.refillsLeft).toBe(5);
});

it("a liquid takes its label's refill with or without what the amount is in, and no other strength's", () => {
  const ingredients = { per: "5 mL", lines: [{ strength: "250 mg" }] };
  const kept = { ...HERE, strength: "250 mg/5 mL", ingredients };
  const refills = (strength: string) =>
    refillUpdate({ ...LABEL, strength, refillsLeft: 5 }, [kept], CONTACTS)?.patch.refillsLeft;
  expect(["250 mg/5 mL", "250mg", "125 mg/5 mL", "250 mg/1 mL"].map(refills)).toEqual([
    5,
    5,
    undefined,
    undefined,
  ]);
});

it("a brand kept with its ingredient's strength takes no other strength's refill", () => {
  const ingredients = { lines: [{ name: "acetaminophen", strength: "325 mg" }] };
  const kept = { ...HERE, name: "Example Relief", strength: "acetaminophen 325 mg", ingredients };
  const label = { ...LABEL, name: "Example Relief", refillsLeft: 5 };
  expect(refillUpdate({ ...label, strength: "500 mg" }, [kept], CONTACTS)).toBeNull();
  expect(refillUpdate({ ...label, strength: "325 mg" }, [kept], CONTACTS)?.patch.refillsLeft).toBe(5);
});

it("a multivitamin with other amounts is no refill of the one kept; one read in part still is", () => {
  const box = (...lines: { name: string; strength?: string }[]) => ({
    ...LABEL,
    name: "Example Daily",
    strength: null,
    quantity: "120 tablets",
    ingredients: { per: "2 tablets", lines },
  });
  const kept = {
    ...HERE,
    name: "Example Daily",
    strength: null,
    ingredients: box({ name: "Zinc", strength: "11 mg" }, { name: "Vitamin D", strength: "25 mcg" })
      .ingredients,
  };
  // As the check hands it over: one row read alone gives the box its strength.
  const refillOf = (one: RefillCurrent, ...lines: Parameters<typeof box>) => {
    const { values, unsure } = labelRow(box(...lines), CONTACTS).reading;
    return refillUpdate(checkedMedication(box(...lines), { values, unsure }), [one], CONTACTS) !== null;
  };
  const isRefill = (...lines: Parameters<typeof box>) => refillOf(kept, ...lines);
  expect(isRefill({ name: "vitamin D", strength: "25mcg" }, { name: "zinc", strength: "11 MG" })).toBe(true);
  expect(isRefill({ name: "Zinc", strength: "8 mg" }, { name: "Vitamin D", strength: "25 mcg" })).toBe(false);
  // One row missed, one with no amount, and one the kept medicine doesn't name.
  expect(isRefill({ name: "Zinc", strength: "11 mg" })).toBe(true);
  expect(isRefill({ name: "Zinc", strength: "8 mg" })).toBe(false);
  expect(isRefill({ name: "Zinc" }, { name: "Vitamin D", strength: "25 mcg" })).toBe(true);
  expect(isRefill({ name: "Zinc", strength: "11 mg" }, { name: "Biotin", strength: "30 mcg" })).toBe(true);
  expect(isRefill({ name: "Biotin", strength: "30 mcg" })).toBe(true);
  // The kept one gives the row read no amount.
  const bare = {
    ...kept,
    ingredients: box({ name: "Zinc" }, { name: "Vitamin D", strength: "25 mcg" }).ingredients,
  };
  expect(refillOf(bare, { name: "Zinc", strength: "11 mg" })).toBe(true);
  // One more line of that name with no amount hides no amount that differs.
  const twice = {
    ...kept,
    ingredients: box({ name: "Zinc", strength: "11 mg" }, { name: "Zinc (gluconate)" }).ingredients,
  };
  expect(refillOf(twice, { name: "Zinc", strength: "8 mg" })).toBe(false);
  expect(refillOf(twice, { name: "Zinc", strength: "11 mg" })).toBe(true);
  // Its one ingredient under another name: the strengths are all there is to tell by.
  const salt = { ...kept, ingredients: box({ name: "Zinc gluconate", strength: "11 mg" }).ingredients };
  expect(refillOf(salt, { name: "Zinc", strength: "8 mg" })).toBe(false);
  expect(refillOf(salt, { name: "Zinc", strength: "11 mg" })).toBe(true);
});

it("offers the medicine of the name at another strength, and writes that strength only once it is named", () => {
  const label = { ...LABEL, strength: "20 mg", refillsLeft: 2 };
  expect(otherStrengths(label, [HERE]).map(({ id }) => id)).toEqual(["med-1"]);
  expect(refillUpdate(label, [HERE], CONTACTS)).toBeNull();
  expect(refillUpdate(label, [HERE], CONTACTS, false, "med-1")).toMatchObject({
    changes: [{ field: "strength", from: "10 MG", to: "20 mg" }, { field: "refillsLeft" }],
    patch: { strength: "20 mg", refillsLeft: 2 },
    before: { strength: "10 MG", refillsLeft: 3 },
  });
});

it("offers no new strength where the group has that one, or where the two can't be weighed", () => {
  const at = (strength: string | null, more: Partial<RefillCurrent> = {}) => ({ ...HERE, strength, ...more });
  const offered = (label: string | null, ...current: RefillCurrent[]) =>
    otherStrengths({ ...LABEL, strength: label }, current).length;
  // The label's own strength stands beside another.
  expect(offered("20 mg", at("10 mg"), at("20 mg", { id: "med-2" }))).toBe(0);
  expect(offered("20 mg", at("10 mg"), at("5 mg", { id: "med-2" }))).toBe(2);
  // The same amount in another unit, or for another volume.
  expect(offered("1000 mg", at("1 g"))).toBe(0);
  expect(offered("500 mcg", at("0.5 mg"))).toBe(0);
  expect(offered("250 mg/5 mL", at("50 mg/mL"))).toBe(0);
  expect(offered("250 mg/5 mL", at("125 mg/5 mL"))).toBe(1);
  // Two amounts, each weighed.
  expect(offered("4 g/0.5 g", at("2 g/0.25 g"))).toBe(1);
  expect(offered("4 g/500 mg", at("4 g/0.5 g"))).toBe(0);
  expect(offered("3 mg/70 mg", at("6 mg/140 mg"))).toBe(1);
  expect(offered("6 mg/140 mg", at("6-140 mg"))).toBe(0);
  // A cream's, for its weight.
  expect(offered("1 mg/g", at("0.5 mg/g"))).toBe(1);
  expect(offered("10 mg/5 g", at("1 mg/g"))).toBe(1);
  // No telling: a volume against none, another kind of unit, no strength.
  expect(offered("5 mg/5 mL", at("10 mg"))).toBe(0);
  expect(offered("1000 IU", at("50 mg"))).toBe(0);
  expect(offered(null, at("10 mg"))).toBe(0);
  expect(offered("20 mg", at(null))).toBe(0);
  // Named ingredients keep their own amounts; one stopped is nobody's current dose.
  const named = { ingredients: { lines: [{ name: "Lisinopril", strength: "10 mg" }] } };
  expect(offered("20 mg", at("10 mg", named))).toBe(0);
  expect(offered("20 mg", at("10 mg", { status: "discontinued" }))).toBe(0);
});

it("takes a label for a refill where its amount is the group's in another unit", () => {
  const label = { ...LABEL, strength: "1000 mg", refillsLeft: 2 };
  const kept = { ...HERE, strength: "1 g" };
  const update = refillUpdate(label, [kept], CONTACTS);
  // The strength stays as the group wrote it.
  expect(update).toMatchObject({ id: "med-1", patch: { refillsLeft: 2 } });
  expect(update?.patch.strength).toBeUndefined();
  // One of a box's ingredients too.
  const box = (strength: string) => ({ lines: [{ name: "Zinc", strength }, { name: "Biotin" }] });
  const zinc = { ...kept, name: "Zinc", strength: null, ingredients: box("0.5 g") };
  const of = (strength: string) =>
    refillUpdate({ ...LABEL, name: "Zinc", strength: null, ingredients: box(strength) }, [zinc], CONTACTS);
  expect(of("500 mg")).not.toBeNull();
  expect(of("250 mg")).toBeNull();
});
