import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { commands } from "vitest/browser";
import * as booklet from "./route";
import { NOTHING_RECORDED, page as routinePage } from "./pages/routine";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// The booklet's daily routine page: each filled routine field under its
// label, in the profile's order, line breaks kept; with none filled, one
// line saying nothing is recorded yet. Every role gets it, and ticked alone
// it prints alone.

const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };
// Every role that opens the booklet (the easy roles never reach it).
const ROLES: GroupRole[] = ["owner", "admin", "caretaker", "viewer"];

const ROUTINE = {
  routineMeals: "Porridge at 8\nSoup at noon",
  routineSleep: "Naps after lunch, bed by 9.",
  dislikes: "Loud radios.",
};

const open = ({
  role = "owner",
  url = `${BASE}?pages=${routinePage.id}`,
  routine = ROUTINE,
}: { role?: GroupRole; url?: string; routine?: Partial<typeof ROUTINE> } = {}) =>
  renderWithDevice({
    route: ROUTE,
    url,
    role,
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(routine), fx.member({ userId: TEST_USER.id, role })],
  });

const sheet = () => document.querySelector(`main [data-booklet-page="${routinePage.id}"]`);
const blocks = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-routine]") ?? [])];
const pick = () => document.querySelector<HTMLInputElement>(`main [data-booklet-pick="${routinePage.id}"]`);

afterEach(async () => {
  await commands.media(null);
});

describe("the booklet's daily routine page", () => {
  test("shows the filled fields under their labels, in order, and leaves out the empty ones", async () => {
    await open();
    await expect
      .poll(() => blocks().map((b) => b.dataset.routine))
      .toEqual(["routineMeals", "routineSleep", "dislikes"]);
    const read = (b: HTMLElement) => [
      b.querySelector("[data-routine-label]")?.textContent,
      b.querySelector("[data-routine-value]")?.textContent,
    ];
    expect(blocks().map(read)).toEqual([
      ["Meals", "Porridge at 8\nSoup at noon"],
      ["Sleep", "Naps after lunch, bed by 9."],
      ["Dislikes", "Loud radios."],
    ]);
    expect(sheet()?.querySelector("[data-booklet-field='title']")?.textContent).toBe("Daily routine");
    expect(sheet()?.querySelector("[data-routine-empty]")).toBeNull();
  });

  test("with nothing filled, says nothing is recorded yet", async () => {
    await open({ routine: {} });
    await expect
      .poll(() => sheet()?.querySelector("[data-routine-empty]")?.textContent)
      .toBe(NOTHING_RECORDED);
    expect(NOTHING_RECORDED).toBe("Nothing recorded yet.");
    expect(blocks()).toHaveLength(0);
  });

  test("ticked alone, it is the only page that prints", async () => {
    await open();
    await expect.poll(() => blocks().length).toBe(3);
    expect(
      [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].map(
        (p) => p.dataset.bookletPage,
      ),
    ).toEqual([routinePage.id]);
    expect(
      [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")]
        .filter((box) => box.checked)
        .map((box) => box.dataset.bookletPick),
    ).toEqual([routinePage.id]);
    expect(routinePage.orientation).toBe("portrait");
    expect(routinePage.marks).toBeNull();
  });

  test.each(ROLES)("a %s gets it in the checklist", async (role) => {
    await open({ role, url: BASE });
    await expect.poll(() => pick()?.checked).toBe(true);
  });
});
