import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { entryNeedId } from "@caretook/data/schema";
import { describe, expect, test, vi } from "vitest";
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

// The roles an event needs, in the entry page's summary of its people
// (`EntryPeople`'s `needs`): "<Role> needed" for each nobody fills, who sees
// it, the writes, and where none show. Marking one is RolesNeeded's. The
// device is offline throughout. Every name is made up.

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

const { roles, need } = words.text;
const neededText = (role: EntryMemberRole) => need.open.replace("{{role}}", roles[role]);

const REGION = () => document.querySelector<HTMLElement>("[data-entry-people]");
const needed = () =>
  [...(REGION()?.querySelectorAll("[data-open-need]") ?? [])].map((el) =>
    el.firstElementChild?.textContent.trim(),
  );
const shows = (...want: EntryMemberRole[]) => expect.poll(needed).toEqual(want.map(neededText));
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

test("a need for With shows as Going, once beside Going's own", async () => {
  const device = await open({ fixtures: [entryNeed(VISIT.id, "with")] });
  await shows("going");
  await device.sync([entryNeed(VISIT.id, "going")]);
  await device.settle();
  await shows("going");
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
  });

  test("a former member doesn't", async () => {
    await open({ fixtures: [NEEDS_DRIVER, entryMember(VISIT.id, "driver", { userId: newId() })] });
    await expect.element(getByCss("[data-people-role=driver]")).toBeVisible();
    await shows("driver");
  });
});

describe("who may", () => {
  test.each(["viewer", "easy_helper", "easy_viewer", "caretaker"] as const)(
    "%s: an open need with nobody on the event, and only its claim",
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

  test("a writer who becomes a viewer keeps the need", async () => {
    const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
    const device = await open({ role: null, fixtures: [ME, NEEDS_DRIVER] });
    await shows("driver");
    await device.sync([{ ...ME, row: { ...ME.row, role: "viewer" } }]);
    await device.settle();
    await shows("driver");
    expect(REGION()?.querySelector("button:not([data-claim]), input")).toBeNull();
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
  ])("a %s event: no need", async (_, event) => {
    const device = await open({ fixtures: [event, entryNeed(event.id, "driver")] }, event.id);
    await title();
    await device.settle();
    await shows();
  });

  test("an event that ends while it's open loses them", async () => {
    const soon = fx.event({ title: "Lab", occurredAt: new Date(Date.now() + 30_000).toISOString() });
    fixClock();
    await open({ fixtures: [soon, entryNeed(soon.id, "driver")] }, soon.id);
    await shows("driver");
    await vi.advanceTimersByTimeAsync(60_000);
    await shows();
  });

  test("without `needs` (the edit sheets): none", async () => {
    const entry = { id: VISIT.id, kind: "event", createdBy: TEST_USER.id };
    const device = await open({
      route: {
        path: "/app/groups/:groupId/timeline/edit",
        module: { default: () => <EntryPeople entry={entry} /> },
      },
      url: `/app/groups/${TEST_GROUP.id}/timeline/edit`,
      fixtures: [NEEDS_DRIVER],
    });
    await found(() => REGION()?.querySelector("[data-add-person]"));
    await device.settle();
    await shows();
  });
});
