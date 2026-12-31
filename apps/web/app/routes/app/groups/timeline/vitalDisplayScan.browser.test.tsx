import type { DisplayKind } from "@caretook/data/domain";
import type { DisplayRead, ReadOptions } from "~/lib/scan/displayRead";
import type { Fixture } from "../../../../../test/fixtures";

import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fx } from "../../../../../test/fixtures";
import { capture, onPhone } from "../../../../../test/standInCapture";
import { openTimeline, TIMELINE_URL as T } from "./timelineWorld";

// The vitals form's scan of devices' screens, with a stand-in camera (a drawn still) and a stand-in reader whose
// answers the test gives: photos are taken one after another, checked together beside their numbers, and each is
// saved as its own vital entry by the one Save. Every number is made up.

/** What stands in for the phone and its model: the kinds it reads, and each read as the test answers it. */
const phone = vi.hoisted(() => ({
  kinds: [] as readonly DisplayKind[],
  /** Why this phone can't, where it can't. */
  missing: null as "update" | null,
  reads: [] as { options: ReadOptions; answer: (said: DisplayRead) => void }[],
}));
vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../../../test/emptyKeychain"));
vi.mock("~/lib/scan/displayRead", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useDisplayReads: () => phone.kinds,
  useDisplayMissing: () => phone.missing,
  readDisplay: (_picture: Blob, options: ReadOptions = {}) =>
    new Promise<DisplayRead>((answer) => phone.reads.push({ options, answer })),
}));

const BOTH: readonly DisplayKind[] = ["cuff", "oximeter"];
const still = () => {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: 600, height: 800 });
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#654";
  context.fillRect(0, 0, 600, 800);
  return canvas.toDataURL("image/jpeg").replace(/^[^,]*,/, "");
};
const cuff = (values: Record<string, number>, look: string[] = []): DisplayRead =>
  ({ kind: "cuff", answers: ["a", "a"], named: { values, look } }) as DisplayRead;
const oximeter = (values: Record<string, number>, look: string[] = []): DisplayRead =>
  ({ kind: "oximeter", answers: ["a", "a"], named: { values, look } }) as DisplayRead;

const button = (name: string | RegExp) => page.getByRole("button", { name });
const done = () => page.getByRole("button", { name: "Done", exact: true });
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-scan-card]")];
const title = () => document.querySelector("[data-scan-review] h2")?.textContent ?? "";
/** The rows of what was taken, the oldest first. */
const strip = () => [...document.querySelectorAll<HTMLElement>("[data-display-taken] li")].reverse();
const open = async (kinds: readonly DisplayKind[], url = "new/vital", fixtures: Fixture[] = []) => {
  phone.kinds = kinds;
  onPhone();
  return openTimeline({ url: `${T}/${url}`, role: "caretaker", fixtures });
};
/** One photo taken: the camera says so and is free for the next at once. */
const snap = async () => {
  const before = strip().length;
  // The photo before it is kept: on to the next.
  const next = button("Done, scan another");
  if (next.query()) await next.click();
  await button("Take Photo").click();
  await expect.poll(() => strip().length).toBe(before + 1);
};
const entries = (device: Awaited<ReturnType<typeof open>>) =>
  device.query<{ readings: string; occurred_at: string }>(
    "SELECT json_extract(details, '$.readings') AS readings, occurred_at FROM timeline_entry WHERE deleted_at IS NULL ORDER BY occurred_at",
  );

beforeEach(() => {
  capture.reset();
  capture.photo = still();
  phone.reads = [];
  phone.missing = null;
});

const missingLine = () => document.querySelector("[data-not-on-phone]");

test("a phone that can't read a device's screen has the scan button on the vitals form all the same, beside why", async () => {
  phone.missing = "update";
  await open([]);
  await expect.element(button("Scan a reading")).toBeVisible();
  expect(missingLine()?.getAttribute("data-not-on-phone")).toBe("update");
});

test("on the website the vitals form has no scan button and no line about one: its numbers are typed", async () => {
  await openTimeline({ url: `${T}/new/vital?type=temperature`, role: "caretaker", fixtures: [] });
  await expect
    .poll(() => document.querySelector('[data-sheet=panel] input[name="kind"][value="vital"]'))
    .not.toBeNull();
  expect(button("Scan a reading").elements()).toHaveLength(0);
  expect(document.querySelector("[data-not-on-phone]")).toBeNull();
});

test("editing a saved reading has no scan button, and no line about the phone", async () => {
  const saved = fx.vital({ readings: [{ type: "heartRate", value: 64 }] });
  // Both at once can't happen on a phone; each is what a new reading's form would show.
  phone.missing = "update";
  await open(BOTH, `${saved.id}/edit`, [saved]);
  // The form stands filled from the entry.
  await expect
    .poll(() => document.querySelector<HTMLInputElement>('[data-sheet=panel] input[name="id"]')?.value)
    .toBe(saved.id);
  expect(button("Scan a reading").elements()).toHaveLength(0);
  expect(missingLine()).toBeNull();
});

test("three devices are three quick photos, checked together while one still reads, and saved as three readings at their own times", async () => {
  // Opened for one reading (a tile's form): the same camera, no device told, any device read.
  const device = await open(BOTH, "new/vital?type=temperature");
  await button("Scan a reading").click();
  await expect.element(button("Take Photo")).toBeEnabled();
  expect(document.querySelectorAll("[data-scan-screen] [aria-pressed]")).toHaveLength(0);
  // Nothing to check before a photo is taken.
  expect(button("Done").elements()).toHaveLength(0);
  await snap();
  await expect.element(page.getByText("Got it")).toBeVisible();
  expect(capture.buzzes).toBe(1);
  expect(strip()[0]?.querySelector("[data-display-photo=reading]")).not.toBeNull();
  await snap();
  await snap();
  expect(phone.reads[0]?.options.known).toBeUndefined();
  phone.reads[0]!.answer(cuff({ systolic: 121, diastolic: 79, heartRate: 66 }));
  await expect.poll(() => strip()[0]?.textContent).toContain("121/79");
  phone.reads[2]!.answer(cuff({ systolic: 118, diastolic: 77 }));

  await done().click();
  await expect.poll(title).toContain("3 readings");
  expect(cards().map((card) => card.dataset.scanCard)).toEqual(["read", "read", "reading"]);
  expect(cards()[0]?.textContent).toContain("Blood pressure");
  expect(cards()[0]?.querySelector("img")).not.toBeNull();
  await expect.element(button("Save")).toBeDisabled();

  // The second lands with its oxygen not read: it is asked, under the two read clearly: the third
  // showed no heart rate, and is asked nothing. The count beside Save goes to the card.
  phone.reads[1]!.answer(oximeter({ heartRate: 71 }, ["spo2"]));
  await button("1 to check").click();
  await expect.poll(() => cards()[2]?.contains(document.activeElement)).toBe(true);
  // The vitals form's own limits judge what is typed.
  await userEvent.fill(page.getByRole("textbox", { name: "Oxygen (SpO₂)" }), "140");
  await expect.poll(() => cards()[2]?.querySelector("[data-scan-ask]")?.textContent).toContain("100");
  await button("Save").click();
  await userEvent.fill(page.getByRole("textbox", { name: "Oxygen (SpO₂)" }), "97");
  await expect.element(button("Use this")).toBeEnabled();
  expect(await entries(device)).toEqual([]);

  await button("Save").click();
  await expect.poll(() => document.querySelector("[data-sheet=panel]")).toBeNull();
  const saved = await entries(device);
  expect(saved.map((one) => JSON.parse(one.readings) as unknown)).toEqual([
    [
      { type: "bloodPressure", systolic: 121, diastolic: 79 },
      { type: "heartRate", value: 66 },
    ],
    [
      { type: "spo2", value: 97 },
      { type: "heartRate", value: 71 },
    ],
    [{ type: "bloodPressure", systolic: 118, diastolic: 77 }],
  ]);
  // Each at the time its own photo was taken, not the time of the Save.
  const [first, second, third] = saved.map((one) => Date.parse(one.occurred_at));
  expect(second).toBeGreaterThan(first ?? Infinity);
  expect(third).toBeGreaterThan(second ?? Infinity);
  // One toast takes them all back.
  await expect.element(page.getByText("3 readings saved")).toBeVisible();
  await button("Undo").click();
  await expect.poll(() => entries(device)).toEqual([]);
});

test("Cancel saves nothing and leaves at once; its Undo brings the photo back to the check, whose Save saves its one reading", async () => {
  const device = await open(BOTH);
  await button("Scan a reading").click();
  await expect.element(button("Take Photo")).toBeEnabled();
  await snap();
  phone.reads[0]!.answer(oximeter({ spo2: 96, heartRate: 70 }));
  await done().click();
  await expect.poll(title).toContain("1 reading");
  await page
    .elementLocator(document.querySelector<HTMLElement>("[data-scan-review]")!)
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect.element(page.getByText("1 photo dropped")).toBeVisible();
  expect(cards()).toHaveLength(0);
  expect(await entries(device)).toEqual([]);
  await button("Undo").click();
  await expect.poll(() => cards().length).toBe(1);
  expect(cards()[0]?.textContent).toContain("96");
  await button("Save").click();
  await expect.poll(() => document.querySelector("[data-sheet=panel]")).toBeNull();
  expect((await entries(device)).map((one) => JSON.parse(one.readings) as unknown)).toEqual([
    [
      { type: "spo2", value: 96 },
      { type: "heartRate", value: 70 },
    ],
  ]);
});

test("a device nobody finished is left out on Save, and the toast says so", async () => {
  const device = await open(BOTH);
  await button("Scan a reading").click();
  await expect.element(button("Take Photo")).toBeEnabled();
  await snap();
  await snap();
  phone.reads[0]!.answer(oximeter({ spo2: 96, heartRate: 70 }));
  phone.reads[1]!.answer(cuff({ systolic: 121 }, ["diastolic"]));
  await done().click();
  await expect.element(button("1 to check")).toBeVisible();
  await button("Save").click();
  await expect.element(page.getByText("1 reading saved · 1 not added")).toBeVisible();
  expect(await entries(device)).toHaveLength(1);
});

test("a photo the phone can't name asks which reading on its card, and a bin takes a card out with an Undo", async () => {
  await open(BOTH);
  await button("Scan a reading").click();
  await expect.element(button("Take Photo")).toBeEnabled();
  await snap();
  await snap();
  phone.reads[0]!.answer({ kind: null, answers: [] });
  phone.reads[1]!.answer(oximeter({ spo2: 97, heartRate: 71 }));
  // A photo that needs a look says so in its row.
  await expect.poll(() => strip()[0]?.querySelector("[data-scan-item-doubt]")).not.toBeNull();
  // A row opens the check too.
  await page
    .elementLocator(document.querySelector<HTMLElement>("[data-display-taken] [data-scan-item-open]")!)
    .click();
  await expect.poll(() => cards().map((card) => card.dataset.scanCard)).toEqual(["read", "ask"]);
  await expect.element(button("1 to check")).toBeVisible();
  await button("Blood pressure").click();
  await expect.poll(() => phone.reads[2]?.options.known).toBe("cuff");
  // Read as a cuff and still no number: its boxes are typed beside the photo.
  phone.reads[2]!.answer({ failed: true });
  await expect.poll(() => cards()[1]?.querySelectorAll("[data-scan-other-box]").length).toBe(1);
  await button("Remove this photo").last().click();
  await expect.poll(() => cards().length).toBe(1);
  await expect.element(button("Save")).toBeEnabled();
  await button("Undo").click();
  await expect.poll(() => cards().length).toBe(2);
  // Back for one more photo, the check is as it was left.
  await button("Take another").click();
  await snap();
  await done().click();
  await expect.poll(() => cards().length).toBe(3);
});

test("today's add menu scans first: straight into the camera, no reading chosen, and back on the timeline after Save", async () => {
  const device = await open(BOTH, "");
  await button("Add to Today").click();
  const items = () =>
    [...document.querySelectorAll('[role="menuitem"]')].map((one) => one.textContent?.trim());
  await expect.poll(() => items()[0]).toBe("Scan a reading");
  await page.getByRole("menuitem", { name: "Scan a reading" }).click();
  // No sheet between: the camera, with nothing asked.
  await expect.element(button("Take Photo")).toBeEnabled();
  expect(document.querySelectorAll("[data-scan-screen] [aria-pressed]")).toHaveLength(0);
  await snap();
  phone.reads[0]!.answer(oximeter({ spo2: 98, heartRate: 72 }));
  await done().click();
  await button("Save").click();
  await expect.poll(async () => (await entries(device)).length).toBe(1);
  await expect.poll(() => document.querySelector("[data-scan-review], [data-scan-screen]")).toBeNull();
  // The timeline is there as it was, no sheet over it.
  await expect.element(button("Add to Today")).toBeVisible();
  expect(page.getByRole("dialog").elements()).toHaveLength(0);
});

test("a taken photo's x and Start over each leave its Undo in its row, and what is brought back is checked", async () => {
  await open([]);
  await button("Scan a reading").click();
  await expect.element(button("Take Photo")).toBeEnabled();
  await snap();
  await snap();
  // Nobody tried to read them: no mark of a fault.
  expect(document.querySelector("[data-scan-item-doubt]")).toBeNull();
  await button("Start over").click();
  // Nothing is in hand: the camera's own row is back, with no way to a check of nothing.
  await expect.element(button("Take Photo")).toBeEnabled();
  expect(done().query()).toBeNull();
  expect(button("Start over").query()).toBeNull();
  await button("Undo").first().click();
  await done().click();
  await expect.poll(() => cards().length).toBe(1);
});
