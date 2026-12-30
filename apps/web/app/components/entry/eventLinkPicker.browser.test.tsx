import type { MedicationIngredients } from "@caretook/data/schema";

import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { fx, hoursAgo, TEST_GROUP } from "../../../test/fixtures";
import * as entryRoute from "../../routes/app/groups/entry/route";

// The link picker's choices name a medicine by its short name, so two of one
// name are told apart by their second line (`medicationsWithin`): what is in
// each, or every strength where that is the same too. Linking itself is
// eventLinkedEntries.browser.test.tsx's.

const EVENT = fx.event({ title: "Clinic visit", occurredAt: hoursAgo(3) });

/** The second line of the choice for a dose of each medicine, the day and time (the same for all) left on. */
const secondLines = async (medicines: { name: string; ingredients: MedicationIngredients }[]) => {
  const occurredAt = hoursAgo(4);
  const pairs = medicines.map((m) => {
    const medication = fx.medication(m);
    return { medication, dose: fx.dose({ medicationId: medication.id, occurredAt }) };
  });
  await renderWithDevice({
    route: { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
    url: `/app/groups/${TEST_GROUP.id}/entries/${EVENT.id}`,
    role: "owner",
    fixtures: [EVENT, ...pairs.flatMap(({ medication, dose }) => [medication, dose])],
  });
  await userEvent.click(page.getByRole("button", { name: "Link an entry" }));
  const option = (id: string) => document.querySelector(`[role="option"][data-key="${id}"]`);
  const label = (id: string) => option(id)?.firstElementChild?.textContent ?? "";
  for (const { medication, dose } of pairs)
    await expect.poll(() => label(dose.id)).toMatch(new RegExp(`^${String(medication.row.name)}: Given`));
  return pairs.map(({ dose }) => option(dose.id)!.children[1]!.textContent);
};

const of = (strengths: Record<string, string>): MedicationIngredients => ({
  per: "15 mL",
  lines: Object.entries(strengths).map(([name, strength]) => ({ name, strength })),
});

test("two medicines of one name with the same ingredients say their strengths apart", async () => {
  const [one, other] = await secondLines([
    { name: "Fictional Cold", ingredients: of({ acetaminophen: "325 mg", guaifenesin: "200 mg" }) },
    { name: "Fictional Cold", ingredients: of({ acetaminophen: "650 mg", guaifenesin: "400 mg" }) },
  ]);
  expect(one).toContain("325 mg");
  expect(other).toContain("650 mg");
});

test("two of one name with equally many ingredients, too many to list, are told apart", async () => {
  const many = (last: string) =>
    of(Object.fromEntries(["zinc", "biotin", "niacin", "folate", "iodine", last].map((n) => [n, "10 mg"])));
  const [one, other] = await secondLines([
    { name: "Fictional Multi", ingredients: many("selenium") },
    { name: "Fictional Multi", ingredients: many("copper") },
  ]);
  expect(one).not.toBe(other);
  // The last ingredient is the one that differs: the line shows it all, on as many rows as it takes.
  for (const option of document.querySelectorAll('[role="option"]')) {
    const line = option.children[1]!;
    expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
  }
});
