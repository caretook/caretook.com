import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";
import type { Route } from "./+types/route";

import { entryMembers as words } from "@caretook/data/i18n";
import { entryNeedId } from "@caretook/data/schema";
import { Link } from "react-router";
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
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { openSection } from "./entrySectionsWorld";
import * as entryRoute from "./route";

// The roles an event needs, in the entry page's summary of its people
// (`EntryPeople`'s `needs`): "<Role> needed" for each nobody fills, who sees
// it, a writer filling one, the writes, and where none show. Marking one is RolesNeeded's. The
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

const { roles, need, sheet } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const neededText = (role: EntryMemberRole) => need.open.replace("{{role}}", roles[role]);

const REGION = () => document.querySelector<HTMLElement>("[data-entry-people]");
/** What matches `selector` in the people, every part of them (the page's Caretakers and Roles). */
const inPeople = (selector: string) => [...document.querySelectorAll(`[data-entry-people] :is(${selector})`)];
const needed = () => inPeople("[data-open-need]").map((el) => el.firstElementChild?.textContent.trim());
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
const FILL = () =>
  document.querySelector<HTMLElement>("[data-region=needs] [data-open-need=driver] [data-fill-need]");
const PICKER = () =>
  document.querySelector<HTMLInputElement>("[data-region=needs] [data-person-picker] input");
/** Who is in a role, by name, as the Caretakers section shows them. */
const inRole = (role: EntryMemberRole) => () =>
  [
    ...document.querySelectorAll(
      `[data-region=caretakers] [data-people-role=${role}] [data-chip] > span:not(.inline-flex)`,
    ),
  ].map((el) => el.textContent);
const memberRows = async (device: Device) =>
  device.query<{ role: string; user_id: string | null }>(
    "SELECT role, user_id FROM timeline_entry_member WHERE entry_id = ?",
    [VISIT.id],
  );

test("a need for With shows as Going, once beside Going's own", async () => {
  const device = await open({ fixtures: [entryNeed(VISIT.id, "with")] });
  await shows("going");
  await device.sync([entryNeed(VISIT.id, "going")]);
  await device.settle();
  await shows("going");
});

describe("what fills a need", () => {
  test("a member or a typed name in the role: nothing shows, and it stays marked; a former member doesn't fill", async () => {
    const device = await open({
      fixtures: [
        NEEDS_DRIVER,
        entryNeed(VISIT.id, "phoneSupport"),
        entryNeed(VISIT.id, "going"),
        entryMember(VISIT.id, "driver", { userId: ROSA.id }),
        entryMember(VISIT.id, "phoneSupport", { name: "Aunt May" }),
        entryMember(VISIT.id, "going", { userId: newId() }),
      ],
    });
    await openSection("caretakers");
    await expect.element(getByCss("[data-people-role=going]")).toBeVisible();
    // Only the former member's role is still open.
    await shows("going");
    expect(await needIds(device)).toEqual(
      [DRIVER_ID, entryNeedId(VISIT.id, "phoneSupport"), entryNeedId(VISIT.id, "going")].sort(),
    );
  });
});

describe("who may", () => {
  test.each(["viewer", "easy_helper", "easy_viewer"] as const)(
    "%s: an open need with nobody on the event, and only its claim (no Fill it)",
    async (role) => {
      await open({ role, fixtures: [NEEDS_DRIVER] });
      await shows("driver");
      expect(inPeople("button:not([data-claim]), input")).toEqual([]);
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
    expect(inPeople("button:not([data-claim]), input")).toEqual([]);
  });
});

describe("a writer filling one", () => {
  test("with another member: the need goes, they show in the role, and Undo puts the need back", async () => {
    const device = await open({ role: "caretaker", fixtures: [NEEDS_DRIVER] });
    await shows("driver");
    await userEvent.click(await found(FILL));
    await waitUntil(() => !!PICKER() && document.activeElement === PICKER(), "the picker, focused");
    await userEvent.click(page.getByRole("option", { name: "Rosa Delgado", exact: true }));
    await shows();
    expect(await memberRows(device)).toEqual([{ role: "driver", user_id: ROSA.id }]);
    expect(await needIds(device)).toEqual([DRIVER_ID]);
    // In Caretakers, closed: opening it would take focus from where Undo puts it.
    await expect.poll(inRole("driver")).toEqual(["Rosa Delgado"]);
    const toast = page.getByRole("alertdialog", {
      name: fill(sheet.needs.filled, { name: "Rosa Delgado", role: roles.driver }),
    });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await shows("driver");
    expect(await memberRows(device)).toEqual([]);
    await expect.poll(() => !!FILL() && document.activeElement === FILL()).toBe(true);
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
  test("a past event and a cancelled one: no need", async () => {
    const past = fx.event({ title: "Heart check", occurredAt: hoursAgo(5) });
    const cancelled = fx.event({
      title: "Eye check",
      occurredAt: hoursAhead(24),
      cancelledAt: hoursAgo(1),
    });
    const fixtures = [past, cancelled].flatMap((e) => [e, entryNeed(e.id, "driver")]);
    const Page = entryRoute.default;
    const device = await open(
      {
        route: {
          path: "/app/groups/:groupId/entries/:entryId",
          module: {
            ...entryRoute,
            default: (props: Route.ComponentProps) => (
              <>
                <Page {...props} />
                <Link to={`/app/groups/${TEST_GROUP.id}/entries/${cancelled.id}`}>Eye check</Link>
              </>
            ),
          },
        },
        fixtures,
      },
      past.id,
    );
    await title();
    await device.settle();
    await shows();
    await userEvent.click(
      await found(() => [...document.querySelectorAll("a")].find((a) => a.textContent === "Eye check")),
    );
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
