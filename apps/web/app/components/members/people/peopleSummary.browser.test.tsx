import type { EntryMemberRole } from "@caretook/data/schema";
import type { MemberRow } from "~/lib/timeline/timeline.sync";
import type { Device } from "../../../../test/device";
import type { GroupRole } from "../../../../test/fixtures";

import { customRole, readEntryPeople } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { useState } from "react";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { toEntryMemberLink } from "~/lib/timeline/entryMembers.sync";
import { PeopleSummary } from "./PeopleSummary";
import { useEntryPeople } from "./useEntryPeople";
import { renderWithDevice } from "../../../../test/device";
import {
  entryMember,
  entryNeed,
  fx,
  groupRole,
  hoursAgo,
  series,
  seriesRole,
  TEST_GROUP,
  TEST_USER,
} from "../../../../test/fixtures";
import { found, waitUntil } from "../../../../test/found";

// The people of an event given to it as read (a list's row does), apart from
// the page that reads its own: what it shows, the claim and its Undo, and what
// is said once it has gone. The device is offline throughout. Every name is
// made up.

const MARK = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c61", name: "Mark Delgado" });
const MEMBERS = [MARK, fx.member({ userId: MARK.id })];
const VISIT = fx.event({ title: "Dialysis", occurredAt: hoursAgo(-24) });
const ENTRY = { id: VISIT.id, kind: "event", details: null, createdBy: TEST_USER.id };
const NEEDS_DRIVER = entryNeed(VISIT.id, "driver");
const MARK_GOING = entryMember(VISIT.id, "going", { userId: MARK.id }, { claimed: 1 });
const MINE = entryMemberId(VISIT.id, "driver", TEST_USER.id);
const ME = entryMember(VISIT.id, "driver", { userId: TEST_USER.id }, { claimed: 1 });
const MARK_DRIVER = entryMember(VISIT.id, "driver", { userId: MARK.id });

const { roles, need, remove, claim, person, add } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const YOU = fill(person.you, { name: TEST_USER.name });

const REGION = () => document.querySelector<HTMLElement>("[data-entry-people]");
const CLAIM = () => REGION()?.querySelector<HTMLElement>("[data-open-need=driver] [data-claim]") ?? null;
const X = () => REGION()?.querySelector<HTMLElement>(`[data-chip="${MINE}"] button`) ?? null;
const ROLE = (role: EntryMemberRole) => REGION()?.querySelector(`[data-people-role=${role}]`)?.textContent;
const focused = (el: () => Element | null) =>
  expect.poll(() => el() !== null && document.activeElement === el()).toBe(true);
const toastOf = (text: string) => page.getByRole("alertdialog", { name: fill(text, { role: roles.driver }) });
const undo = (text: string) => userEvent.click(toastOf(text).getByRole("button", { name: "Undo" }));
const rowsOf = (device: Device) =>
  device.query<{ id: string; claimed: number }>(
    "SELECT id, claimed FROM timeline_entry_member WHERE entry_id = ? ORDER BY id",
    [VISIT.id],
  );

const members = [
  { user_id: TEST_USER.id, name: TEST_USER.name, role: "viewer", image: null },
  { user_id: MARK.id, name: "Mark Delgado", role: "caretaker", image: null },
] satisfies MemberRow[];
/** Given rows, and nothing of them in the database. */
const show = (links: (typeof ME)[], needs: EntryMemberRole[] = []) => {
  const read = readEntryPeople({
    entry: ENTRY,
    links: links.map(({ row }) => toEntryMemberLink(row as Parameters<typeof toEntryMemberLink>[0])),
    needs: needs.map((role) => ({ role })),
    memberIds: new Set([TEST_USER.id, MARK.id]),
    canNeed: true,
  });
  return renderWithDevice({
    element: <PeopleSummary entryId={VISIT.id} read={read} members={members} />,
    url: `/app/groups/${TEST_GROUP.id}/planner`,
    role: "viewer",
  });
};

/** A list's row, whose filter can drop it. */
function Row() {
  const { read, members: live } = useEntryPeople(ENTRY, true);
  const [shown, setShown] = useState(true);
  return (
    <>
      <button type="button" data-drop="" onClick={() => setShown(false)}>
        Drop
      </button>
      {shown && <PeopleSummary entryId={ENTRY.id} read={read} members={live} compact />}
    </>
  );
}
const open = (fixtures: unknown[], role: GroupRole = "viewer") =>
  renderWithDevice({
    element: <Row />,
    url: `/app/groups/${TEST_GROUP.id}/planner`,
    role,
    fixtures: [MEMBERS, VISIT, fixtures] as never,
  });
const drop = async () => {
  (await found(() => document.querySelector<HTMLElement>("[data-drop]"))).click();
  await waitUntil(() => !REGION(), "the row gone");
};
/** Fail the next local write, the expected error kept out of the output. */
const failNextWrite = (device: Device) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const write = vi.spyOn(device.db.drizzle, "transaction").mockRejectedValueOnce(new Error("disk I/O error"));
  onTestFinished(() => {
    log.mockRestore();
    write.mockRestore();
  });
  return log;
};

describe("given read people", () => {
  test("names by role, and the open role with its control", async () => {
    await show([MARK_GOING], ["driver"]);
    await found(CLAIM);
    expect(ROLE("going")).toContain(roles.going);
    expect(ROLE("going")).toContain("Mark Delgado");
    const badge = REGION()?.querySelector("[data-open-need=driver]")?.firstElementChild;
    expect(badge?.textContent).toBe(fill(need.open, { role: roles.driver }));
    expect(CLAIM()?.getAttribute("aria-label")).toBe(fill(claim.label, { role: roles.driver }));
  });

  test("an x on my own claim only", async () => {
    await show([MARK_GOING, ME], ["driver"]);
    await found(X);
    expect(X()?.getAttribute("aria-label")).toBe(fill(remove.label, { name: YOU, role: roles.driver }));
    expect(REGION()?.querySelectorAll("button")).toHaveLength(1);
  });

  test("none where a writer put me on it", async () => {
    await show([{ ...ME, row: { ...ME.row, claimed: 0 } }], ["driver"]);
    await found(() => REGION()?.querySelector(`[data-chip="${MINE}"]`));
    expect(REGION()?.querySelector("button")).toBeNull();
  });

  test("nothing to show: nothing", async () => {
    const device = await show([]);
    await device.settle();
    expect(REGION()).toBeNull();
  });
});

describe("taking it and giving it back", () => {
  test.each<GroupRole>(["easy_helper", "caretaker"])("%s: each with Undo", async (role) => {
    const device = await open([NEEDS_DRIVER], role);
    await userEvent.click(await found(CLAIM));
    await focused(X);
    expect(await rowsOf(device)).toEqual([{ id: MINE, claimed: 1 }]);
    await undo(claim.claimed);
    await focused(CLAIM);
    expect(await rowsOf(device)).toEqual([]);

    await userEvent.click(await found(CLAIM));
    await focused(X);
    await userEvent.click(await found(X));
    await focused(CLAIM);
    expect(await rowsOf(device)).toEqual([]);
    await undo(claim.released);
    await focused(X);
    expect(await rowsOf(device)).toEqual([{ id: MINE, claimed: 1 }]);
  });

  test("a writer's own claim, not needed: taken off, and Undo restores it as claimed", async () => {
    const device = await open([ME], "caretaker");
    await userEvent.click(await found(X));
    await waitUntil(() => !X(), "the chip gone");
    await focused(REGION);
    const removed = page.getByRole("alertdialog", { name: fill(remove.removed, { name: YOU }) });
    await userEvent.click(removed.getByRole("button", { name: "Undo" }));
    await found(X);
    expect(await rowsOf(device)).toEqual([{ id: MINE, claimed: 1 }]);
  });
});

describe("a writer filling a need", () => {
  test("with someone another device put in it first: done, with no Undo, and their row stays", async () => {
    // Read before Mark's row came in from the other device: the need still shows open.
    const read = readEntryPeople({
      entry: ENTRY,
      links: [],
      needs: [{ role: "driver" }],
      memberIds: new Set([TEST_USER.id, MARK.id]),
      canNeed: true,
    });
    const device = await renderWithDevice({
      element: (
        <PeopleSummary
          entryId={VISIT.id}
          read={read}
          members={members}
          fill={{ ensureStored: () => Promise.resolve(true) }}
        />
      ),
      url: `/app/groups/${TEST_GROUP.id}/planner`,
      role: "caretaker",
      fixtures: [MEMBERS, VISIT, NEEDS_DRIVER, MARK_DRIVER] as never,
    });
    await userEvent.click(await found(() => REGION()?.querySelector<HTMLElement>("[data-fill-need]")));
    await userEvent.click(page.getByRole("option", { name: "Mark Delgado", exact: true }));
    const filled = await found(() => document.querySelector("[data-need-filled=driver]"));
    expect(filled.querySelector("[data-toast-action]")).toBeNull();
    expect(await rowsOf(device)).toEqual([{ id: MARK_DRIVER.row.id, claimed: 0 }]);
  });
});

describe("which visits, when a writer fills a need", () => {
  const WEEKLY = series({ title: "Dialysis" });
  const ON_SERIES = { ...VISIT, row: { ...VISIT.row, series_id: WEEKLY.id, series_day: "2026-11-20" } };
  const INTERPRETER = groupRole("Interpreter");
  const AS_INTERPRETER = customRole(INTERPRETER.id);
  const SCOPE = () => document.querySelector("dialog[open][data-need-scope=fill]");

  /** "Fill it" on `role`, with its picker open, on a visit of the series unless `alone`. */
  const openFill = async (role: "driver" | typeof AS_INTERPRETER, alone = false) => {
    const read = readEntryPeople({
      entry: ENTRY,
      links: [],
      needs: [{ role }],
      memberIds: new Set([TEST_USER.id, MARK.id]),
      canNeed: true,
    });
    const device = await renderWithDevice({
      element: (
        <PeopleSummary
          entryId={VISIT.id}
          read={read}
          members={members}
          roleNames={new Map([[INTERPRETER.id, "Interpreter"]])}
          fill={{ ensureStored: () => Promise.resolve(true) }}
          {...(!alone && {
            series: { seriesId: WEEKLY.id, needed: new Set([role]), holders: new Map<string, string>() },
          })}
        />
      ),
      url: `/app/groups/${TEST_GROUP.id}/planner`,
      role: "caretaker",
      fixtures: [
        MEMBERS,
        alone ? VISIT : [WEEKLY, ON_SERIES, seriesRole(WEEKLY.id, "driver")],
        INTERPRETER,
        entryNeed(VISIT.id, role),
      ] as never,
    });
    await userEvent.click(await found(() => REGION()?.querySelector<HTMLElement>("[data-fill-need]")));
    return device;
  };
  const pickMark = () => userEvent.click(page.getByRole("option", { name: "Mark Delgado", exact: true }));
  const onIt = (device: Device) =>
    device.query<{ role: string; user_id: string | null; name: string | null }>(
      "SELECT role, user_id, name FROM timeline_entry_member",
    );

  test("a member in a built-in role on a repeating event: asked, and nothing written until answered", async () => {
    const device = await openFill("driver");
    await pickMark();
    await found(SCOPE);
    expect(await onIt(device)).toEqual([]);
  });

  // The question waits for its answer before any write: a row there means it wasn't asked.
  test("a typed name: not asked", async () => {
    const device = await openFill("driver");
    await userEvent.keyboard("Ivo Marsh");
    await userEvent.click(
      page.getByRole("option", { name: fill(add.typed, { name: "Ivo Marsh" }), exact: true }),
    );
    await expect.poll(() => onIt(device)).toEqual([{ role: "driver", user_id: null, name: "Ivo Marsh" }]);
    expect(SCOPE()).toBeNull();
  });

  test("a group's own role: not asked", async () => {
    const device = await openFill(AS_INTERPRETER);
    await pickMark();
    await expect.poll(() => onIt(device)).toEqual([{ role: AS_INTERPRETER, user_id: MARK.id, name: null }]);
    expect(SCOPE()).toBeNull();
  });

  test("an event that doesn't repeat: not asked", async () => {
    const device = await openFill("driver", true);
    await pickMark();
    await expect.poll(() => onIt(device)).toEqual([{ role: "driver", user_id: MARK.id, name: null }]);
    expect(SCOPE()).toBeNull();
  });
});

describe("a write that fails", () => {
  test("refused with the region there: said in it, with no toast", async () => {
    const device = await open([NEEDS_DRIVER, ME]);
    await userEvent.click(await found(X));
    await found(CLAIM);
    await device.sync([MARK_DRIVER]);
    await waitUntil(() => !CLAIM(), "the role taken");
    await undo(claim.released);
    const alert = await found(() => REGION()?.querySelector("[role=alert]"));
    await device.settle();
    expect(page.getByRole("alertdialog", { name: alert.textContent.trim(), exact: true }).query()).toBeNull();
  });

  test("claimRole refused while the region is gone: said in a toast", async () => {
    const device = await open([NEEDS_DRIVER, ME]);
    await userEvent.click(await found(X));
    await found(CLAIM);
    await expect.element(toastOf(claim.released)).toBeVisible();
    await device.sync([MARK_DRIVER]);
    await drop();
    await undo(claim.released);
    await expect
      .element(page.getByRole("alertdialog", { name: "Someone else already has this" }))
      .toBeVisible();
    expect(await rowsOf(device)).toEqual([{ id: MARK_DRIVER.id, claimed: 0 }]);
  });

  test("thrown: caught, logged and said in the region", async () => {
    const device = await open([NEEDS_DRIVER]);
    await found(CLAIM);
    const log = failNextWrite(device);
    await userEvent.click(await found(CLAIM));
    const alert = await found(() => REGION()?.querySelector("[role=alert]"));
    expect(alert.textContent).toContain(claim.failed);
    expect(log).toHaveBeenCalled();
    expect(CLAIM()).not.toBeNull();
    expect(await rowsOf(device)).toEqual([]);
    expect(toastOf(claim.claimed).query()).toBeNull();
  });

  test("thrown while the region is gone: said in a toast", async () => {
    const device = await open([NEEDS_DRIVER, ME]);
    await userEvent.click(await found(X));
    await found(CLAIM);
    await drop();
    const log = failNextWrite(device);
    await undo(claim.released);
    await expect.element(page.getByRole("alertdialog", { name: claim.failed })).toBeVisible();
    expect(log).toHaveBeenCalled();
    expect(await rowsOf(device)).toEqual([]);
  });
});
