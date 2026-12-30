import type { ScannedMedication } from "@caretook/data/domain";
import type { ComponentProps } from "react";
import type { ReviewSaved } from "~/components/scan";

import { expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { found } from "../../../test/found";
import { LabelCheck } from "./MedicationLabelCheck";

// A label of a medicine the group has, whose pharmacy may be either of two contacts. Everything is made up.

type Writes = ComponentProps<typeof LabelCheck>["writes"];
const PHARMACY = "Maple Example Pharmacy";
const SCANNED: ScannedMedication = {
  name: "Lisinopril",
  nameRead: null,
  strength: "10 mg",
  form: "tablet",
  directions: null,
  quantity: null,
  refillsLeft: 2,
  rxNumber: null,
  lastFilledOn: null,
  type: "prescription",
  schedule: null,
  prescriberName: null,
  pharmacyName: PHARMACY,
};
const open = async (contacts: readonly string[], prescriber?: string) => {
  const add = vi.fn<Writes["add"]>().mockResolvedValue({ ok: true } satisfies ReviewSaved);
  const update = vi.fn<Writes["update"]>().mockResolvedValue({ ok: true } satisfies ReviewSaved);
  await render(
    <LabelCheck
      scanned={{ ...SCANNED, prescriberName: prescriber ?? null }}
      current={[
        {
          id: "here",
          name: "Lisinopril",
          strength: "10 mg",
          refillsLeft: 5,
          lastFilledOn: null,
          rxNumber: null,
          quantity: null,
          pharmacyId: null,
        },
      ]}
      providers={[...contacts, ...(prescriber ? [prescriber] : [])].map((name) => ({
        id: name,
        name,
        type: name === prescriber ? "clinician" : "pharmacy",
        specialty: null,
        placeIds: [],
        status: "current",
        isPrimary: false,
        deletedAt: null,
      }))}
      writes={{ allergyTo: () => null, add, update }}
      onSaved={vi.fn()}
      onMore={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  return { add, update };
};
const at = (css: string) => document.querySelector<HTMLElement>(css);
const press = async (css: string) => userEvent.click(await found(() => at(css)));

test("an Update whose pharmacy nobody answered tells the save so", async () => {
  // Two shops of one chain: either may be the label's.
  const { update } = await open([`${PHARMACY} Northside`, `${PHARMACY} Lakeview`]);
  await found(() => at('[data-scan-ask="pharmacy"]'));
  await press("[data-scan-save]");
  await expect.poll(() => update.mock.calls[0]?.[2]).toEqual(["pharmacy"]);
});

test("a pharmacy mended in the row's own box, as the label turns into a new medicine, stands under Checked", async () => {
  await open([]);
  // An update has no question for a pharmacy the group doesn't have: it is a line like the rest.
  expect(at('[data-scan-ask="pharmacy"]')).toBeNull();
  await press('[data-scan-value="strength"]');
  const box = (key: string) => found(() => at(`[data-scan-row-field="${key}"] input`));
  await userEvent.fill(await box("pharmacy"), "Cedar Example Pharmacy");
  await userEvent.fill(await box("strength"), "20 mg");
  await press("[data-scan-done]");
  await expect
    .poll(() => at('[data-scan-part="checked"] [data-scan-answered="pharmacy"]')?.textContent)
    .toContain("Cedar Example Pharmacy");
});

test("a prescriber typed over the contact it was matched with is saved as typed, not as that contact", async () => {
  const { add } = await open([], "Dr. Rowan Example");
  await press('[data-scan-value="strength"]');
  const box = (key: string) => found(() => at(`[data-scan-row-field="${key}"] input`));
  await userEvent.fill(await box("prescriber"), "Dr. Juniper Sample");
  await userEvent.fill(await box("strength"), "20 mg");
  await press("[data-scan-done]");
  await press("[data-scan-save]");
  await expect.poll(() => add.mock.calls[0]?.[0].prescriberName).toBe("Dr. Juniper Sample");
  expect(add.mock.calls[0]?.[0].picked?.prescriber).toBeUndefined();
});
