import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { ENTRY_MEMBER_CLAIM_METADATA } from "@caretook/data/domain";
import { entryMemberId } from "@caretook/data/schema";
import { PowerSyncDatabase } from "@powersync/web";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ClaimControl } from "~/components/members/claim";
import { claimRole, releaseRole } from "~/lib/timeline/entryClaims.sync";
import { entryMembersQuery, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { renderInRouter, renderWithDevice } from "../../../../../test/device";
import {
  entryMember,
  entryNeed,
  fx,
  hoursAgo,
  newId,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import * as entryRoute from "./route";

// Taking a role an event needs, and giving it back, in the entry page's With
// row: who may, what's queued, Undo both ways, and where focus goes. The
// device is offline throughout. Every name is made up.

const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b61", name: "Rosa Delgado" });
const MEMBERS = [ROSA, fx.member({ userId: ROSA.id })];
const VISIT = fx.event({ title: "Dialysis", occurredAt: hoursAgo(-24) });
const NEEDS_DRIVER = entryNeed(VISIT.id, "driver");
const MINE = entryMemberId(VISIT.id, "driver", TEST_USER.id);
const me = (v: Parameters<typeof entryMember>[3] = {}) =>
  entryMember(VISIT.id, "driver", { userId: TEST_USER.id }, { claimed: 1, ...v });

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}, id: string = VISIT.id) =>
  renderWithDevice({
    route: { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
    url: `/app/groups/${TEST_GROUP.id}/entries/${id}`,
    ...options,
    fixtures: [MEMBERS, VISIT, options.fixtures ?? []],
  });

const { roles, person, remove, claim } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const YOU = fill(person.you, { name: TEST_USER.name });

const REGION = () => document.querySelector<HTMLElement>("[data-entry-people]");
const CLAIM = () => REGION()?.querySelector<HTMLElement>("[data-open-need=driver] [data-claim]") ?? null;
const CHIP = (id = MINE) =>
  REGION()?.querySelector<HTMLElement>(`[data-people-role=driver] [data-chip="${id}"]`) ?? null;
const X = (id = MINE) => CHIP(id)?.querySelector("button") ?? null;
const claimButton = (role: EntryMemberRole = "driver") =>
  page.getByRole("button", { name: fill(claim.label, { role: roles[role] }), exact: true });
const xButton = () =>
  page.getByRole("button", { name: fill(remove.label, { name: YOU, role: roles.driver }), exact: true });
const focused = (el: () => Element | null) =>
  expect.poll(() => el() !== null && document.activeElement === el()).toBe(true);
const toastOf = (text: string) => page.getByRole("alertdialog", { name: fill(text, { role: roles.driver }) });
const undo = (text: string) => userEvent.click(toastOf(text).getByRole("button", { name: "Undo" }));
const rowsOf = (device: Device) =>
  device.query<{ id: string; claimed: number }>(
    "SELECT id, claimed FROM timeline_entry_member WHERE entry_id = ? ORDER BY id",
    [VISIT.id],
  );
/** What's queued for the people: `PUT <id> <flag>`. */
const queued = async (device: Device) =>
  ((await device.db.powersync.getCrudBatch(100))?.crud ?? [])
    .filter((op) => op.table === "timeline_entry_member")
    .map((op) => `${op.op} ${op.id} ${op.metadata ?? ""}`.trim());
const PUT = `PUT ${MINE} ${ENTRY_MEMBER_CLAIM_METADATA}`;
const DELETE = `DELETE ${MINE}`;
const EVERY_ROLE = ["viewer", "easy_viewer", "easy_helper", "caretaker"] as const;

describe("taking it and giving it back", () => {
  test.each<GroupRole>([...EVERY_ROLE])("%s: their chip with an x, which opens it again", async (role) => {
    const device = await open({ role, fixtures: [NEEDS_DRIVER] });
    await userEvent.click(claimButton());
    await found(X);
    expect(CLAIM()).toBeNull();
    expect(await rowsOf(device)).toEqual([{ id: MINE, claimed: 1 }]);
    expect(await queued(device)).toEqual([PUT]);
    await expect.element(toastOf(claim.claimed)).toBeVisible();

    await userEvent.click(xButton());
    await found(CLAIM);
    expect(CHIP()).toBeNull();
    expect(await rowsOf(device)).toEqual([]);
    expect(await queued(device)).toEqual([PUT, DELETE]);
    await expect.element(toastOf(claim.released)).toBeVisible();
  });

  test.each<GroupRole>(["viewer", "caretaker"])("%s: Undo of each does the other", async (role) => {
    const device = await open({ role, fixtures: [NEEDS_DRIVER] });
    await userEvent.click(claimButton());
    // The toast shows before the chip does: until then the old "I'll take it" is still there.
    await found(X);
    await undo(claim.claimed);
    await found(CLAIM);
    expect(await rowsOf(device)).toEqual([]);
    await focused(CLAIM);
    await expect.element(toastOf(claim.claimed)).not.toBeInTheDocument();

    await userEvent.click(claimButton());
    await found(X);
    await userEvent.click(xButton());
    await found(CLAIM);
    await undo(claim.released);
    await found(X);
    expect(await rowsOf(device)).toEqual([{ id: MINE, claimed: 1 }]);
    expect(await queued(device)).toEqual([PUT, DELETE, PUT, DELETE, PUT]);
    await focused(X);
  });

  test("each open role has its own", async () => {
    const device = await open({ role: "viewer", fixtures: [NEEDS_DRIVER, entryNeed(VISIT.id, "with")] });
    await userEvent.click(claimButton("with"));
    const id = entryMemberId(VISIT.id, "with", TEST_USER.id);
    await found(() => REGION()?.querySelector(`[data-people-role=with] [data-chip="${id}"] button`));
    await expect.element(claimButton("driver")).toBeVisible();
    expect(await rowsOf(device)).toEqual([{ id, claimed: 1 }]);
  });
});

describe("focus", () => {
  test.each<GroupRole>(["viewer", "caretaker"])("%s: by keyboard, it stays in place", async (role) => {
    await open({ role, fixtures: [NEEDS_DRIVER] });
    (await found(CLAIM)).focus();
    await userEvent.keyboard("{Enter}");
    await focused(X);
    await userEvent.keyboard(" ");
    await focused(CLAIM);
    await userEvent.keyboard(" ");
    await focused(X);
  });

  test("a release that leaves nothing to show keeps focus in the row, and Undo gets its refusal there", async () => {
    const device = await open({ role: "viewer", fixtures: [me()] });
    (await found(X)).focus();
    await userEvent.keyboard("{Enter}");
    await found(() => (CHIP() ? null : REGION()));
    await focused(REGION);
    await undo(claim.released);
    await found(() => REGION()?.querySelector("[role=alert]"));
    expect(await rowsOf(device)).toEqual([]);
  });

  test("focus moved elsewhere meanwhile stays there", async () => {
    const device = await open({ fixtures: [NEEDS_DRIVER] });
    const control = await found(CLAIM);
    const field = await found(() =>
      document.querySelector<HTMLElement>(
        "main header [data-region=title] *[tabindex], main header input, main header textarea, main header button",
      ),
    );
    control.click();
    field.focus();
    await found(X);
    await device.settle();
    expect(document.activeElement === field).toBe(true);
  });
});

type Answer = { rows?: { _array?: { id: string }[] } };
type Watch = (
  sql: string,
  params: unknown[],
  handler: { onResult: (a: Answer) => void },
  o: unknown,
) => unknown;

/**
 * The people's live rows, held back from the screen from `hold()` on (call it
 * before the page opens), and told apart by how many are this user's as driver.
 */
const holdRows = () => {
  const { sql: heldSql } = entryMembersQuery(VISIT.id);
  const proto = PowerSyncDatabase.prototype as unknown as { watch: Watch };
  const real = proto.watch;
  let holding = false;
  const held: { count: number; pass: () => void }[] = [];
  const spy = vi.spyOn(proto, "watch").mockImplementation(function (this: unknown, sql, params, handler, o) {
    if (sql !== heldSql) return real.call(this, sql, params, handler, o);
    const onResult = (answer: Answer) => {
      const pass = () => handler.onResult(answer);
      if (holding)
        held.push({ count: answer.rows?._array?.filter(({ id }) => id === MINE).length ?? 0, pass });
      else pass();
    };
    return real.call(this, sql, params, { ...handler, onResult }, o);
  });
  onTestFinished(() => spy.mockRestore());
  const reached = (count: number) =>
    waitUntil(() => held.some((a) => a.count === count), `${count} rows held`);
  return {
    hold: () => void (holding = true),
    reached,
    /** Pass on what's held, up to the first answer of `count` rows. */
    show: async (count: number) => {
      await reached(count);
      for (const { pass } of held.splice(0, held.findIndex((a) => a.count === count) + 1)) pass();
    },
    /** Pass on only the last answer, so the screen never has the ones before it. */
    showLast: async (count: number) => {
      await waitUntil(() => held.at(-1)?.count === count, `${count} rows held last`);
      held.splice(0).at(-1)?.pass();
    },
  };
};

const RELEASE = claim.released;

describe("Undo pressed before the write shows", () => {
  const SETTINGS = [
    {
      what: "claim",
      fixtures: [NEEDS_DRIVER],
      press: CLAIM,
      message: claim.claimed,
      end: CLAIM,
      rows: [1, 0],
    },
    { what: "release", fixtures: [NEEDS_DRIVER, me()], press: X, message: RELEASE, end: X, rows: [0, 1] },
  ] as const;

  /** The control pressed and Undone, with neither write on screen yet. */
  const pressAndUndo = async (
    role: GroupRole,
    { fixtures, press, message, rows }: (typeof SETTINGS)[number],
  ) => {
    const live = holdRows();
    const device = await open({
      role,
      fixtures: [...fixtures, entryMember(VISIT.id, "with", { userId: ROSA.id })],
    });
    await found(press);
    live.hold();
    await userEvent.click(await found(press));
    await live.reached(rows[0]);
    await undo(message);
    await live.reached(rows[1]);
    await expect.element(toastOf(message)).not.toBeInTheDocument();
    return { device, live };
  };

  describe.each(SETTINGS)("$what", (setting) => {
    const { end, rows } = setting;
    const gone = end === CLAIM ? X : CLAIM;

    test.each<GroupRole>(["viewer", "caretaker"])(
      "%s: focus ends on the control that's back",
      async (role) => {
        const { device, live } = await pressAndUndo(role, setting);
        // Anything else that renders meanwhile settles nothing: here a member's new name, synced in.
        await device.sync([fx.user({ id: ROSA.id, name: "Rosa Marquez" })]);
        await found(() => (REGION()?.textContent?.includes("Rosa Marquez") ? REGION() : null));
        await live.show(rows[0]);
        await found(gone);
        await live.show(rows[1]);
        await found(end);
        await focused(end);
      },
    );

    test("the in-between rows never shown: focus is on the control still there", async () => {
      const { device, live } = await pressAndUndo("viewer", setting);
      await live.showLast(rows[1]);
      await device.settle();
      await focused(end);
    });
  });
});

describe("whose x", () => {
  test("a viewer has none on themselves, put there by a writer", async () => {
    const device = await open({ role: "viewer", fixtures: [NEEDS_DRIVER, me({ claimed: 0 })] });
    await found(CHIP);
    expect(REGION()?.querySelector("button") ?? null).toBeNull();
    expect((await releaseRole(device.db, VISIT.id, "driver")).ok).toBe(false);
    expect(await rowsOf(device)).toHaveLength(1);
  });

  test("a viewer has none on another claimer", async () => {
    const hers = entryMember(VISIT.id, "driver", { userId: ROSA.id }, { claimed: 1 });
    const device = await open({ role: "viewer", fixtures: [NEEDS_DRIVER, hers] });
    await found(() => CHIP(hers.id));
    expect(REGION()?.querySelector("button") ?? null).toBeNull();
    expect((await unlinkMember(device.db, [hers.id])).ok).toBe(false);
  });

  test("a viewer gives back their own claim on a past event", async () => {
    const past = fx.event({ title: "Heart check", occurredAt: hoursAgo(5) });
    const mine = entryMember(past.id, "driver", { userId: TEST_USER.id }, { claimed: 1 });
    await open({ role: "viewer", fixtures: [past, mine] }, past.id);
    (await found(() => X(mine.id))).click();
    await found(() => (CHIP(mine.id) ? null : REGION()));
    expect(CLAIM()).toBeNull();
  });

  test("a writer takes another's claim off, and Undo puts it back a claim", async () => {
    const hers = entryMember(VISIT.id, "driver", { userId: ROSA.id }, { claimed: 1 });
    const device = await open({ fixtures: [NEEDS_DRIVER, hers] });
    (await found(() => X(hers.id))).click();
    await found(CLAIM);
    const removed = page.getByRole("alertdialog", { name: fill(remove.removed, { name: "Rosa Delgado" }) });
    await userEvent.click(removed.getByRole("button", { name: "Undo" }));
    await found(() => CHIP(hers.id));
    expect(await rowsOf(device)).toEqual([{ id: hers.id, claimed: 1 }]);
  });

  test("a writer's own claim, the need since unmarked, is taken off with Undo", async () => {
    const device = await open({ fixtures: [me()] });
    (await found(X)).click();
    await waitUntil(() => !CHIP(), "the chip gone");
    const removed = page.getByRole("alertdialog", { name: fill(remove.removed, { name: YOU }) });
    await userEvent.click(removed.getByRole("button", { name: "Undo" }));
    await found(CHIP);
    expect(await rowsOf(device)).toEqual([{ id: MINE, claimed: 1 }]);
  });

  test("put back, a row that was no claim is none", async () => {
    const device = await open();
    const row = {
      id: MINE,
      entry_id: VISIT.id,
      role: "driver",
      user_id: TEST_USER.id,
      name: null,
      claimed: null,
    };
    expect(await restoreMember(device.db, VISIT.id, [row])).toEqual({ ok: true });
    expect(await rowsOf(device)).toEqual([{ id: MINE, claimed: 0 }]);
  });
});

describe("what's open", () => {
  test("a role whose only holder has left is open again, and can be taken", async () => {
    const left = entryMember(VISIT.id, "driver", { userId: newId() }, { claimed: 1 });
    const device = await open({ role: "viewer", fixtures: [NEEDS_DRIVER, left] });
    await userEvent.click(claimButton());
    await found(X);
    expect(X(left.id)).toBeNull();
    expect(await rowsOf(device)).toHaveLength(2);
  });

  test("the last holder leaving opens it while the page is open", async () => {
    const hers = entryMember(VISIT.id, "driver", { userId: ROSA.id });
    const device = await open({ role: "viewer", fixtures: [NEEDS_DRIVER, hers] });
    await found(() => CHIP(hers.id));
    expect(CLAIM()).toBeNull();
    await device.unsync([MEMBERS[1]!]);
    await found(CLAIM);
  });

  test("a past event has no claim", async () => {
    const past = fx.event({ title: "Heart check", occurredAt: hoursAgo(5) });
    const link = entryMember(past.id, "with", { name: "Aunt May" });
    await open({ role: "viewer", fixtures: [past, entryNeed(past.id, "driver"), link] }, past.id);
    await found(() => REGION()?.querySelector(`[data-chip="${link.id}"]`));
    expect(CLAIM()).toBeNull();
  });
});

describe("the writes", () => {
  test("taking it twice at once is one row; giving back what's gone is fine", async () => {
    const device = await open({ role: "viewer", fixtures: [NEEDS_DRIVER] });
    const both = await Promise.all([1, 2].map(() => claimRole(device.db, VISIT.id, "driver")));
    expect(both).toEqual([1, 2].map(() => ({ ok: true, id: MINE })));
    expect(await queued(device)).toEqual([PUT]);
    expect(await releaseRole(device.db, VISIT.id, "driver")).toEqual({ ok: true });
    expect(await releaseRole(device.db, VISIT.id, "driver")).toEqual({ ok: true });
  });

  test("a role not needed, filled, or on an event that's gone is refused", async () => {
    const gone = fx.event({ occurredAt: hoursAgo(-24), deletedAt: hoursAgo(1) });
    const typed = entryMember(VISIT.id, "driver", { name: "Aunt May" });
    const needs = [NEEDS_DRIVER, entryNeed(gone.id, "driver")];
    const device = await open({ role: "caretaker", fixtures: [gone, typed, needs] });
    for (const [id, role] of [
      [VISIT.id, "with"],
      [VISIT.id, "driver"],
      [gone.id, "driver"],
    ] as const)
      expect((await claimRole(device.db, id, role)).ok).toBe(false);
    expect(await queued(device)).toEqual([]);
  });
});

describe("the control alone", () => {
  const onClaim = vi.fn();
  const onRelease = vi.fn();
  const mine = { id: "a", label: "Rosa Delgado", to: null };
  const render = (props: Partial<Parameters<typeof ClaimControl>[0]>) =>
    renderInRouter(
      <div data-probe="">
        <ClaimControl
          label="Driver"
          open={false}
          mine={null}
          onClaim={onClaim}
          onRelease={onRelease}
          {...props}
        />
      </div>,
    );
  const controls = () => [...document.querySelectorAll("[data-probe] button")];

  test.each([false, true])("open (compact: %s): takes it", async (compact) => {
    await render({ open: true, compact });
    onClaim.mockClear();
    await userEvent.click(
      page.getByRole("button", { name: fill(claim.label, { role: "Driver" }), exact: true }),
    );
    expect(onClaim).toHaveBeenCalledOnce();
    expect(controls()).toHaveLength(1);
  });

  test("mine: a chip whose x gives it back", async () => {
    await render({ mine });
    onRelease.mockClear();
    const x = fill(remove.label, { name: mine.label, role: "Driver" });
    await userEvent.click(page.getByRole("button", { name: x, exact: true }));
    expect(onRelease).toHaveBeenCalledOnce();
  });

  test("someone else's: nothing", async () => {
    await render({});
    expect(controls()).toEqual([]);
  });
});
