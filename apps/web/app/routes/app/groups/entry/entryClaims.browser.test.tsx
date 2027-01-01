import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { customRole, ENTRY_MEMBER_CLAIM_METADATA } from "@caretook/data/domain";
import { entryMemberId } from "@caretook/data/schema";
import { PowerSyncDatabase } from "@powersync/web";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ClaimControl } from "~/components/members/claim";
import { claimRole, releaseRole } from "~/lib/timeline/entryClaims.sync";
import { entryMembersQuery, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { openDevice, renderInRouter, renderWithDevice } from "../../../../../test/device";
import {
  entryMember,
  entryNeed,
  fx,
  groupRole,
  hoursAgo,
  TEST_GROUP,
  TEST_USER,
} from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { openSection, sectionToggle } from "./entrySectionsWorld";
import * as entryRoute from "./route";

// Taking a role an event needs, and giving it back, across the entry page's
// Needs someone section (its "I'll take it") and Caretakers (the chip with its
// ×): who may, what's queued, Undo both ways, and where focus goes. The device
// is offline throughout. Every name is made up.

const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b61", name: "Rosa Delgado" });
const MEMBERS = [ROSA, fx.member({ userId: ROSA.id })];
const DEE = fx.provider({ name: "Dee Marsh", type: "neighbor" });
const VISIT = fx.event({ title: "Dialysis", occurredAt: hoursAgo(-24) });
const NEEDS_DRIVER = entryNeed(VISIT.id, "driver");
const MINE = entryMemberId(VISIT.id, "driver", TEST_USER.id);
const me = (v: Parameters<typeof entryMember>[3] = {}) =>
  entryMember(VISIT.id, "driver", { userId: TEST_USER.id }, { claimed: 1, ...v });

/** The entry page, with its Caretakers and Needs someone sections open (each that shows). */
const open = async (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}, id: string = VISIT.id) => {
  const device = await renderWithDevice({
    route: { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
    url: `/app/groups/${TEST_GROUP.id}/entries/${id}`,
    ...options,
    fixtures: [MEMBERS, VISIT, options.fixtures ?? []],
  });
  for (const region of ["caretakers", "needs"]) if (sectionToggle(region)) await openSection(region);
  return device;
};

const { roles, person, remove, claim, noRole } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const YOU = fill(person.you, { name: TEST_USER.name });

/** The page's people, in their sections: Needs someone (the open roles), and Caretakers (who holds each). */
const REGION = () => document.querySelector<HTMLElement>("[data-entry-people=needs]");
const CARETAKERS = () => document.querySelector<HTMLElement>("[data-entry-people=caretakers]");
const CLAIM = () => REGION()?.querySelector<HTMLElement>("[data-open-need=driver] [data-claim]") ?? null;
const CHIP = (id = MINE) =>
  CARETAKERS()?.querySelector<HTMLElement>(`[data-people-role=driver] [data-chip="${id}"]`) ?? null;
const X = (id = MINE) => CHIP(id)?.querySelector("button") ?? null;
const claimButton = (role: EntryMemberRole = "driver") =>
  page.getByRole("button", {
    name: role === "going" ? claim.button : fill(claim.label, { role: roles[role] }),
    exact: true,
  });
const xButton = () =>
  page.getByRole("button", { name: fill(remove.label, { name: YOU, role: roles.driver }), exact: true });
const focused = (el: () => Element | null) =>
  expect.poll(() => el() !== null && document.activeElement === el()).toBe(true);
const toastOf = (text: string) => page.getByRole("alertdialog", { name: fill(text, { role: roles.driver }) });
const undo = (text: string) => userEvent.click(toastOf(text).getByRole("button", { name: "Undo" }));
/** The release's toast is up, and has no Undo. */
const noUndo = async (role: EntryMemberRole) => {
  const name = role === "going" ? noRole.released : fill(claim.released, { role: roles[role] });
  const released = page.getByRole("alertdialog", { name });
  await expect.element(released).toBeVisible();
  expect(released.getByRole("button", { name: "Undo" }).query()).toBeNull();
};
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

describe("taking it and giving it back", () => {
  test("a viewer: their chip with an x, which opens it again; each open role has its own", async () => {
    const device = await open({ role: "viewer", fixtures: [NEEDS_DRIVER, entryNeed(VISIT.id, "with")] });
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

    // Another open role, taken on its own: the driver's stays open.
    await userEvent.click(claimButton("going"));
    const id = entryMemberId(VISIT.id, "with", TEST_USER.id);
    await found(() => CARETAKERS()?.querySelector(`[data-people-role=going] [data-chip="${id}"] button`));
    await expect.element(claimButton("driver")).toBeVisible();
    expect(await rowsOf(device)).toEqual([{ id, claimed: 1 }]);
  });
});

test.each<[GroupRole, boolean]>([
  ["easy_helper", true],
  ["viewer", false],
])("%s: the page's claim button is 44px tall: %s", async (role, tall) => {
  await open({ role, fixtures: [NEEDS_DRIVER] });
  expect((await found(CLAIM)).getBoundingClientRect().height >= 44).toBe(tall);
});

describe("a group's own role", () => {
  const INTERPRETER = groupRole("Interpreter");
  const ROLE = customRole(INTERPRETER.row.id);
  // Built-ins alone are typed on a fixture's row.
  const NEEDS = entryNeed(VISIT.id, ROLE as string as EntryMemberRole);
  const ID = entryMemberId(VISIT.id, ROLE, TEST_USER.id);
  const NAMED = { role: "Interpreter" };
  const take = () => REGION()?.querySelector<HTMLElement>(`[data-open-need="${ROLE}"] [data-claim]`) ?? null;
  const x = () => CARETAKERS()?.querySelector<HTMLElement>(`[data-chip="${ID}"] button`) ?? null;
  const undoOf = (text: string) =>
    userEvent.click(
      page.getByRole("alertdialog", { name: fill(text, NAMED) }).getByRole("button", { name: "Undo" }),
    );

  test("its need reads its name; a viewer takes it and gives it back, focus and Undo going with it", async () => {
    const device = await open({ role: "viewer", fixtures: [INTERPRETER, NEEDS] });
    const button = await found(take);
    expect(button.getAttribute("aria-label")).toBe(fill(claim.label, NAMED));
    expect(REGION()?.querySelector("[data-open-need]")?.firstElementChild?.textContent).toBe(
      fill(words.text.need.open, NAMED),
    );
    button.focus();
    await userEvent.keyboard("{Enter}");
    await focused(x);
    expect(x()?.getAttribute("aria-label")).toBe(fill(remove.label, { name: YOU, ...NAMED }));
    expect(await rowsOf(device)).toEqual([{ id: ID, claimed: 1 }]);
    await undoOf(claim.claimed);
    await focused(take);
    expect(await rowsOf(device)).toEqual([]);

    await userEvent.keyboard("{Enter}");
    await focused(x);
    await userEvent.keyboard(" ");
    await focused(take);
    expect(await rowsOf(device)).toEqual([]);
    await undoOf(claim.released);
    await focused(x);
    expect(await rowsOf(device)).toEqual([{ id: ID, claimed: 1 }]);
  });
});

describe("focus", () => {
  test("a release that leaves nothing to show keeps focus in the row, with no Undo", async () => {
    await open({ role: "viewer", fixtures: [me()] });
    (await found(X)).focus();
    await userEvent.keyboard("{Enter}");
    await found(() => (CHIP() ? null : CARETAKERS()));
    await focused(CARETAKERS);
    await noUndo("driver");
  });

  test("the need unmarked since, Undo gets its refusal in the row", async () => {
    const device = await open({ role: "viewer", fixtures: [NEEDS_DRIVER, me()] });
    (await found(X)).click();
    await found(CLAIM);
    await device.unsync([NEEDS_DRIVER]);
    await waitUntil(() => !CLAIM(), "the need gone");
    await undo(claim.released);
    await found(() => CARETAKERS()?.querySelector("[role=alert]"));
    expect(await rowsOf(device)).toEqual([]);
  });

  test("focus moved elsewhere meanwhile stays there", async () => {
    const device = await open({ fixtures: [NEEDS_DRIVER] });
    const control = await found(CLAIM);
    const field = await found(() =>
      document.querySelector<HTMLElement>(
        "main header [data-region=title] *[tabindex], main header textarea, main header button",
      ),
    );
    control.click();
    field.focus();
    await found(X);
    await device.settle();
    expect(document.activeElement === field).toBe(true);
  });
});

describe("With on an event", () => {
  const NEEDS_WITH = entryNeed(VISIT.id, "with");
  const my = (role: EntryMemberRole, claimed: 0 | 1) =>
    entryMember(VISIT.id, role, { userId: TEST_USER.id }, { claimed });
  const WITH = my("with", 1);
  const GIVEN = my("going", 0);
  const chip = () => CARETAKERS()?.querySelector<HTMLElement>("[data-people-role=going] [data-chip]") ?? null;
  const x = () => chip()?.querySelector("button") ?? null;
  const take = () => REGION()?.querySelector<HTMLElement>("[data-open-need=going] [data-claim]") ?? null;
  const undoOf = (name: string) =>
    userEvent.click(page.getByRole("alertdialog", { name }).getByRole("button", { name: "Undo" }));

  test("both needed, one shows, and taking it fills both", async () => {
    const device = await open({ role: "viewer", fixtures: [NEEDS_WITH, entryNeed(VISIT.id, "going")] });
    await found(take);
    expect(document.querySelectorAll("[data-open-need]")).toHaveLength(1);
    await userEvent.click(claimButton("going"));
    await found(x);
    expect(take()).toBeNull();
    expect(await rowsOf(device)).toEqual([{ id: GIVEN.id, claimed: 1 }]);
  });

  // Whichever row is the older, the chip's id is that one's.
  test.each([
    ["older", 2, 1],
    ["newer", 1, 2],
  ])(
    "a viewer's claim, %s than a writer's row for them: x gives back only theirs",
    async (_, mine, given) => {
      const rows = [
        { ...WITH, row: { ...WITH.row, created_at: hoursAgo(mine) } },
        { ...GIVEN, row: { ...GIVEN.row, created_at: hoursAgo(given) } },
      ];
      const device = await open({ role: "viewer", fixtures: [NEEDS_WITH, rows] });
      (await found(x)).focus();
      await userEvent.keyboard("{Enter}");
      await found(() => (x() ? null : chip()));
      await focused(CARETAKERS);
      expect(take()).toBeNull();
      expect(await rowsOf(device)).toEqual([{ id: GIVEN.id, claimed: 0 }]);
      await noUndo("going");
    },
  );

  test("claimed both as With and as Going: one x gives both back, and Undo claims one still needed", async () => {
    const device = await open({ role: "viewer", fixtures: [NEEDS_WITH, WITH, my("going", 1)] });
    await userEvent.click(await found(x));
    await focused(take);
    expect(await rowsOf(device)).toEqual([]);
    await undoOf(noRole.released);
    await focused(x);
    expect(await rowsOf(device)).toEqual([{ id: WITH.id, claimed: 1 }]);
  });

  test("someone else Going too: given back, there's no Undo", async () => {
    const hers = entryMember(VISIT.id, "going", { userId: ROSA.id });
    const device = await open({ role: "viewer", fixtures: [NEEDS_WITH, WITH, hers] });
    await userEvent.click(await found(() => CARETAKERS()?.querySelector(`[data-chip="${WITH.id}"] button`)));
    await noUndo("going");
    expect(await rowsOf(device)).toEqual([{ id: hers.id, claimed: 0 }]);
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

    test("a viewer: focus ends on the control that's back", async () => {
      const { device, live } = await pressAndUndo("viewer", setting);
      // Anything else that renders meanwhile settles nothing: here a member's new name, synced in.
      await device.sync([fx.user({ id: ROSA.id, name: "Rosa Marquez" })]);
      await found(() => (CARETAKERS()?.textContent?.includes("Rosa Marquez") ? CARETAKERS() : null));
      await live.show(rows[0]);
      await found(gone);
      await live.show(rows[1]);
      await found(end);
      await focused(end);
    });

    test("the in-between rows never shown: focus is on the control still there", async () => {
      const { device, live } = await pressAndUndo("viewer", setting);
      await live.showLast(rows[1]);
      await device.settle();
      await focused(end);
    });
  });
});

describe("whose x", () => {
  test.each<GroupRole>(["viewer", "caretaker"])(
    "%s: none on themselves, put there by a writer, nor on another claimer",
    async (role) => {
      const hers = entryMember(VISIT.id, "driver", { userId: ROSA.id }, { claimed: 1 });
      const device = await open({ role, fixtures: [NEEDS_DRIVER, me({ claimed: 0 }), hers] });
      await found(CHIP);
      await found(() => CHIP(hers.id));
      expect(CARETAKERS()?.querySelector("button") ?? null).toBeNull();
      if (role === "viewer") {
        expect((await releaseRole(device.db, VISIT.id, "driver")).ok).toBe(false);
        expect((await unlinkMember(device.db, [hers.id])).ok).toBe(false);
      }
      expect(await rowsOf(device)).toHaveLength(2);
    },
  );

  test("a writer's own claim beside a row they were given, the need since unmarked: only the claim goes; put back, a row that was no claim is none", async () => {
    const claimed = entryMember(VISIT.id, "with", { userId: TEST_USER.id }, { claimed: 1 });
    const given = entryMember(VISIT.id, "going", { userId: TEST_USER.id });
    const device = await open({ fixtures: [claimed, given] });
    const chip = () =>
      CARETAKERS()?.querySelector<HTMLElement>("[data-people-role=going] [data-chip]") ?? null;
    await userEvent.click(await found(() => chip()?.querySelector("button")));
    await found(() => (chip()?.querySelector("button") ? null : chip()));
    expect(await rowsOf(device)).toEqual([{ id: given.id, claimed: 0 }]);

    // Put back, a row that was no claim is none.
    const row = {
      id: MINE,
      entry_id: VISIT.id,
      role: "driver",
      user_id: TEST_USER.id,
      name: null,
      claimed: null,
    };
    expect(await restoreMember(device.db, VISIT.id, [row])).toEqual({ ok: true });
    expect(await rowsOf(device)).toContainEqual({ id: MINE, claimed: 0 });
  });
});

describe("what's open", () => {
  test("a role whose only holder has left is open again, and can be taken; back, they hold it, and leaving while the page is open opens it", async () => {
    const hers = entryMember(VISIT.id, "driver", { userId: ROSA.id }, { claimed: 1 });
    // Rosa's row, without Rosa in the group.
    const device = await renderWithDevice({
      route: { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
      url: `/app/groups/${TEST_GROUP.id}/entries/${VISIT.id}`,
      role: "viewer",
      fixtures: [ROSA, VISIT, NEEDS_DRIVER, hers],
    });
    if (sectionToggle("needs")) await openSection("needs");
    await found(CLAIM);
    await device.sync([MEMBERS[1]!]);
    await waitUntil(() => !CLAIM(), "the role held");
    if (sectionToggle("caretakers")) await openSection("caretakers");
    await found(() => CHIP(hers.id));

    await device.unsync([MEMBERS[1]!]);
    await userEvent.click(await found(CLAIM));
    await found(X);
    expect(X(hers.id)).toBeNull();
    expect(await rowsOf(device)).toHaveLength(2);
  });

  test("a past event has no claim, and a viewer still gives back their own claim on it", async () => {
    const past = fx.event({ title: "Heart check", occurredAt: hoursAgo(5) });
    const link = entryMember(past.id, "with", { name: "Aunt May" });
    const mine = entryMember(past.id, "driver", { userId: TEST_USER.id }, { claimed: 1 });
    await open({ role: "viewer", fixtures: [past, entryNeed(past.id, "driver"), link, mine] }, past.id);
    await found(() => CARETAKERS()?.querySelector(`[data-chip="${link.id}"]`));
    expect(CLAIM()).toBeNull();
    (await found(() => X(mine.id))).click();
    await found(() => (CHIP(mine.id) ? null : CARETAKERS()));
    expect(CLAIM()).toBeNull();
  });
});

describe("the writes", () => {
  test("taking it twice at once is one row, giving back what's gone is fine; a role not needed, filled, or on an event that's gone is refused", async () => {
    const gone = fx.event({ occurredAt: hoursAgo(-24), deletedAt: hoursAgo(1) });
    const filled = fx.event({ occurredAt: hoursAgo(-24) });
    const typed = entryMember(filled.id, "driver", { name: "Aunt May" });
    const needs = [NEEDS_DRIVER, entryNeed(gone.id, "driver"), entryNeed(filled.id, "driver")];
    const device = await open({ role: "viewer", fixtures: [gone, filled, typed, needs] });
    for (const [id, role] of [
      [VISIT.id, "with"],
      [filled.id, "driver"],
      [gone.id, "driver"],
    ] as const)
      expect((await claimRole(device.db, id, role)).ok).toBe(false);
    expect(await queued(device)).toEqual([]);

    const both = await Promise.all([1, 2].map(() => claimRole(device.db, VISIT.id, "driver")));
    expect(both).toEqual([1, 2].map(() => ({ ok: true, id: MINE })));
    expect(await queued(device)).toEqual([PUT]);
    expect(await releaseRole(device.db, VISIT.id, "driver")).toEqual({ ok: true });
    expect(await releaseRole(device.db, VISIT.id, "driver")).toEqual({ ok: true });
  });

  test("a role a saved person has is refused, and taken once they're deleted", async () => {
    const device = await openDevice({
      fixtures: [MEMBERS, VISIT, NEEDS_DRIVER, DEE, entryMember(VISIT.id, "driver", { contactId: DEE.id })],
    });
    expect((await claimRole(device.db, VISIT.id, "driver")).ok).toBe(false);
    await device.db.powersync.execute("UPDATE provider SET deleted_at = ? WHERE id = ?", [
      hoursAgo(1),
      DEE.id,
    ]);
    expect(await claimRole(device.db, VISIT.id, "driver")).toEqual({ ok: true, id: MINE });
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

  test("open, compact or not: takes it", async () => {
    await renderInRouter(
      <div data-probe="">
        {[false, true].map((compact) => (
          <ClaimControl
            key={String(compact)}
            label="Driver"
            open
            compact={compact}
            mine={null}
            onClaim={onClaim}
            onRelease={onRelease}
          />
        ))}
      </div>,
    );
    onClaim.mockClear();
    const take = page.getByRole("button", { name: fill(claim.label, { role: "Driver" }), exact: true });
    for (const index of [0, 1]) {
      await userEvent.click(take.nth(index));
      expect(onClaim).toHaveBeenCalledTimes(index + 1);
      expect(controls()).toHaveLength(2);
    }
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
