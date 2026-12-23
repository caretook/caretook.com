import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { entryMember, entryNeed, fx, groupRole, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { recordReads } from "../../../../../test/reads";
import {
  BLOOD_DRAW,
  CARDIOLOGY,
  DENTIST,
  entryUrl,
  itemEl,
  laTime,
  NOW,
  openPlanner,
  PAST_URL,
  PLANNER_URL,
  RIDE,
  SAM,
  THERAPY,
} from "./plannerWorld";
import { applyLanguage } from "~/lib/i18n/language";
import { UPCOMING_TICK_MS } from "./useUpcomingData";

// The people on the Planner's event cards, and the roles they need, on one
// line: the summaries, the one control for the open roles (a button for one,
// a menu for more) and its Undo, what a card never shows (chips, ×), a
// cancelled event's, taps beside them, rows still arriving, the queries run,
// and the "with …" line's type icons. The device is offline throughout.
// Every name is made up.

const { roles, claim, stack } = words.text;
const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(values[key] ?? ""));

const NEEDS_DRIVER = entryNeed(CARDIOLOGY.id, "driver");
const mine = (entryId: string, role: EntryMemberRole = "driver") =>
  entryMember(entryId, role, { userId: TEST_USER.id }, { claimed: 1 });
const sams = (entryId: string, role: EntryMemberRole, claimed: 0 | 1 = 1) =>
  entryMember(entryId, role, { userId: SAM.id }, { claimed });

const REGION = (id: string = CARDIOLOGY.id) => itemEl(id)?.querySelector("[data-entry-people]") ?? null;
const OPEN = (id?: string) => REGION(id)?.querySelector<HTMLElement>("[data-open-need=driver]") ?? null;
const CLAIM = (id?: string) => OPEN(id)?.querySelector<HTMLElement>("[data-claim]") ?? null;
/** How many the card shows on it (their avatars: an event shows no count). */
const HELD = (id?: string) =>
  REGION(id)?.querySelectorAll("[data-people-stack=roles] [data-person]").length ?? 0;
const COUNT = (id?: string) => REGION(id)?.querySelector("[data-people-count]")?.textContent ?? null;
/** Whom the card's avatars name. */
const NAMES = (id?: string) =>
  [...(REGION(id)?.querySelectorAll("[role=group]") ?? [])].map((el) => el.getAttribute("aria-label"));
const MENU = (id?: string) => REGION(id)?.querySelector<HTMLElement>("[data-claim-menu]") ?? null;
const toastOf = (text: string) => page.getByRole("alertdialog", { name: fill(text, { role: roles.driver }) });
const undo = (text: string) => userEvent.click(toastOf(text).getByRole("button", { name: "Undo" }));
const rowsOn = (device: Device, id: string = CARDIOLOGY.id) =>
  device.query<{ id: string; claimed: number }>(
    "SELECT id, claimed FROM timeline_entry_member WHERE entry_id = ? ORDER BY id",
    [id],
  );

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

const ROLES: GroupRole[] = ["viewer", "easy_helper", "caretaker"];

describe("taking a role on a card", () => {
  test.each(ROLES)(
    "%s: one line of everyone on it, one tap takes the open role, with Undo; no chips or ×",
    async (role) => {
      const device = await openPlanner({
        role,
        extra: [NEEDS_DRIVER, sams(CARDIOLOGY.id, "going"), sams(CARDIOLOGY.id, "phoneSupport")],
      });
      const button = await found(CLAIM);
      expect(button.textContent).toBe(fill(claim.one, { role: roles.driver }));
      expect(COUNT()).toBeNull();
      // Sam once, in a role and with none.
      expect(HELD()).toBe(1);
      expect(REGION()?.querySelector("[data-chip]")).toBeNull();
      expect(REGION()?.querySelectorAll("button")).toHaveLength(1);

      await userEvent.click(button);
      await waitUntil(() => !OPEN(), "the open role taken");
      expect(HELD()).toBe(2);
      // Taken: no chip and no × on the card, and nothing else to press.
      expect(REGION()?.querySelector("[data-chip]")).toBeNull();
      expect(REGION()?.querySelectorAll("button")).toHaveLength(0);
      expect(await rowsOn(device)).toContainEqual({ id: mine(CARDIOLOGY.id).id, claimed: 1 });
      await undo(claim.claimed);
      await found(CLAIM);
      expect(await rowsOn(device)).toHaveLength(2);
      expect(device.location()).toBe(PLANNER_URL);
    },
  );

  test("a saved person fills the role, by their first name beside their kind", async () => {
    const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
    await openPlanner({
      role: "viewer",
      extra: [NEEDS_DRIVER, DEE, entryMember(CARDIOLOGY.id, "driver", { contactId: DEE.id })],
    });
    await expect.poll(() => REGION()?.querySelector("[data-person-saved]")?.textContent).toBe("Dee");
    expect(OPEN()).toBeNull();
  });

  test("two open roles: 'N needed' is a menu of both, each taken from it", async () => {
    const device = await openPlanner({
      role: "viewer",
      extra: [NEEDS_DRIVER, entryNeed(CARDIOLOGY.id, "phoneSupport")],
    });
    const menu = await found(MENU);
    expect(menu.textContent).toBe(fill(stack.needed_other, { count: 2 }));
    expect(CLAIM()).toBeNull();
    await userEvent.click(menu);
    const item = (role: string) =>
      page.getByRole("menuitem", { name: fill(claim.label, { role }), exact: true });
    await expect.element(item(roles.driver)).toBeVisible();
    await expect.element(item(roles.phoneSupport)).toBeVisible();
    await userEvent.click(item(roles.driver));
    // One left: its own button, which takes it in one tap.
    const one = await found(
      () => REGION()?.querySelector<HTMLElement>("[data-open-need=phoneSupport] [data-claim]") ?? null,
    );
    expect(MENU()).toBeNull();
    expect(await rowsOn(device)).toEqual([{ id: mine(CARDIOLOGY.id).id, claimed: 1 }]);
    await userEvent.click(one);
    await waitUntil(() => !REGION()?.querySelector("button"), "nothing left to take");
    expect(await rowsOn(device)).toContainEqual({ id: mine(CARDIOLOGY.id, "phoneSupport").id, claimed: 1 });
  });

  test("an easy role's claim button and 'N needed' are 44px tall at normal size; a caretaker's keep the row's small size", async () => {
    const needs = [NEEDS_DRIVER, entryNeed(THERAPY.id, "driver"), entryNeed(THERAPY.id, "phoneSupport")];
    const size = async (get: () => HTMLElement | null) => {
      const button = await found(get);
      return {
        height: button.getBoundingClientRect().height,
        text: parseFloat(getComputedStyle(button).fontSize),
      };
    };
    const easy = await openPlanner({ role: "easy_viewer", extra: needs });
    for (const get of [() => CLAIM(), () => MENU(THERAPY.id)]) {
      const { height, text } = await size(get);
      expect(height).toBeGreaterThanOrEqual(44);
      expect(text).toBeGreaterThanOrEqual(14);
    }
    await easy.screen.unmount();

    await openPlanner({ role: "caretaker", extra: needs });
    for (const get of [() => CLAIM(), () => MENU(THERAPY.id)])
      expect((await size(get)).height).toBeLessThan(32);
  });

  test.each(["en", "es"] as const)(
    "on a 320px phone (%s) an easy role's button stays inside its card, however long the role's name",
    async (language) => {
      const LONG = groupRole("Overnight companion and breakfast helper");
      const asRow = customRole(LONG.row.id) as string as EntryMemberRole;
      onTestFinished(async () => void (await applyLanguage("en")));
      await applyLanguage(language);
      await openPlanner({
        role: "easy_helper",
        width: 320,
        extra: [NEEDS_DRIVER, LONG, entryNeed(THERAPY.id, asRow), sams(THERAPY.id, "going")],
      });
      for (const id of [CARDIOLOGY.id, THERAPY.id]) {
        const button = await found(() => itemEl(id)?.querySelector<HTMLElement>("[data-claim]"));
        const card = await found(() => itemEl(id));
        expect(button.getBoundingClientRect().left).toBeGreaterThanOrEqual(card.getBoundingClientRect().left);
        expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(card.getBoundingClientRect().right);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
        expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
      }
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    },
  );

  test("an event with no one on it and nothing needed has nothing; a tap on the avatars beside the button opens the event", async () => {
    const device = await openPlanner({ role: "viewer", extra: [NEEDS_DRIVER, sams(CARDIOLOGY.id, "going")] });
    await found(CLAIM);
    expect(REGION(RIDE.id)).toBeNull();
    const avatars = getByCss(`[data-upcoming-item="${CARDIOLOGY.id}"] [data-people-stack=roles]`);
    await userEvent.click(avatars, { force: true });
    await expect.poll(() => device.location()).toBe(entryUrl(CARDIOLOGY.id));
    expect(await rowsOn(device)).toHaveLength(1);
  });
});

test("a cancelled event: its people, and nothing to press; everyone is in one group of avatars with no count, the line ending on them; the 'with …' line shows each provider's type icon; a wrapped name in it keeps its comma on its last word's line (B-2879)", async () => {
  const visit = fx.event({ title: "Discharge planning", occurredAt: laTime(1, 13) });
  // Both long enough to wrap, so whichever comes first has the comma.
  const north = fx.provider({ name: "Northern Valley Regional Rehabilitation and Home Nursing Center" });
  const south = fx.provider({ name: "Southern Valley Regional Rehabilitation and Home Nursing Center" });
  await openPlanner({
    role: "viewer",
    extra: [
      entryNeed(DENTIST.id, "driver"),
      mine(DENTIST.id),
      sams(DENTIST.id, "going"),
      mine(CARDIOLOGY.id),
      sams(CARDIOLOGY.id, "going"),
      visit,
      north,
      south,
      fx.link(visit.id, north.id),
      fx.link(visit.id, south.id),
    ],
  });
  await found(() => REGION(DENTIST.id));
  expect(HELD(DENTIST.id)).toBe(2);
  expect(REGION(DENTIST.id)?.querySelector("[data-chip]")).toBeNull();
  expect(REGION(DENTIST.id)?.querySelectorAll("button")).toHaveLength(0);

  await found(() => REGION()?.querySelector("[data-people-stack=roles] [role=group]"));
  expect(HELD()).toBe(2);
  const held = REGION()?.querySelector("[data-people-stack=roles]");
  expect([...(held?.children ?? [])].map((el) => el.getAttribute("role"))).toEqual(["group"]);

  const icon = (id: string) => itemEl(id)?.querySelector("[data-with] [data-provider-type]") ?? null;
  await found(() => icon(CARDIOLOGY.id));
  expect(icon(CARDIOLOGY.id)?.getAttribute("data-provider-type")).toBe("clinician");
  expect(icon(THERAPY.id)?.getAttribute("data-provider-type")).toBe("other");

  const names = () => [...(itemEl(visit.id)?.querySelectorAll<HTMLElement>("[data-with-name]") ?? [])];
  await waitUntil(() => names().length === 2, "both names");
  const first = names()[0]!;
  // The last line of the name's text, and the comma: the first text after it.
  const name = document.createRange();
  name.selectNodeContents(first);
  const lines = [...name.getClientRects()];
  expect(lines.length).toBeGreaterThan(1);
  const walker = document.createTreeWalker(first.closest("[data-with]")!, NodeFilter.SHOW_TEXT);
  walker.currentNode = first.lastChild!;
  const comma = document.createRange();
  const text = walker.nextNode()!;
  comma.setStart(text, 0);
  comma.setEnd(text, 1);
  expect(comma.toString()).toBe(",");
  const mark = comma.getBoundingClientRect();
  expect(mark.top).toBeCloseTo(lines.at(-1)!.top, 0);
  expect(mark.left).toBeCloseTo(lines.at(-1)!.right, 0);
});

test("the Past tab shows no one", async () => {
  await openPlanner({
    url: PAST_URL,
    extra: [sams(BLOOD_DRAW.id, "going"), entryNeed(BLOOD_DRAW.id, "driver")],
  });
  await found(() => itemEl(BLOOD_DRAW.id));
  expect(document.querySelector("[data-entry-people]")).toBeNull();
});

type Handler = { onResult: (answer: unknown) => void };
type Watch = (sql: string, params: unknown[], handler: Handler, options: unknown) => unknown;
const proto = PowerSyncDatabase.prototype as unknown as { watch: Watch };
const PEOPLE = "FROM timeline_entry_member ";
const NEEDS = "FROM timeline_entry_need ";
const MEMBERS = "FROM care_group_member ";

/** The answers of the watches on `tables` opened from `hold()` on, kept from the screen until `pass()`. */
const holdWatches = (...tables: string[]) => {
  const real = proto.watch;
  let holding = false;
  const held: (() => void)[] = [];
  const spy = vi.spyOn(proto, "watch").mockImplementation(function (this: unknown, sql, params, handler, o) {
    if (!holding || !tables.some((table) => sql.includes(table)))
      return real.call(this, sql, params, handler, o);
    const onResult = (answer: unknown) => {
      if (holding) held.push(() => handler.onResult(answer));
      else handler.onResult(answer);
    };
    return real.call(this, sql, params, { ...handler, onResult }, o);
  });
  onTestFinished(() => spy.mockRestore());
  return {
    hold: () => void (holding = true),
    held: () => held.length,
    pass: () => {
      holding = false;
      for (const give of held.splice(0)) give();
    },
  };
};

/** Whether the row ever showed an open role, from now on. */
const everOpen = (id: string) => {
  let seen = !!OPEN(id);
  const observer = new MutationObserver(() => void (seen ||= !!OPEN(id)));
  observer.observe(document.body, { childList: true, subtree: true });
  onTestFinished(() => observer.disconnect());
  return () => seen;
};

describe("while rows arrive", () => {
  test("the loader's rows count from the first render: names and open roles, before any live answer", async () => {
    const live = holdWatches(PEOPLE, NEEDS, MEMBERS);
    live.hold();
    const opened = everOpen(CARDIOLOGY.id);
    await openPlanner({
      role: "viewer",
      settle: false,
      extra: [NEEDS_DRIVER, sams(CARDIOLOGY.id, "driver"), entryNeed(RIDE.id, "driver")],
    });
    await found(() => CLAIM(RIDE.id));
    expect(NAMES()).toContain("Sam Okafor");
    live.pass();
    await waitUntil(() => live.held() === 0);
    expect(opened()).toBe(false);
  });

  // The window's UTC day turns: the queries change, and no loader runs. The horizon's far end moves with
  // it, so two events come into the list whose people and needs no earlier query read.
  test.each([
    ["people", PEOPLE],
    ["needs", NEEDS],
  ])("a new query's %s not in yet: nothing needed, then only what nobody fills", async (_, table) => {
    // 90 days out at 7 PM: past the horizon at 10 AM, inside it at 10 PM.
    const filled = fx.event({ title: "Foot clinic", occurredAt: laTime(90, 19) });
    const open = fx.event({ title: "Hearing aid fitting", occurredAt: laTime(90, 19, 30) });
    const live = holdWatches(table);
    await openPlanner({
      role: "viewer",
      extra: [
        filled,
        open,
        NEEDS_DRIVER,
        entryNeed(filled.id, "driver"),
        sams(filled.id, "driver"),
        entryNeed(open.id, "driver"),
      ],
    });
    await found(CLAIM);
    expect(itemEl(filled.id)).toBeNull();
    const opened = everOpen(filled.id);
    live.hold();
    // 10 PM in Los Angeles is 06:00 the next UTC day; the list rereads the clock on its tick.
    vi.setSystemTime(new Date("2026-11-19T06:00:00.000Z"));
    await vi.advanceTimersByTimeAsync(UPCOMING_TICK_MS);
    await found(() => itemEl(filled.id));
    await waitUntil(() => live.held() > 0, "the rows held");
    await waitUntil(() => !document.querySelector("[data-open-need]"), "nothing needed");
    live.pass();
    await found(() => CLAIM(open.id));
    await found(CLAIM);
    expect(NAMES(filled.id)).toContain("Sam Okafor");
    expect(opened()).toBe(false);
  });
});

test("many rows: one query for the people and one for the needs", async () => {
  const count = 20;
  const visits = Array.from({ length: count }, (_, i) =>
    fx.event({ title: `Visit ${i}`, occurredAt: laTime(4 + i, 9) }),
  );
  const reads = recordReads("FROM timeline_entry_");
  await openPlanner({
    role: "viewer",
    extra: visits.flatMap((visit) => [visit, entryNeed(visit.id, "driver"), sams(visit.id, "going")]),
  });
  await waitUntil(() => document.querySelectorAll("[data-claim]").length === count, "every row's claim");
  // The loader's read and the live answers are all of one statement, which has every row.
  for (const table of [PEOPLE, NEEDS]) {
    const ofTable = reads.filter(({ sql }) => sql.includes(table));
    expect(new Set(ofTable.map(({ sql, params }) => JSON.stringify([sql, params]))).size).toBe(1);
    expect(ofTable.every(({ ids }) => ids.length === count)).toBe(true);
  }
});
