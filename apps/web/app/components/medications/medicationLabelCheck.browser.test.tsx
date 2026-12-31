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
type Kept = ComponentProps<typeof LabelCheck>["kept"];
/** `written`: a prescriber on the label who is no contact. */
const open = async (contacts: readonly string[], prescriber?: string, written?: string, kept?: Kept) => {
  const keep = vi.fn<NonNullable<ComponentProps<typeof LabelCheck>["keep"]>>();
  const add = vi.fn<Writes["add"]>().mockResolvedValue({ ok: true } satisfies ReviewSaved);
  const update = vi.fn<Writes["update"]>().mockResolvedValue({ ok: true } satisfies ReviewSaved);
  const { unmount } = await render(
    <LabelCheck
      kept={kept}
      keep={keep}
      scanned={{ ...SCANNED, prescriberName: prescriber ?? written ?? null }}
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
  return { add, update, keep, unmount };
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

/** The values under Checked, from the top. */
const checked = () =>
  [...document.querySelectorAll<HTMLElement>('[data-scan-part="checked"] [data-scan-answered-thing]')].map(
    (one) => one.dataset.scanAnsweredThing,
  );

test("a pharmacy mended in its box is under what was answered after it", async () => {
  await open([], undefined, "Dr. Juniper Sample");
  await press('[data-scan-value="strength"]');
  const box = (key: string) => found(() => at(`[data-scan-row-field="${key}"] input`));
  await userEvent.fill(await box("pharmacy"), "Cedar Example Pharmacy");
  await userEvent.fill(await box("strength"), "20 mg");
  await press("[data-scan-done]");
  await expect.poll(checked).toEqual(["value-pharmacy"]);
  await press('[data-scan-ask="prescriber"] [data-scan-answer]');
  await expect.poll(checked).toEqual(["value-prescriber", "value-pharmacy"]);
});

test("a label opened again has its answers as they stood, the newest first", async () => {
  const first = await open([], undefined, "Dr. Juniper Sample");
  await press("[data-scan-add-new]");
  await press('[data-scan-ask="prescriber"] [data-scan-answer]');
  await press('[data-scan-ask="pharmacy"] [data-scan-answer]');
  const newest = ["value-pharmacy", "value-prescriber"];
  await expect.poll(checked).toEqual(newest);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => first.keep.mock.lastCall).toBeDefined();
  await first.unmount();
  await open([], undefined, "Dr. Juniper Sample", first.keep.mock.lastCall![0]);
  await expect.poll(checked).toEqual(newest);
});

test("a name only begun in a question's box is there again when the label is", async () => {
  const first = await open([], undefined, "Dr. Juniper Sample");
  await press("[data-scan-add-new]");
  await press('[data-scan-ask="prescriber"] [data-scan-other]');
  const box = () => at('[data-scan-ask="prescriber"] input') as HTMLInputElement | null;
  await userEvent.fill(await found(box), "Dr. Rowan Ex");
  // The page goes with it in hand: nobody pressed Use this.
  await first.unmount();
  await open([], undefined, "Dr. Juniper Sample", first.keep.mock.lastCall![0]);
  expect((await found(box)).value).toBe("Dr. Rowan Ex");
});

test("an answer opened again is open when the label is, with what was typed over it", async () => {
  const first = await open([], undefined, "Dr. Juniper Sample");
  await press("[data-scan-add-new]");
  await press('[data-scan-ask="prescriber"] [data-scan-answer]');
  await press('[data-scan-answered="prescriber"] button');
  await press('[data-scan-ask="prescriber"] [data-scan-other]');
  const box = () => at('[data-scan-ask="prescriber"] input') as HTMLInputElement | null;
  await userEvent.fill(await found(box), "Dr. Rowan Ex");
  await first.unmount();
  await open([], undefined, "Dr. Juniper Sample", first.keep.mock.lastCall![0]);
  expect((await found(box)).value).toBe("Dr. Rowan Ex");
});

const SHOPS = [`${PHARMACY} Northside`, `${PHARMACY} Lakeview`];
const tapShop = () => press(`[data-scan-ask="pharmacy"] [data-scan-answer="${SHOPS[0]}"]`);
const changeShop = () => press('[data-scan-answered="pharmacy"] button');

test("the same contact tapped twice stays picked", async () => {
  const { add } = await open(SHOPS);
  await tapShop();
  await changeShop();
  await tapShop();
  await press("[data-scan-add-new]");
  await expect.poll(() => add.mock.calls[0]?.[0].picked?.pharmacy).toBe(SHOPS[0]);
});

test("a name typed in place of a picked contact lets it go", async () => {
  const { add } = await open(SHOPS);
  await tapShop();
  await changeShop();
  await press('[data-scan-ask="pharmacy"] [data-scan-other]');
  await userEvent.fill(await found(() => at("[data-scan-other-box]")), "Cedar Example Pharmacy");
  await press("[data-scan-use]");
  await press("[data-scan-add-new]");
  await expect.poll(() => add.mock.calls[0]?.[0].pharmacyName).toBe("Cedar Example Pharmacy");
  expect(add.mock.calls[0]?.[0].picked?.pharmacy).toBeUndefined();
});

test("a contact the app had matched, typed over before the last answer, stands under it once opened again", async () => {
  const DOCTOR = "Dr. Rowan Example";
  const first = await open([], DOCTOR);
  await press("[data-scan-add-new]");
  await press('[data-scan-answered="prescriber"] button');
  await press('[data-scan-ask="prescriber"] [data-scan-other]');
  await userEvent.fill(await found(() => at('[data-scan-ask="prescriber"] input')), "Dr. Juniper Sample");
  await press('[data-scan-ask="prescriber"] [data-scan-use]');
  await press('[data-scan-ask="pharmacy"] [data-scan-answer]');
  await expect.poll(checked).toEqual(["value-pharmacy"]);
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => first.keep.mock.lastCall).toBeDefined();
  await first.unmount();
  await open([], DOCTOR, undefined, first.keep.mock.lastCall![0]);
  await expect.poll(checked).toEqual(["value-pharmacy", "value-prescriber"]);
});
