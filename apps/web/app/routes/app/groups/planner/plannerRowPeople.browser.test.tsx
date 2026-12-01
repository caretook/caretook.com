import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { entryMember, entryNeed, fx, recordTag, tag, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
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

// The people on the Planner's event rows, and the roles they need: what each
// role of member sees, the claim, its Undo and × on the row, a cancelled
// event's, taps beside them, rows still arriving, and the queries run. What
// PeopleSummary does on its own (focus, refusals) is peopleSummary's. The
// device is offline throughout. Every name is made up.

const { roles, need, remove, claim, person } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const DRIVER_NEEDED = fill(need.open, { role: roles.driver });
const YOU = fill(person.you, { name: TEST_USER.name });

const NEEDS_DRIVER = entryNeed(CARDIOLOGY.id, "driver");
const mine = (entryId: string, role: EntryMemberRole = "driver") =>
  entryMember(entryId, role, { userId: TEST_USER.id }, { claimed: 1 });
const sams = (entryId: string, role: EntryMemberRole, claimed: 0 | 1 = 1) =>
  entryMember(entryId, role, { userId: SAM.id }, { claimed });

const REGION = (id: string = CARDIOLOGY.id) => itemEl(id)?.querySelector("[data-entry-people]") ?? null;
const OPEN = (id?: string) => REGION(id)?.querySelector<HTMLElement>("[data-open-need=driver]") ?? null;
const CLAIM = (id?: string) => OPEN(id)?.querySelector<HTMLElement>("[data-claim]") ?? null;
const X = (id: string = CARDIOLOGY.id) =>
  REGION(id)?.querySelector<HTMLElement>(
    `[data-chip="${entryMemberId(id, "driver", TEST_USER.id)}"] button`,
  ) ?? null;
const toastOf = (text: string) =>
  page.getByRole("alertdialog", { name: fill(text, { role: roles.driver, name: YOU }) });
const undo = (text: string) => userEvent.click(toastOf(text).getByRole("button", { name: "Undo" }));
const rowsOn = (device: Device, id: string = CARDIOLOGY.id) =>
  device.query<{ id: string; claimed: number }>(
    "SELECT id, claimed FROM timeline_entry_member WHERE entry_id = ? ORDER BY id",
    [id],
  );

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

const ROLES: GroupRole[] = ["viewer", "easy_helper", "caretaker"];

describe("taking a role on a row", () => {
  test.each(ROLES)("%s: my chip, Undo, and my x gives it back; the page never opens", async (role) => {
    const device = await openPlanner({ role, extra: [NEEDS_DRIVER, sams(CARDIOLOGY.id, "going")] });
    const button = await found(CLAIM);
    expect(OPEN()?.firstElementChild?.textContent).toBe(DRIVER_NEEDED);
    expect(button.textContent).toBe(claim.button);
    // Sam claimed Going: no × on it.
    expect(REGION()?.querySelector("[data-people-role=going]")?.textContent).toContain("Sam Okafor");
    expect(REGION()?.querySelectorAll("[data-chip] button")).toHaveLength(0);

    await userEvent.click(button);
    await found(X);
    expect(OPEN()).toBeNull();
    expect(X()?.getAttribute("aria-label")).toBe(fill(remove.label, { name: YOU, role: roles.driver }));
    expect(await rowsOn(device)).toContainEqual({ id: mine(CARDIOLOGY.id).id, claimed: 1 });
    await undo(claim.claimed);
    await found(CLAIM);
    expect(await rowsOn(device)).toHaveLength(1);

    await userEvent.click(await found(CLAIM));
    await userEvent.click(await found(X));
    await found(CLAIM);
    expect(await rowsOn(device)).toHaveLength(1);
    await undo(claim.released);
    await found(X);
    expect(device.location()).toBe(PLANNER_URL);
  });

  test.each(ROLES)("%s: a tap on the words beside the button opens the event", async (role) => {
    const device = await openPlanner({ role, extra: [NEEDS_DRIVER] });
    await found(CLAIM);
    const badge = getByCss(`[data-upcoming-item="${CARDIOLOGY.id}"] [data-open-need] > :first-child`);
    await userEvent.click(badge, { force: true });
    await expect.poll(() => device.location()).toBe(entryUrl(CARDIOLOGY.id));
    expect(await rowsOn(device)).toEqual([]);
  });

  test("a tap on someone's name opens the event", async () => {
    const device = await openPlanner({ role: "viewer", extra: [sams(CARDIOLOGY.id, "going")] });
    await found(REGION);
    const chip = getByCss(`[data-upcoming-item="${CARDIOLOGY.id}"] [data-chip]`);
    await userEvent.click(chip, { force: true });
    await expect.poll(() => device.location()).toBe(entryUrl(CARDIOLOGY.id));
  });

  test("an event with no one on it and nothing needed has nothing", async () => {
    await openPlanner({ extra: [NEEDS_DRIVER] });
    await found(CLAIM);
    expect(REGION(RIDE.id)).toBeNull();
  });
});

describe("a cancelled event", () => {
  const CANCELLED = [entryNeed(DENTIST.id, "driver"), mine(DENTIST.id), sams(DENTIST.id, "going")];

  test.each<GroupRole>(["viewer", "caretaker"])("%s: names, my x alone, no open role", async (role) => {
    await openPlanner({ role, extra: CANCELLED });
    await found(() => X(DENTIST.id));
    expect(REGION(DENTIST.id)?.textContent).toContain("Sam Okafor");
    expect(REGION(DENTIST.id)?.querySelectorAll("button")).toHaveLength(1);
    expect(OPEN(DENTIST.id)).toBeNull();
  });

  test("a viewer gives theirs back, with no Undo and nothing to take", async () => {
    const device = await openPlanner({ role: "viewer", extra: CANCELLED });
    await userEvent.click(await found(() => X(DENTIST.id)));
    const released = toastOf(claim.released);
    await expect.element(released).toBeVisible();
    expect(released.getByRole("button", { name: "Undo" }).query()).toBeNull();
    await waitUntil(() => !X(DENTIST.id), "the chip gone");
    expect(OPEN(DENTIST.id)).toBeNull();
    expect(await rowsOn(device, DENTIST.id)).toEqual([{ id: sams(DENTIST.id, "going").id, claimed: 1 }]);
  });

  test("a writer's Undo puts the row back as it was", async () => {
    const device = await openPlanner({ role: "caretaker", extra: CANCELLED });
    await userEvent.click(await found(() => X(DENTIST.id)));
    await waitUntil(() => !X(DENTIST.id), "the chip gone");
    expect(OPEN(DENTIST.id)).toBeNull();
    await undo(remove.removed);
    await found(() => X(DENTIST.id));
    expect(await rowsOn(device, DENTIST.id)).toContainEqual({ id: mine(DENTIST.id).id, claimed: 1 });
  });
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
    expect(REGION()?.textContent).toContain("Sam Okafor");
    live.pass();
    await waitUntil(() => live.held() === 0);
    expect(opened()).toBe(false);
  });

  // The tag filter's tag goes: the queries change, and no loader runs.
  test.each([
    ["people", PEOPLE],
    ["needs", NEEDS],
  ])("a new query's %s not in yet: nothing needed, then only what nobody fills", async (_, table) => {
    const TAG = tag("Urgent");
    const live = holdWatches(table);
    const device = await openPlanner({
      role: "viewer",
      url: `${PLANNER_URL}?tag=${TAG.id}`,
      extra: [
        TAG,
        recordTag(TAG.id, THERAPY.id),
        entryNeed(THERAPY.id, "driver"),
        NEEDS_DRIVER,
        sams(CARDIOLOGY.id, "driver"),
        entryNeed(RIDE.id, "driver"),
      ],
    });
    await found(() => CLAIM(THERAPY.id));
    expect(itemEl(CARDIOLOGY.id)).toBeNull();
    const opened = everOpen(CARDIOLOGY.id);
    live.hold();
    await device.unsync([TAG]);
    await found(() => itemEl(CARDIOLOGY.id));
    await waitUntil(() => live.held() > 0, "the rows held");
    await waitUntil(() => !document.querySelector("[data-open-need]"), "nothing needed");
    live.pass();
    await found(() => CLAIM(RIDE.id));
    await found(() => CLAIM(THERAPY.id));
    expect(REGION()?.textContent).toContain("Sam Okafor");
    expect(opened()).toBe(false);
  });
});

test.each([
  ["one row", 1],
  ["many", 20],
])("%s: one query for the people and one for the needs", async (_, count) => {
  const visits = Array.from({ length: count }, (_, i) =>
    fx.event({ title: `Visit ${i}`, occurredAt: laTime(4 + i, 9) }),
  );
  const watched = vi.spyOn(PowerSyncDatabase.prototype, "watch");
  const read = vi.spyOn(PowerSyncDatabase.prototype, "getAll");
  onTestFinished(() => {
    watched.mockRestore();
    read.mockRestore();
  });
  await openPlanner({
    role: "viewer",
    extra: visits.flatMap((visit) => [visit, entryNeed(visit.id, "driver"), sams(visit.id, "going")]),
  });
  await waitUntil(() => document.querySelectorAll("[data-claim]").length === count, "every row's claim");
  for (const table of [PEOPLE, NEEDS]) {
    const on = (calls: unknown[][]) => calls.filter(([sql]) => String(sql).includes(table));
    // One watch, and one statement read (the loader's, and the watch's own reruns of it).
    expect(on(watched.mock.calls)).toHaveLength(1);
    expect(new Set(on(read.mock.calls).map(([sql, params]) => JSON.stringify([sql, params]))).size).toBe(1);
  }
});
