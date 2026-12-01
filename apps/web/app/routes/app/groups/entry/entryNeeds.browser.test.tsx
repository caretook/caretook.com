import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { entryNeedId } from "@caretook/data/schema";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { EntryPeople } from "~/components/members/people";
import { addNeed, removeNeed } from "~/lib/timeline/entryNeeds.sync";
import { renderWithDevice } from "../../../../../test/device";
import {
  entryMember,
  entryNeed,
  fx,
  hoursAgo,
  newId,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../test/fixtures";
import { fixClock, found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import * as entryRoute from "./route";

// The roles an event needs, in the entry page's With row (`EntryPeople`'s
// `needs`): "<Role> needed" for each nobody fills, writers marking and
// unmarking one in Add's role choice, and where none show. The device is
// offline throughout. Every name is made up.

const hoursAhead = (hours: number) => hoursAgo(-hours);
const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a61", name: "Rosa Delgado" });
const MEMBERS = [ROSA, fx.member({ userId: ROSA.id })];
const VISIT = fx.event({ title: "Dialysis", occurredAt: hoursAhead(24) });
const NEEDS_DRIVER = entryNeed(VISIT.id, "driver");

type Options = Partial<Parameters<typeof renderWithDevice>[0]>;
const open = (options: Options = {}, id: string = VISIT.id) =>
  renderWithDevice({
    route: { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
    url: `/app/groups/${TEST_GROUP.id}/entries/${id}`,
    ...options,
    fixtures: [MEMBERS, VISIT, options.fixtures ?? []],
  });

const { roles, add, need } = words.text;
const neededText = (role: EntryMemberRole) => need.open.replace("{{role}}", roles[role]);

const REGION = () => document.querySelector<HTMLElement>("[data-entry-people]");
const ADD = () => REGION()?.querySelector<HTMLButtonElement>("[data-add-person]") ?? null;
const TOGGLES = () => REGION()?.querySelector("[data-needed-choice]") ?? null;
const needed = () =>
  [...(REGION()?.querySelectorAll("[data-open-need]") ?? [])].map((el) =>
    el.firstElementChild?.textContent.trim(),
  );
const shows = (...want: EntryMemberRole[]) => expect.poll(needed).toEqual(want.map(neededText));
const toggle = (role: EntryMemberRole) =>
  page
    .getByRole("list", { name: need.label, exact: true })
    .getByRole("button", { name: roles[role], exact: true });
const pressed = (role: EntryMemberRole, on: boolean) =>
  expect.element(toggle(role)).toHaveAttribute("aria-pressed", String(on));
const title = () => expect.element(getByCss("main header [data-region=title]")).toBeVisible();
const needIds = async (device: Device, entryId: string = VISIT.id) =>
  (
    await device.query<{ id: string }>("SELECT id FROM timeline_entry_need WHERE entry_id = ? ORDER BY id", [
      entryId,
    ])
  ).map((r) => r.id);
/** What's queued for the needs: `PUT <id>`. */
const queued = async (device: Device) =>
  (await device.queued()).filter((w) => w.type === "timeline_entry_need").map((w) => `${w.op} ${w.id}`);
const DRIVER_ID = entryNeedId(VISIT.id, "driver");

describe("marking", () => {
  test("a writer marks a role and unmarks it, in the choice, which stays open", async () => {
    const device = await open();
    await userEvent.click(await found(ADD));
    await pressed("driver", false);
    await userEvent.click(toggle("driver"));
    await shows("driver");
    await pressed("driver", true);
    expect(await needIds(device)).toEqual([DRIVER_ID]);
    expect(await queued(device)).toEqual([`PUT ${DRIVER_ID}`]);

    await userEvent.click(toggle("going"));
    await shows("going", "driver");
    await userEvent.click(toggle("driver"));
    await shows("going");
    await pressed("driver", false);
    expect(await needIds(device)).toEqual([entryNeedId(VISIT.id, "going")]);
    expect((await queued(device)).at(-1)).toBe(`DELETE ${DRIVER_ID}`);
  });

  test("a need for With shows as Going, once beside Going's own, and unmarking Going takes both away", async () => {
    const device = await open({ fixtures: [entryNeed(VISIT.id, "with")] });
    await shows("going");
    await device.sync([entryNeed(VISIT.id, "going")]);
    await device.settle();
    await shows("going");
    await userEvent.click(await found(ADD));
    await pressed("going", true);
    await userEvent.click(toggle("going"));
    await pressed("going", false);
    await shows();
    expect(await needIds(device)).toEqual([]);
  });

  test("by keyboard, focus stays on the toggle", async () => {
    await open();
    await userEvent.click(await found(ADD));
    const driver = toggle("driver").element() as HTMLElement;
    driver.focus();
    await userEvent.keyboard("{Enter}");
    await pressed("driver", true);
    await userEvent.keyboard(" ");
    await pressed("driver", false);
    expect(document.activeElement).toBe(toggle("driver").element());
  });

  test("a role chosen in the choice still opens its picker", async () => {
    await open({ fixtures: [NEEDS_DRIVER] });
    await userEvent.click(await found(ADD));
    const choices = page.getByRole("list", { name: add.roles, exact: true });
    await userEvent.click(choices.getByRole("button", { name: roles.driver, exact: true }));
    await userEvent.click(page.getByRole("option", { name: "Rosa Delgado", exact: true }));
    await expect.poll(() => REGION()?.querySelector("[data-people-role=driver]")).toBeTruthy();
    await shows();
  });

  test("on a draft still to come, the event is saved first", async () => {
    const at = encodeURIComponent(new Date(Date.now() + 48 * 3_600_000).toISOString());
    const device = await open({ url: `/app/groups/${TEST_GROUP.id}/entries/new?kind=event&at=${at}` });
    await userEvent.click(await found(ADD));
    await userEvent.click(toggle("driver"));
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    await shows("driver");
    const id = device.location().split("/").at(-1)!;
    expect(await needIds(device, id)).toEqual([entryNeedId(id, "driver")]);
    const order = (await device.queued()).map((w) => w.type);
    expect(order.indexOf("timeline_entry")).toBeLessThan(order.indexOf("timeline_entry_need"));
  });
});

describe("what fills a need", () => {
  test.each([
    ["a member", entryMember(VISIT.id, "driver", { userId: ROSA.id })],
    ["a typed name", entryMember(VISIT.id, "driver", { name: "Aunt May" })],
  ])("%s in the role: nothing shows, and it stays marked", async (_, person) => {
    const device = await open({ fixtures: [NEEDS_DRIVER, entryNeed(VISIT.id, "with"), person] });
    // The other need has been read, so the filled one isn't just late.
    await shows("going");
    expect(await needIds(device)).toContain(DRIVER_ID);
    await userEvent.click(await found(ADD));
    await pressed("driver", true);
  });

  test("a former member doesn't", async () => {
    await open({ fixtures: [NEEDS_DRIVER, entryMember(VISIT.id, "driver", { userId: newId() })] });
    await expect.element(getByCss("[data-people-role=driver]")).toBeVisible();
    await shows("driver");
  });
});

describe("who may", () => {
  test.each(["viewer", "easy_helper", "easy_viewer"] as const)(
    "%s: an open need with nobody on the event, its claim, and no toggle",
    async (role) => {
      await open({ role, fixtures: [NEEDS_DRIVER] });
      await shows("driver");
      expect(REGION()?.querySelector("button:not([data-claim]), input")).toBeNull();
    },
  );

  test.each<GroupRole>(["viewer", "easy_helper"])("%s: the writes are refused", async (role) => {
    const device = await open({ role, fixtures: [NEEDS_DRIVER] });
    expect((await addNeed(device.db, VISIT.id, "with")).ok).toBe(false);
    expect((await removeNeed(device.db, VISIT.id, "driver")).ok).toBe(false);
    expect(await needIds(device)).toEqual([DRIVER_ID]);
    expect(await queued(device)).toEqual([]);
  });

  test("a writer who becomes a viewer loses the toggle and keeps the need", async () => {
    const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
    const device = await open({ role: null, fixtures: [ME, NEEDS_DRIVER] });
    await userEvent.click(await found(ADD));
    await found(TOGGLES);
    await device.sync([{ ...ME, row: { ...ME.row, role: "viewer" } }]);
    await device.settle();
    await expect.poll(TOGGLES).toBeNull();
    await shows("driver");
  });
});

describe("the writes", () => {
  test("marking twice at once is one row; unmarking one that's gone is fine", async () => {
    const device = await open();
    const both = await Promise.all([1, 2].map(() => addNeed(device.db, VISIT.id, "driver")));
    expect(both).toEqual([1, 2].map(() => ({ ok: true, id: DRIVER_ID })));
    expect(await queued(device)).toEqual([`PUT ${DRIVER_ID}`]);
    expect(await removeNeed(device.db, VISIT.id, "driver")).toEqual({ ok: true });
    expect(await removeNeed(device.db, VISIT.id, "driver")).toEqual({ ok: true });
  });

  test("only an event's roles, and only on a live event", async () => {
    const note = fx.note({ text: "Quiet morning" });
    const gone = fx.event({ occurredAt: hoursAhead(24), deletedAt: hoursAgo(1) });
    const device = await open({ fixtures: [note, gone] });
    expect((await addNeed(device.db, note.id, "with")).ok).toBe(false);
    expect((await addNeed(device.db, VISIT.id, "gave")).ok).toBe(false);
    expect((await addNeed(device.db, gone.id, "driver")).ok).toBe(false);
    expect(await queued(device)).toEqual([]);
  });
});

describe("where none show", () => {
  const past = fx.event({ title: "Heart check", occurredAt: hoursAgo(5) });
  const cancelled = fx.event({
    title: "Eye check",
    occurredAt: hoursAhead(24),
    cancelledAt: hoursAgo(1),
  });
  test.each([
    ["past", past],
    ["cancelled", cancelled],
  ])("a %s event: no need, and no toggle in the choice", async (_, event) => {
    const device = await open({ fixtures: [event, entryNeed(event.id, "driver")] }, event.id);
    await title();
    await userEvent.click(await found(ADD));
    await expect.element(page.getByRole("list", { name: add.roles, exact: true })).toBeVisible();
    await device.settle();
    await shows();
    expect(TOGGLES()).toBeNull();
  });

  test("an event that ends while it's open loses them", async () => {
    const soon = fx.event({ title: "Lab", occurredAt: new Date(Date.now() + 30_000).toISOString() });
    fixClock();
    await open({ fixtures: [soon, entryNeed(soon.id, "driver")] }, soon.id);
    await shows("driver");
    await vi.advanceTimersByTimeAsync(60_000);
    await shows();
  });

  test("without `needs` (the edit sheets): neither", async () => {
    const entry = { id: VISIT.id, kind: "event", createdBy: TEST_USER.id };
    const device = await open({
      route: {
        path: "/app/groups/:groupId/timeline/edit",
        module: { default: () => <EntryPeople entry={entry} /> },
      },
      url: `/app/groups/${TEST_GROUP.id}/timeline/edit`,
      fixtures: [NEEDS_DRIVER],
    });
    await userEvent.click(await found(ADD));
    await device.settle();
    await shows();
    expect(TOGGLES()).toBeNull();
  });
});
