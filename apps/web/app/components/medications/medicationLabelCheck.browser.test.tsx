import type { ScannedMedication } from "@caretook/data/domain";
import type { ComponentProps } from "react";
import type { ReviewSaved } from "~/components/scan";
import type { ScanPicture } from "~/lib/scan/scanFound";

import { expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { encoded } from "../../../test/encoded";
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
/** What the medicine the group has is, where it isn't the usual one. */
type Has = Partial<ComponentProps<typeof LabelCheck>["current"][number]>;
/** `written`: a prescriber on the label who is no contact. `label`: another label than the usual one. */
const open = async (
  contacts: readonly string[],
  prescriber?: string,
  written?: string,
  kept?: Kept,
  label = SCANNED,
  has: Has = {},
) => {
  const keep = vi.fn<NonNullable<ComponentProps<typeof LabelCheck>["keep"]>>();
  const add = vi.fn<Writes["add"]>().mockResolvedValue({ ok: true } satisfies ReviewSaved);
  const update = vi.fn<Writes["update"]>().mockResolvedValue({ ok: true } satisfies ReviewSaved);
  const { unmount } = await render(
    <LabelCheck
      kept={kept}
      keep={keep}
      scanned={{ ...label, prescriberName: prescriber ?? written ?? null }}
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
          ...has,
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
  await press('[data-scan-ask="newStrength"] [data-scan-answer=""]');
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
  await press('[data-scan-ask="newStrength"] [data-scan-answer=""]');
  await press('[data-scan-ask="prescriber"] [data-scan-answer]');
  await expect.poll(checked).toEqual(["value-prescriber", "value-newStrength", "value-pharmacy"]);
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

/** A made-up supplement: one amount was read two ways, one not at all, the rest surely. */
const NAMES = [
  "Calcium",
  "Chromium",
  "Copper",
  "Folate",
  "Iodine",
  "Manganese",
  "Niacin",
  "Selenium",
  "Zinc",
];
const amountOf = (name: string) =>
  name === "Chromium" ? undefined : name === "Manganese" ? "2.3 mg" : "11 mg";
const DAILY: ScannedMedication = {
  ...SCANNED,
  name: "Example Daily",
  strength: null,
  refillsLeft: null,
  type: "supplement",
  panel: "supplement",
  pharmacyName: null,
  ingredients: {
    per: "1 tablet",
    lines: NAMES.map((name) => ({ name, ...(amountOf(name) && { strength: amountOf(name) }) })),
  },
  lineReads: Object.fromEntries(
    NAMES.map((name) => {
      if (name === "Chromium") return [name, { amounts: [] }];
      const amounts = [{ amount: amountOf(name)!, looks: 3 }];
      return name === "Manganese"
        ? [name, { amounts: [...amounts, { amount: "23 mg", looks: 2 }], doubt: true as const }]
        : [name, { amounts }];
    }),
  ),
};
const openDaily = (kept?: Kept, label = DAILY, has?: Has) => open([], undefined, undefined, kept, label, has);
const ask = (name: string) => `[data-scan-ask="amount-${NAMES.indexOf(name)}"]`;
const fold = () => press("[data-scan-table-fold]");
const line = (name: string) => at(`[data-scan-table] [data-ingredient="amount-${NAMES.indexOf(name)}"]`);
const tapLine = async (name: string) =>
  userEvent.click(await found(() => line(name)?.querySelector("button")));
const strengths = (label: ScannedMedication | undefined) =>
  Object.fromEntries<string | undefined>(
    (label?.ingredients?.lines ?? []).map(({ name = "", strength }) => [name, strength]),
  );

test("an ingredient with no amount and one read two ways are asked one at a time, and saved as answered", async () => {
  const { add } = await openDaily();
  expect((await found(() => at(ask("Chromium")))).querySelector("[data-scan-says]")).not.toBeNull();
  expect(document.querySelectorAll("[data-scan-ask]")).toHaveLength(1);
  await press(`${ask("Chromium")} [data-scan-other]`);
  await userEvent.fill(await found(() => at("[data-scan-other-box]")), "35 mcg");
  await press("[data-scan-use]");
  const picks = await found(() => at(ask("Manganese")));
  expect(
    [...picks.querySelectorAll<HTMLElement>("[data-scan-answer]")].map((one) => one.dataset.scanAnswer),
  ).toEqual(["2.3 mg", "23 mg"]);
  await press(`${ask("Manganese")} [data-scan-answer="23 mg"]`);
  await found(() => at("[data-scan-all-checked]"));
  await press("[data-scan-save]");
  await expect.poll(() => add.mock.calls.length).toBe(1);
  expect(strengths(add.mock.calls[0]?.[0])).toMatchObject({
    Calcium: "11 mg",
    Chromium: "35 mcg",
    Manganese: "23 mg",
  });
});

test("Add waits for no amount: one left unanswered is saved as it was read, or with none", async () => {
  const { add } = await openDaily();
  await press("[data-scan-save]");
  await expect.poll(() => add.mock.calls.length).toBe(1);
  expect(strengths(add.mock.calls[0]?.[0])).toMatchObject({ Chromium: undefined, Manganese: "2.3 mg" });
});

test("an amount typed and not confirmed is saved with Add, and kept when another line is tapped", async () => {
  const { add } = await openDaily();
  await fold();
  await tapLine("Zinc");
  await press(`${ask("Zinc")} [data-scan-other]`);
  await userEvent.fill(await found(() => line("Zinc")?.querySelector("input")), "8 mg");
  await tapLine("Chromium");
  await expect.poll(() => line("Zinc")?.textContent).toContain("8");
  await press(`${ask("Chromium")} [data-scan-other]`);
  await userEvent.fill(await found(() => line("Chromium")?.querySelector("input")), "35 mcg");
  await press("[data-scan-save]");
  await expect.poll(() => add.mock.calls.length).toBe(1);
  expect(strengths(add.mock.calls[0]?.[0])).toMatchObject({ Zinc: "8 mg", Chromium: "35 mcg" });
});

test("a tap on any line of the table asks about that line where it stands, and one card shows at a time", async () => {
  const { add } = await openDaily();
  await fold();
  await tapLine("Selenium");
  const shown = () =>
    [...document.querySelectorAll("[data-scan-ask]")].filter((one) => !one.closest("[hidden]"));
  await expect.poll(() => shown().map((one) => one.closest("[data-ingredient]"))).toEqual([line("Selenium")]);
  await press(`${ask("Selenium")} [data-scan-other]`);
  await userEvent.fill(await found(() => line("Selenium")?.querySelector("input")), "55 mcg");
  await press(`${ask("Selenium")} [data-scan-use]`);
  await expect.poll(() => line("Selenium")?.textContent).toContain("55");
  // The one that waited is back, and can be asked about in the table too.
  await expect.poll(() => shown().map((one) => (one as HTMLElement).dataset.scanAsk)).toEqual(["amount-1"]);
  await tapLine("Chromium");
  await expect.poll(() => shown().map((one) => one.closest("[data-ingredient]"))).toEqual([line("Chromium")]);
  await press(`${ask("Chromium")} [data-scan-answer=""]`);
  await expect.poll(() => shown().map((one) => (one as HTMLElement).dataset.scanAsk)).toEqual(["amount-5"]);
  await press("[data-scan-save]");
  await expect.poll(() => strengths(add.mock.calls[0]?.[0]).Selenium).toBe("55 mcg");
});

test("what was answered stands under Checked while the table is folded, and in the table alone once it is open", async () => {
  await openDaily();
  await press(`${ask("Chromium")} [data-scan-answer=""]`);
  await expect.poll(checked).toEqual(["value-amount-1"]);
  await fold();
  await expect.poll(checked).toEqual([]);
  expect(line("Chromium")).not.toBeNull();
});

test("a label of a supplement the group has asks for none of its amounts", async () => {
  const lines = NAMES.map((name) => ({ name, strength: amountOf(name) ?? "35 mcg" }));
  const { update } = await openDaily(
    undefined,
    { ...DAILY, refillsLeft: 1 },
    { name: "Example Daily", strength: null, ingredients: { lines } },
  );
  await found(() => at("[data-scan-table-fold]"));
  expect(at("[data-scan-ask]")).toBeNull();
  // Nor can one be given there: an Update writes none.
  await fold();
  await found(() => line("Zinc"));
  expect(line("Zinc")?.querySelector("button")).toBeNull();
  await press("[data-scan-save]");
  await expect.poll(() => update.mock.calls.length).toBe(1);
});

test("an amount mended so that the label is of a supplement the group has can be mended again, the others not", async () => {
  const lines = NAMES.map((name) => ({ name, strength: name === "Zinc" ? "8 mg" : "11 mg" }));
  const read = { per: "1 tablet", lines: NAMES.map((name) => ({ name, strength: "11 mg" })) };
  await openDaily(
    undefined,
    { ...DAILY, refillsLeft: 1, ingredients: read, lineReads: undefined },
    { name: "Example Daily", strength: null, ingredients: { lines } },
  );
  await fold();
  await tapLine("Zinc");
  await press(`${ask("Zinc")} [data-scan-other]`);
  await userEvent.fill(await found(() => line("Zinc")?.querySelector("input")), "8 mg");
  await press(`${ask("Zinc")} [data-scan-use]`);
  await expect.poll(() => line("Iodine")?.querySelector("button")).toBeNull();
  expect(line("Zinc")?.querySelector("button")).not.toBeNull();
});

test("a strength typed in the table and not confirmed stops an Update of the medicine of the old strength", async () => {
  const ingredients = { lines: [{ name: "Acetaminophen", strength: "10 mg" }] };
  const label = { ...SCANNED, name: "Example Relief", ingredients };
  const has = { name: "Example Relief", ingredients };
  const { update } = await open([], undefined, undefined, undefined, label, has);
  await fold();
  const only = () => at("[data-scan-table] [data-ingredient]");
  await userEvent.click(await found(() => only()?.querySelector("button")));
  await userEvent.click(await found(() => only()?.querySelector("[data-scan-other]")));
  await userEvent.fill(await found(() => only()?.querySelector("input")), "20 mg");
  await press("[data-scan-save]");
  await expect.poll(() => only()?.textContent).toContain("20");
  expect(update).not.toHaveBeenCalled();
});

test("what was typed for a line of the table is there again when the label is opened again", async () => {
  const first = await openDaily();
  await fold();
  await tapLine("Zinc");
  await press(`${ask("Zinc")} [data-scan-other]`);
  await userEvent.fill(await found(() => line("Zinc")?.querySelector("input")), "8 m");
  await first.unmount();
  await openDaily(first.keep.mock.lastCall![0]);
  expect((await found(() => line("Zinc")?.querySelector("input"))).value).toBe("8 m");
});

test("an ingredient that isn't on the label goes with a tap, its question too, and Undo brings both back, the check opened again between", async () => {
  const first = await openDaily();
  await press(`${ask("Chromium")} [data-scan-leave-out]`);
  await found(() => at("[data-scan-taken-off]"));
  await first.unmount();
  const { add } = await openDaily(first.keep.mock.lastCall![0]);
  await found(() => at(ask("Manganese")));
  await fold();
  expect(line("Chromium")).toBeNull();
  await press("[data-scan-taken-off] button");
  await expect.poll(() => at("[data-scan-taken-off]")).toBeNull();
  await expect.poll(() => at("[data-scan-to-check]")?.dataset.scanToCheck).toBe("2");
  await tapLine("Chromium");
  await press(`${ask("Chromium")} [data-scan-leave-out]`);
  await expect.poll(() => line("Chromium")).toBeNull();
  await press("[data-scan-save]");
  await expect.poll(() => add.mock.calls.length).toBe(1);
  expect(Object.keys(strengths(add.mock.calls[0]?.[0]))).toEqual(NAMES.filter((name) => name !== "Chromium"));
});

/** A made-up panel as a photo, a row for each name, with where its words lie. */
const photographed = (): ScanPicture => {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [900, 700];
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#111";
  context.font = "28px sans-serif";
  const lines = NAMES.flatMap((name, i) =>
    [name, amountOf(name) ?? ""].filter(Boolean).map((text, at) => {
      const [x, y] = [at ? 700 : 60, 60 + i * 60];
      context.fillText(text, x, y + 26);
      return { text, box: { x, y, width: context.measureText(text).width, height: 30 } };
    }),
  );
  return { photo: encoded(canvas), lines };
};

test("of a photo, a question shows its row between its neighbors, and says which reading each answer is", async () => {
  const read = Object.fromEntries(
    NAMES.map((name) => [
      name,
      { ...DAILY.lineReads![name]!, row: `${name} ${amountOf(name) ?? ""}`.trim() },
    ]),
  );
  const amounts = [
    { amount: "2.3 mg", by: "photo" as const },
    { amount: "23 mg", by: "scan" as const },
  ];
  const label = { ...DAILY, lineReads: { ...read, Manganese: { ...read.Manganese!, amounts } } };
  await render(
    <LabelCheck
      scanned={label}
      pictures={[photographed()]}
      current={[]}
      providers={[]}
      writes={{ allergyTo: () => null, add: vi.fn(), update: vi.fn() }}
      onSaved={vi.fn()}
      onMore={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  // The row whose amount wasn't read is as wide as the others: the place where it stands shows.
  const image = await found(() => at(`${ask("Chromium")} [data-scan-strip="picture"] img`));
  await (image as HTMLImageElement).decode();
  const { naturalWidth: wide, naturalHeight: high } = image as HTMLImageElement;
  expect(wide / high).toBeGreaterThan(4);
  await press(`${ask("Chromium")} [data-scan-answer=""]`);
  const picks = await found(() => at(ask("Manganese")));
  await expect.poll(() => picks.querySelector('[data-scan-strip="picture"]')).not.toBeNull();
  const said = [...picks.querySelectorAll("[data-scan-answer]")].map((one) => one.textContent);
  expect(new Set(said.map((text) => text?.replace(/[\d.]+ mg/, ""))).size).toBe(2);

  // On the smallest phone the two stand side by side, so 2.3 is never seen without 23.
  const { innerWidth: width, innerHeight: height } = window;
  onTestFinished(() => page.viewport(width, height));
  await page.viewport(320, 640);
  const [first, second] = [...picks.querySelectorAll("[data-scan-answer]")].map((one) =>
    one.getBoundingClientRect(),
  );
  const room = picks.getBoundingClientRect();
  expect(second?.top).toBe(first?.top);
  expect(first?.left).toBeGreaterThanOrEqual(room.left);
  expect(second?.left).toBeGreaterThan(first?.right ?? Infinity);
  expect(second?.right).toBeLessThanOrEqual(room.right);
});

const NEW = '[data-scan-ask="newStrength"]';
const toCheck = () => at("[data-scan-to-check]")?.dataset.scanToCheck;

test("a new strength of the group's medicine is asked about before Add, and Change asks it again", async () => {
  const { add, update } = await open([], undefined, undefined, undefined, { ...SCANNED, strength: "20 mg" });
  await found(() => at(NEW));
  await press("[data-scan-save]");
  expect(add).not.toHaveBeenCalled();
  await press(`${NEW} [data-scan-answer=""]`);
  // Now a second one is what Add makes, and that is said.
  await found(() => at('[data-scan-here-line="other"]'));
  await press('[data-scan-answered="newStrength"] button');
  await press(`${NEW} [data-scan-answer="here"]`);
  await found(() => at('[data-scan-change="strength"]'));
  // Its other answer is behind Change, not a second button for the same thing.
  expect(at("[data-scan-add-new]")).toBeNull();
  await press("[data-scan-update]");
  await expect.poll(() => update.mock.calls[0]?.[0].patch.strength).toBe("20 mg");
  expect(add).not.toHaveBeenCalled();
});

test("a new strength is asked about only once the strength is settled, and again when it changes", async () => {
  const label = { ...SCANNED, strength: "50 mg", doubt: ["strength" as const], pharmacyName: null };
  const { add } = await open([], undefined, undefined, undefined, label);
  const strength = async (typed: string) => {
    await press('[data-scan-ask="strength"] [data-scan-other]');
    await userEvent.fill(await found(() => at('[data-scan-ask="strength"] input')), typed);
    await press('[data-scan-ask="strength"] [data-scan-use]');
  };
  await found(() => at('[data-scan-ask="strength"]'));
  expect(toCheck()).toBe("1");
  await strength("20 mg");
  await press(`${NEW} [data-scan-answer="here"]`);
  await found(() => at('[data-scan-change="strength"]'));
  await press('[data-scan-answered="strength"] button');
  await strength("40 mg");
  // Yes was said of 20 mg, not of this.
  expect((await found(() => at(NEW))).textContent).toMatch(/40\smg/);
  expect(at("[data-scan-update]")).toBeNull();
  await press(`[data-scan-answered="strength"] button`);
  await strength("10 mg");
  // The group's own strength: a refill, with nothing to ask.
  await found(() => at("[data-scan-update]"));
  expect(at(NEW)).toBeNull();
  expect(add).not.toHaveBeenCalled();
});

test("a supplement with no refills read is offered none, and a bottle's are still there to add", async () => {
  const refills = '[data-scan-row-field="refillsLeft"]';
  const { unmount } = await open([], undefined, undefined, undefined, {
    ...SCANNED,
    name: "Example Relief",
    type: "supplement",
    refillsLeft: null,
  });
  await found(() => at('[data-scan-row-field="name"]'));
  expect(at(refills)).toBeNull();
  await unmount();
  await open([], undefined, undefined, undefined, { ...SCANNED, name: "Example Relief", refillsLeft: null });
  await found(() => at(refills));
});

test("with two of the name in the group, a new strength asks which it is, each by its strength and directions", async () => {
  const update = vi.fn<Writes["update"]>().mockResolvedValue({ ok: true } satisfies ReviewSaved);
  const one = (id: string, strength: string, directions: string) => ({
    id,
    name: "Lisinopril",
    strength,
    directions,
    refillsLeft: null,
    lastFilledOn: null,
    rxNumber: null,
    quantity: null,
    pharmacyId: null,
  });
  await render(
    <LabelCheck
      scanned={{ ...SCANNED, strength: "20 mg", pharmacyName: null }}
      current={[one("morning", "10 mg", "One each morning"), one("night", "5 mg", "One at bedtime")]}
      providers={[]}
      writes={{ allergyTo: () => null, add: vi.fn(), update }}
      onSaved={vi.fn()}
      onMore={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  const night = await found(() => at(`${NEW} [data-scan-answer="night"]`));
  expect(night.textContent).toMatch(/5\smg.*One at bedtime/);
  await userEvent.click(night);
  await found(() => at("[data-scan-update-stays]"));
  await press("[data-scan-update]");
  await expect.poll(() => update.mock.calls[0]?.[0].id).toBe("night");
});

test("a yes said of a medicine that is gone when the check is opened again is asked anew of the one left", async () => {
  const label = { ...SCANNED, strength: "20 mg", pharmacyName: null };
  const first = await open([], undefined, undefined, undefined, label);
  await press(`${NEW} [data-scan-answer="here"]`);
  await found(() => at("[data-scan-update]"));
  await userEvent.keyboard("{Escape}");
  await expect.poll(() => first.keep.mock.lastCall).toBeDefined();
  await first.unmount();
  const { add } = await open([], undefined, undefined, first.keep.mock.lastCall![0], label, {
    id: "other",
    strength: "5 mg",
  });
  await found(() => at(`${NEW} [data-scan-answer="other"]`));
  await press("[data-scan-save]");
  expect(add).not.toHaveBeenCalled();
});
