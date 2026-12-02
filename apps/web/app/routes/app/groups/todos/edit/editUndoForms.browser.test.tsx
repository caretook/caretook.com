import type { Device } from "../../../../../../test/device";

import { common, frame } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, series, TEST_GROUP, todo } from "../../../../../../test/fixtures";
import { fixClock, found } from "../../../../../../test/found";
import { entryUrl, laTime, NOW, PLANNER_ROUTES, TODOS_URL } from "../../planner/plannerWorld";
import {
  directory,
  fill,
  PATEL,
  PROVIDER_ROUTES,
  PROVIDERS_URL,
  SHEET,
  submit,
} from "../../providers/providerWorld";

// The edit forms' Undo (`recordEdit` after each save): a todo's and a
// provider's edit sheet, and the entry page's field saves, which join one
// action while its toast is up. A series edit with This and later offers
// none. Every name is made up.

const UNDO = common.text.kit.undo;
const savedAs = (name: string) => frame.text.saved.replace("{{name}}", name);
const toast = (message: string) => page.getByRole("alertdialog", { name: message });
const undo = (message: string) => toast(message).getByRole("button", { name: UNDO, exact: true });
const labels = () => recentActions(TEST_GROUP.id).map((a) => a.label);
const closed = () => expect.poll(() => document.querySelector("[role=dialog]")).toBeNull();

afterEach(() => {
  clearRecentActions();
  vi.useRealTimers();
});

describe("a todo's edit", () => {
  const FERNS = todo({ title: "Water the ferns", dueOn: "2026-12-10" });
  const stored = async (device: Device) =>
    (
      await device.query<{ title: string; due_on: string | null }>(
        "SELECT title, due_on FROM todo WHERE id = ?",
        [FERNS.id],
      )
    )[0];

  test("its title and due day: Saved: <title>, whose Undo puts both back", async () => {
    const device = await renderWithDevice({
      route: PLANNER_ROUTES,
      url: `${TODOS_URL}/${FERNS.id}/edit`,
      role: "caretaker",
      fixtures: [FERNS],
    });
    const sheet = page.getByRole("dialog", { name: "Edit todo" });
    await userEvent.fill(sheet.getByRole("textbox", { name: "Todo" }), "Water the orchids");
    await userEvent.fill(
      await found(() => document.querySelector<HTMLInputElement>('[name="dueOn"]')),
      "2026-12-12",
    );
    await userEvent.click(sheet.getByRole("button", { name: "Save" }));
    await closed();
    await expect.element(undo(savedAs("Water the orchids"))).toBeVisible();
    expect(labels()).toEqual([savedAs("Water the orchids")]);
    expect(await stored(device)).toEqual({ title: "Water the orchids", due_on: "2026-12-12" });

    await userEvent.click(undo(savedAs("Water the orchids")));
    await expect.poll(() => stored(device)).toEqual({ title: "Water the ferns", due_on: "2026-12-10" });
    expect(labels()).toEqual([]);
  });

  test("a due day moved earlier clamps a later subtask; Undo puts back both days", async () => {
    const REPOT = todo({
      title: "Repot the fern",
      parentId: FERNS.id,
      dueOn: "2026-12-10",
      dueTime: "15:00",
    });
    const MIST = todo({ title: "Mist the fern", parentId: FERNS.id, dueOn: "2026-12-06" });
    const device = await renderWithDevice({
      route: PLANNER_ROUTES,
      url: `${TODOS_URL}/${FERNS.id}/edit`,
      role: "caretaker",
      fixtures: [FERNS, REPOT, MIST],
    });
    const dues = async () =>
      Object.fromEntries(
        (
          await device.query<{ id: string; due_on: string | null; due_time: string | null }>(
            "SELECT id, due_on, due_time FROM todo WHERE id IN (?, ?, ?)",
            [FERNS.id, REPOT.id, MIST.id],
          )
        ).map((r) => [r.id, [r.due_on, r.due_time]]),
      );
    await userEvent.fill(
      await found(() => document.querySelector<HTMLInputElement>('[name="dueOn"]')),
      "2026-12-08",
    );
    await userEvent.click(
      page.getByRole("dialog", { name: "Edit todo" }).getByRole("button", { name: "Save" }),
    );
    await closed();
    await expect.element(undo(savedAs("Water the ferns"))).toBeVisible();
    expect(await dues()).toEqual({
      [FERNS.id]: ["2026-12-08", null],
      [REPOT.id]: ["2026-12-08", null],
      [MIST.id]: ["2026-12-06", null],
    });

    await userEvent.click(undo(savedAs("Water the ferns")));
    await expect.poll(dues).toEqual({
      [FERNS.id]: ["2026-12-10", null],
      [REPOT.id]: ["2026-12-10", "15:00"],
      [MIST.id]: ["2026-12-06", null],
    });
    expect(labels()).toEqual([]);
  });

  test("a save that changes nothing records nothing", async () => {
    const device = await renderWithDevice({
      route: PLANNER_ROUTES,
      url: `${TODOS_URL}/${FERNS.id}/edit`,
      role: "caretaker",
      fixtures: [FERNS],
    });
    await userEvent.click(
      page.getByRole("dialog", { name: "Edit todo" }).getByRole("button", { name: "Save" }),
    );
    await closed();
    await device.settle();
    expect(labels()).toEqual([]);
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
  });
});

describe("a provider's edit", () => {
  const phones = async (device: Device) =>
    JSON.parse(
      (await device.query<{ phones: string }>("SELECT phones FROM provider WHERE id = ?", [PATEL.id]))[0]!
        .phones,
    ) as unknown;

  test("a phone number: Saved: <name>, whose Undo puts the number back", async () => {
    const device = await renderWithDevice({
      route: PROVIDER_ROUTES,
      url: `${PROVIDERS_URL}/${PATEL.id}/edit`,
      fixtures: directory(),
    });
    await fill("phoneNumber", "(555) 010-3399");
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    await expect.element(undo(savedAs("Dr. Samuel Patel"))).toBeVisible();
    expect(await phones(device)).toEqual([{ label: "Office", number: "(555) 010-3399" }]);

    await userEvent.click(undo(savedAs("Dr. Samuel Patel")));
    await expect.poll(() => phones(device)).toEqual([{ label: "Office", number: "(555) 010-3300" }]);
    expect(labels()).toEqual([]);
  });

  test("a save that changes nothing records nothing", async () => {
    const device = await renderWithDevice({
      route: PROVIDER_ROUTES,
      url: `${PROVIDERS_URL}/${PATEL.id}/edit`,
      fixtures: directory(),
    });
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    await device.settle();
    expect(labels()).toEqual([]);
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
  });
});

describe("the entry page's field saves", () => {
  const TITLE = () => document.querySelector<HTMLInputElement>('main [data-region="title"] input');
  const PLACE = () => document.querySelector<HTMLInputElement>('main [data-region="place"] input');
  const SCOPE = () => document.querySelector("dialog[open][data-series-scope]");
  const MRI = series({ title: "Knee MRI" });
  const event = (days: number, v: Parameters<typeof fx.event>[0] = {}) =>
    fx.event({
      title: "Knee MRI",
      occurredAt: laTime(days, 6),
      endsAt: laTime(days, 7),
      place: "Room 2",
      ...v,
    });
  const SINGLE = event(7);
  const VISIT = event(2, { seriesId: MRI.id, seriesDay: "2026-11-20" });
  const LATER = event(9, { seriesId: MRI.id, seriesDay: "2026-11-27" });

  const open = (id: string) => {
    fixClock(NOW);
    return renderWithDevice({
      route: PLANNER_ROUTES,
      url: entryUrl(id),
      role: "caretaker",
      fixtures: [MRI, SINGLE, VISIT, LATER],
    });
  };
  const stored = async (device: Device, id: string) =>
    (
      await device.query<{ title: string; place: string | null }>(
        "SELECT title, place FROM timeline_entry WHERE id = ?",
        [id],
      )
    )[0];
  const typeIn = async (field: () => HTMLInputElement | null, text: string) => {
    await userEvent.click(await found(field));
    await userEvent.keyboard(text);
  };

  test("a title and then a place are one action, whose Undo puts both back", async () => {
    const device = await open(SINGLE.id);
    await typeIn(TITLE, " again{Enter}");
    await expect.element(undo(savedAs("Knee MRI again"))).toBeVisible();
    await typeIn(PLACE, "0{Enter}");
    await expect.poll(() => stored(device, SINGLE.id)).toEqual({ title: "Knee MRI again", place: "Room 20" });
    await expect.element(undo(savedAs("Knee MRI again"))).toBeVisible();
    expect(labels()).toEqual([savedAs("Knee MRI again")]);
    expect(document.querySelectorAll("[role=alertdialog]")).toHaveLength(1);

    await userEvent.click(undo(savedAs("Knee MRI again")));
    await expect.poll(() => stored(device, SINGLE.id)).toEqual({ title: "Knee MRI", place: "Room 2" });
    expect(labels()).toEqual([]);
  });

  test("a series rename with This and later shows no Saved toast", async () => {
    const device = await open(VISIT.id);
    await typeIn(TITLE, " again{Enter}");
    await found(SCOPE);
    await userEvent.click(page.getByRole("button", { name: "This and later visits" }));
    await expect.poll(async () => (await stored(device, LATER.id))?.title).toBe("Knee MRI again");
    await device.settle();
    expect(labels()).toEqual([]);
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
  });
});
