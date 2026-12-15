import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fixClock, found, TEST_NOW, waitUntil } from "../../../../../test/found";
import { fx, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { dayInZone, zonedInstant } from "@caretook/data/domain";
import { jot } from "@caretook/data/i18n";
import { clearUndo } from "~/lib/medications/passUndo";
import * as newDose from "./new-dose/route";
import * as timeline from "./timelineWithBox";
import { TIMELINE_URL } from "./timelineWorld";

// A Jot line whose dose is already on its slot writes nothing for it: the box
// says it was already logged, with no Undo, and a line that also writes
// something new offers Undo for the new entry only. Offline; all data is fictional.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [{ path: "/app/groups/:groupId/timeline/new/dose", module: newDose }],
  },
];

const DAY = dayInZone(new Date(TEST_NOW), TEST_TIME_ZONE);
const ALREADY = jot.text.alreadyLogged;

const open = async () => {
  fixClock(zonedInstant(DAY, "11:00", TEST_TIME_ZONE));
  const metformin = fx.medication({
    name: "Metformin",
    schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "10:00" }] },
  });
  const device = await renderWithDevice({ route: ROUTES, url: TIMELINE_URL, fixtures: [metformin] });
  return { device };
};

const box = () => page.getByRole("textbox", { name: "What happened?" });
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
const saveButton = () => document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]")!;
const undoLabel = () =>
  document.querySelector("[data-quick-entry] [data-pass-undo-label]")?.textContent ?? "";
const undoButton = () =>
  document.querySelector<HTMLButtonElement>("[data-quick-entry] [data-pass-undo-button]");
const status = () => document.querySelector("[data-quick-entry] [data-quick-status]")?.textContent ?? "";

type Row = { kind: string; deleted_at: string | null };
const live = async (device: Awaited<ReturnType<typeof open>>["device"]) =>
  (await device.query<Row>("SELECT kind, deleted_at FROM timeline_entry ORDER BY kind"))
    .filter((r) => !r.deleted_at)
    .map((r) => r.kind);

/** Type a line, wait for `count` cards and an enabled Save, and save it. */
const saveLine = async (line: string, count: number) => {
  await userEvent.fill(box(), line);
  await waitUntil(
    () => cards().length === count && cards().some((c) => c.textContent?.includes("Metformin")),
    `${count} cards, one for Metformin`,
  );
  await waitUntil(() => !saveButton().disabled, "Save");
  await userEvent.click(saveButton());
};

afterEach(() => clearUndo());

describe("a Jot line repeating a dose already logged", () => {
  test("resets the box and says it was already logged, with no Undo", async () => {
    const { device } = await open();
    await saveLine("gave metformin at 9:50am", 1);
    await expect.poll(undoLabel).toBe("Saved 1 entry");
    expect(await live(device)).toEqual(["dose"]);
    // That line's Undo has run out.
    clearUndo();
    await expect.poll(undoLabel).toBe("");
    // The first save's live queries rerun before the next line: under load its save waits behind them.
    await device.settle();

    await saveLine("gave metformin at 9:50am", 1);
    await expect.poll(status).toBe(ALREADY);
    await expect.element(box()).toHaveValue("");
    expect(undoLabel()).toBe("");
    expect(undoButton()).toBeNull();
    expect(await live(device)).toEqual(["dose"]);
  });

  test("with something new beside it, offers Undo for the new entry only", async () => {
    const { device } = await open();
    await saveLine("gave metformin at 9:50am", 1);
    await expect.poll(undoLabel).toBe("Saved 1 entry");
    clearUndo();
    await expect.poll(undoLabel).toBe("");
    await device.settle();

    await saveLine("gave metformin at 9:50am, bp 120/80", 2);
    await expect.poll(undoLabel).toBe("Saved 1 entry");
    expect(status()).toBe("");
    expect(await live(device)).toEqual(["dose", "vital"]);

    await userEvent.click(await found(undoButton));
    await expect.poll(() => live(device)).toEqual(["dose"]);
  });
});
