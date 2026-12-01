import type { GroupRole } from "../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { renderWithDevice } from "../../../test/device";
import { found, waitUntil } from "../../../test/found";
import { condition, fx, TEST_GROUP } from "../../../test/fixtures";
import { TRY_LINE_WITHOUT_RECORDS } from "./quickEntryCopy";
import { TryJot } from ".";

// Try Jot: lines from the group's own records, a tap that fills the box and
// saves nothing, and a Save that stays on the page.

const HERE = `/app/groups/${TEST_GROUP.id}/timeline`;
const LISINOPRIL = fx.medication({ name: "Lisinopril" });
const OKAFOR = fx.provider({ name: "Dr. Maya Okafor" });
const ASTHMA = condition({ name: "Asthma" });
const ALL = [LISINOPRIL, OKAFOR, ASTHMA];

const BOX = () => document.querySelector<HTMLTextAreaElement>("[data-try-jot] textarea");
const LINES = () => [...document.querySelectorAll<HTMLButtonElement>("[data-try-line]")];
const texts = () => LINES().map((line) => line.textContent);
const CARDS = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
const kinds = () => CARDS().map((card) => card.dataset.quickCard);
const ENTRIES =
  "SELECT id, kind FROM timeline_entry WHERE deleted_at IS NULL AND kind IN ('note', 'event', 'dose', 'vital') ORDER BY kind";

type Device = Awaited<ReturnType<typeof renderWithDevice>>;
const entries = (device: Device) => device.query<{ id: string; kind: string }>(ENTRIES);

const open = async (fixtures: typeof ALL, options: { role?: GroupRole; size?: "lg" } = {}) => {
  const device = await renderWithDevice({
    element: <TryJot size={options.size} />,
    url: HERE,
    role: options.role,
    fixtures,
  });
  await found(() => LINES()[0]);
  return device;
};

/** Tap a line, and wait for the cards it reads as. */
const tap = async (index: number, reads: string[]) => {
  const line = await found(() => LINES()[index]);
  await userEvent.click(line);
  await expect.poll(kinds).toEqual(reads);
  expect(BOX()?.value).toBe(line.textContent);
};

const save = () => userEvent.click(page.getByRole("button", { name: /^Save/ }));

afterEach(() => clearRecentActions());

describe("the lines", () => {
  test("one of each record: four lines, each reading as its kind; a tap saves nothing", async () => {
    const device = await open(ALL);
    expect(LINES()).toHaveLength(4);
    await tap(0, ["dose"]);
    await tap(1, ["event"]);
    await tap(2, ["note"]);
    await tap(3, ["dose", "vital", "note"]);
    await expect.poll(() => document.activeElement).toBe(BOX());
    expect(await device.queued()).toEqual([]);
    expect(device.location()).toBe(HERE);
  });

  test("a missing record drops its lines, live", async () => {
    const device = await open([OKAFOR, condition({ name: "Asthma", status: "resolved" })]);
    expect(texts()).toEqual([expect.stringContaining("Dr. Maya Okafor")]);
    await device.sync(ASTHMA);
    await expect.poll(texts).toHaveLength(2);
  });

  test("no records leave the one line that needs none", async () => {
    await open([]);
    expect(texts()).toEqual([TRY_LINE_WITHOUT_RECORDS]);
    await tap(0, ["vital"]);
  });

  test("a name with a comma is passed over for the next", async () => {
    await open([...ALL, fx.medication({ name: "Acetaminophen, extra" }), fx.provider({ name: "Abel, MD" })]);
    expect(LINES()).toHaveLength(4);
    expect(texts().join()).not.toMatch(/Acetaminophen|Abel/);
  });

  test("a long name wraps inside the page at phone width, in the large box too", async () => {
    await open([fx.medication({ name: `Longacting${"profen".repeat(8)}` })], {
      role: "easy_helper",
      size: "lg",
    });
    expect(LINES()).toHaveLength(2);
    for (const line of LINES()) {
      expect(line.scrollHeight).toBeLessThanOrEqual(line.clientHeight);
      expect(line.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }
    await tap(0, ["dose"]);
  });
});

describe("Save stays on the page", () => {
  test("a note is written and not opened", async () => {
    const device = await open(ALL);
    await tap(2, ["note"]);
    await save();
    await expect.poll(() => entries(device)).toMatchObject([{ kind: "note" }]);
    await waitUntil(() => document.querySelector("[data-pass-undo-label]"), "the box's Undo");
    await device.settle();
    expect(device.location()).toBe(HERE);
    expect(BOX()?.value).toBe("");
  });

  test("a provider event is written, linked to its provider, and its card opens nothing", async () => {
    const device = await open(ALL);
    await tap(1, ["event"]);
    expect(document.querySelector("[data-quick-opens-draft]")).toBeNull();
    await save();
    await expect.poll(() => entries(device)).toMatchObject([{ kind: "event" }]);
    await waitUntil(() => document.querySelector("[data-pass-undo-label]"), "the box's Undo");
    await device.settle();
    const [event] = await entries(device);
    expect(await device.query("SELECT entry_id, provider_id FROM timeline_entry_provider")).toMatchObject([
      { entry_id: event?.id, provider_id: OKAFOR.id },
    ]);
    expect(device.location()).toBe(HERE);
  });

  test("a new medication still opens its Add sheet", async () => {
    const device = await open(ALL);
    await userEvent.fill(await found(BOX), "new med Metoprolol 25 mg");
    await expect.poll(kinds).toEqual(["medication"]);
    expect(document.querySelector("[data-quick-opens-draft]")).not.toBeNull();
    await save();
    await expect.poll(() => device.location()).not.toBe(HERE);
    expect(await entries(device)).toEqual([]);
  });
});
