import type { Locator } from "vitest/browser";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { fixClock, found } from "../../../test/found";
import { fromLocalTimestamp } from "../../lib/timeline/timestamps.sync";
import { entryNeed, fx, recordTag, series, tag } from "../../../test/fixtures";
import {
  CARDIOLOGY,
  entryUrl,
  EYES_NEW,
  EYES_OLD,
  itemEl,
  laTime,
  menuItems,
  NOW,
  NURSE,
  openPlanner,
  rowActions,
  TRAN,
} from "../../routes/app/groups/planner/plannerWorld";
import { deviceTime } from "../../../test/zone";

// The entry display's Planner look (`UpcomingEntryCard`),
// on the Planner's own world: a card's time range, place, Call and
// Directions, tags, and no author avatar; its end (`RowEnd`: its people and
// an open role's claim at the footer line's right); its ⋯ (`EntryMenu`,
// with Copy link); the easy roles' card (no menu, chips only); and a
// cancelled, rescheduled one's link to its new event. The menus' other items and
// their actions are the planner tests'.

const MOVE = tag("Care home move");
const DIALYSIS = series({ startsOn: "2026-11-16", title: "Dialysis" });
const VISIT = fx.event({
  title: "Dialysis",
  occurredAt: laTime(2, 6),
  endsAt: laTime(2, 10),
  seriesId: DIALYSIS.id,
  seriesDay: "2026-11-20",
  text: "",
});
const extra = [MOVE, recordTag(MOVE.id, CARDIOLOGY.id), DIALYSIS, VISIT];

const openMenu = async (button: Locator) => {
  await userEvent.click(button);
  await expect.poll(() => menuItems().length).toBeGreaterThan(0);
  return menuItems();
};
/** A fixture's timestamp as the card shows it, in the device's zone. */
const shown = (timestamp: unknown) => deviceTime(fromLocalTimestamp(timestamp as string));
const chips = (root: Element | null | undefined) =>
  [...(root?.querySelectorAll("[data-tag-chip]") ?? [])].map((c) => c.textContent?.trim());

beforeEach(() => fixClock(NOW));
afterEach(() => {
  vi.useRealTimers();
});

describe("a writer's card", () => {
  test("shows its time range, place, Call and Directions and tags, and no author avatar", async () => {
    await openPlanner({ extra });
    const card = itemEl(CARDIOLOGY.id);
    // 10:30–11:15 AM in Los Angeles, shown in the viewer's zone (1:30–2:15 PM in New York).
    expect(card?.querySelector("[data-when]")?.textContent).toBe(
      `${shown(CARDIOLOGY.row.occurred_at)}–${shown(CARDIOLOGY.row.ends_at)}`,
    );
    const place = card?.querySelector("[data-place]")?.textContent;
    expect(place).toContain("48 Harbor Way, Suite 2, Port Alder");
    expect(place).toContain("from Dr. Ana Tran");
    const footer = card?.querySelector("[data-row-footer]");
    expect(
      [...(footer?.querySelectorAll<HTMLElement>("[data-action]") ?? [])].map((a) => a.dataset.action),
    ).toEqual(["call", "map"]);
    expect(chips(card)).toEqual(["Care home move"]);
    // Plain pills: tagging is the ⋯'s Manage tags (the planner tags test).
    expect(card?.querySelector("[data-quick-tag-add], [data-tag-remove]")).toBeNull();
    // Its corner is its people, as a todo row's is its assignee: no author.
    expect(card?.querySelector("[data-author]")).toBeNull();
  });

  test("an open role's claim ends the footer line at the card's bottom right, with or without Call and Directions", async () => {
    // Cardiology has Call and Directions; the nurse's visit has no contact.
    await openPlanner({ extra: [entryNeed(CARDIOLOGY.id, "driver"), entryNeed(NURSE.id, "driver")] });
    for (const [id, actions] of [
      [CARDIOLOGY.id, 2],
      [NURSE.id, 0],
    ] as const) {
      await expect
        .poll(() => itemEl(id)?.querySelector('[data-open-need="driver"] [data-claim]'))
        .toBeTruthy();
      const card = itemEl(id);
      const footer = card?.querySelector<HTMLElement>("[data-row-footer]");
      const claim = footer?.querySelector<HTMLElement>('[data-open-need="driver"] [data-claim]');
      const menu = card?.querySelector<HTMLElement>('button[aria-label^="Actions for"]');
      expect(footer?.querySelectorAll("[data-action]").length).toBe(actions);
      if (!footer || !claim || !menu) throw new Error(`card ${id} lacks its footer's claim or ⋯`);
      const c = claim.getBoundingClientRect();
      // The ⋯ stays at the top right, above it.
      expect(menu.getBoundingClientRect().bottom).toBeLessThanOrEqual(c.top);
      // Call and Directions sit to its left (or above, wrapped on a narrow card).
      for (const action of footer.querySelectorAll<HTMLElement>("[data-action]")) {
        const r = action.getBoundingClientRect();
        expect(r.right <= c.left || r.bottom <= c.top, action.outerHTML.slice(0, 80)).toBe(true);
      }
      // A tap on the claim reaches it, not the card's open link.
      expect(claim.contains(document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2))).toBe(true);
    }
  });

  test("its ⋯ has Prepare, Cancel, Copy link and Delete, and Edit only on a series visit", async () => {
    await openPlanner({ extra, role: "caretaker" });
    const plain = await openMenu(rowActions(CARDIOLOGY.id));
    expect(plain).toEqual(
      expect.arrayContaining(["Prepare for this visit", "Cancel event", "Copy link", "Delete"]),
    );
    expect(plain).not.toContain("Edit");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => menuItems().length).toBe(0);
    const visit = await openMenu(rowActions(VISIT.id));
    expect(visit[0]).toBe("Edit");
    expect(visit).toEqual(
      expect.arrayContaining(["Prepare for this visit", "Cancel event", "Copy link", "Delete"]),
    );
  });

  test("a viewer's ⋯ has Copy link, but no writer's items", async () => {
    await openPlanner({ extra, role: "viewer" });
    const items = await openMenu(rowActions(CARDIOLOGY.id));
    expect(items).toContain("Copy link");
    for (const writer of ["Prepare for this visit", "Cancel event", "Delete", "Edit"]) {
      expect(items).not.toContain(writer);
    }
  });

  test.each([
    ["shows its icon chip and opens the new event", EYES_NEW.id, "[data-rescheduled-to]"],
    ["leaves the rest of the card opening the cancelled one", EYES_OLD.id, "[data-cancelled-label]"],
  ])("a cancelled one's new date %s, with no overflow at 320px", async (_, opens, target) => {
    // With Call and Directions under it, whose taps its own must not take.
    const device = await openPlanner({ extra: [...extra, fx.link(EYES_OLD.id, TRAN.id)], width: 320 });
    await found(() => itemEl(EYES_OLD.id)?.querySelector("[data-action]"));
    const card = await found(() => itemEl(EYES_OLD.id));
    const link = await found(() => card.querySelector<HTMLElement>("[data-rescheduled-to]"));
    expect(link.querySelector("[data-icon-chip]")).not.toBeNull();
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    expect(link.getBoundingClientRect().right).toBeLessThanOrEqual(card.getBoundingClientRect().right);

    card.scrollIntoView({ block: "center" });
    const box = link.getBoundingClientRect();
    const x = box.left + box.width / 2;
    // Its tap room reaches past the chip, and ends before the actions.
    for (const y of [box.top - 8, box.bottom + 8]) {
      expect(link.contains(document.elementFromPoint(x, y))).toBe(true);
    }
    for (const action of card.querySelectorAll<HTMLElement>("[data-action]")) {
      const r = action.getBoundingClientRect();
      expect(action.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 1))).toBe(true);
    }

    // What a tap at the target's left edge reaches: the link, or the card's own under the label.
    const t = (await found(() => card.querySelector(target))).getBoundingClientRect();
    const hit = document.elementFromPoint(t.left + 4, t.top + 4)?.closest("a");
    expect(hit?.getAttribute("href")).toBe(entryUrl(opens));
    hit?.click();
    await expect.poll(() => device.location()).toBe(entryUrl(opens));
  });
});

describe("an easy role's card", () => {
  test("has no menu, no author, and chips with no Add tag", async () => {
    await openPlanner({ extra, role: "easy_viewer" });
    const card = itemEl(CARDIOLOGY.id);
    expect(card?.querySelector('button[aria-label^="Actions for"]')).toBeNull();
    expect(card?.querySelector("[data-author]")).toBeNull();
    expect(card?.querySelector('a[aria-label^="Show only"]')).toBeNull();
    expect(chips(card)).toEqual(["Care home move"]);
    expect(card?.querySelector("[data-quick-tag-add], [data-tag-remove]")).toBeNull();
  });
});
