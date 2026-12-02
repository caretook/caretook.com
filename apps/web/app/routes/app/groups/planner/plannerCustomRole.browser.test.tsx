import type { EntryMemberRole } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";

import { customRole } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { entryMember, entryNeed, fx, groupRole, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { recordReads } from "../../../../../test/reads";
import { CARDIOLOGY, itemEl, laTime, NOW, openPlanner, PLANNER_URL, SAM, THERAPY } from "./plannerWorld";

// A group's own role on the Planner's rows: the people in it and its open
// need by its name, one read of the group's roles for the whole list, and a
// viewer taking it and giving it back. The device is offline throughout.
// Every name is made up.

const INTERPRETER = groupRole("Interpreter");
const ROLE = customRole(INTERPRETER.row.id);
// Built-ins alone are typed on a fixture's row.
const AS_ROW = ROLE as string as EntryMemberRole;

const { need, remove, claim, person } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const YOU = fill(person.you, { name: TEST_USER.name });
const NAMED = { role: "Interpreter" };

const NEEDED = entryNeed(CARDIOLOGY.id, AS_ROW);
const SAMS = entryMember(THERAPY.id, AS_ROW, { userId: SAM.id });
const MINE = entryMemberId(CARDIOLOGY.id, ROLE, TEST_USER.id);

const REGION = (id: string = CARDIOLOGY.id) => itemEl(id)?.querySelector("[data-entry-people]") ?? null;
const OPEN = (id?: string) => REGION(id)?.querySelector<HTMLElement>(`[data-open-need="${ROLE}"]`) ?? null;
const CLAIM = (id?: string) => OPEN(id)?.querySelector<HTMLElement>("[data-claim]") ?? null;
const X = () => REGION()?.querySelector<HTMLElement>(`[data-chip="${MINE}"] button`) ?? null;
const toastOf = (text: string) => page.getByRole("alertdialog", { name: fill(text, NAMED) });
const undo = (text: string) => userEvent.click(toastOf(text).getByRole("button", { name: "Undo" }));
const rowsOn = (device: Device) =>
  device.query<{ id: string; claimed: number }>(
    "SELECT id, claimed FROM timeline_entry_member WHERE entry_id = ? ORDER BY id",
    [CARDIOLOGY.id],
  );

beforeEach(() => fixClock(NOW));
afterEach(() => vi.useRealTimers());

test("a person in it and its open need read its name", async () => {
  await openPlanner({ role: "viewer", extra: [INTERPRETER, NEEDED, SAMS] });
  const button = await found(CLAIM);
  expect(OPEN()?.firstElementChild?.textContent).toBe(fill(need.open, NAMED));
  expect(button.getAttribute("aria-label")).toBe(fill(claim.label, NAMED));
  const held = await found(() => REGION(THERAPY.id)?.querySelector(`[data-people-role="${ROLE}"]`));
  expect(held.textContent).toContain("Interpreter");
  expect(held.textContent).toContain("Sam Okafor");
});

test("a viewer takes it and gives it back on the row, with Undo both ways", async () => {
  const device = await openPlanner({ role: "viewer", extra: [INTERPRETER, NEEDED] });
  await userEvent.click(await found(CLAIM));
  await found(X);
  expect(OPEN()).toBeNull();
  expect(X()?.getAttribute("aria-label")).toBe(fill(remove.label, { name: YOU, ...NAMED }));
  expect(await rowsOn(device)).toEqual([{ id: MINE, claimed: 1 }]);
  await undo(claim.claimed);
  await found(CLAIM);
  expect(await rowsOn(device)).toEqual([]);

  await userEvent.click(await found(CLAIM));
  await userEvent.click(await found(X));
  await found(CLAIM);
  expect(await rowsOn(device)).toEqual([]);
  await undo(claim.released);
  await found(X);
  expect(await rowsOn(device)).toEqual([{ id: MINE, claimed: 1 }]);
  expect(device.location()).toBe(PLANNER_URL);
});

test.each([
  ["one row", 1],
  ["many", 20],
])("%s: one read of the group's roles", async (_, count) => {
  const visits = Array.from({ length: count }, (_, i) =>
    fx.event({ title: `Visit ${i}`, occurredAt: laTime(4 + i, 9) }),
  );
  const reads = recordReads("FROM group_role ");
  await openPlanner({
    role: "viewer",
    extra: [INTERPRETER, ...visits.flatMap((visit) => [visit, entryNeed(visit.id, AS_ROW)])],
  });
  await waitUntil(
    () => document.querySelectorAll(`[data-open-need="${ROLE}"] [data-claim]`).length === count,
    "every row's claim",
  );
  // The loader's read and the live answers are all of one statement.
  expect(new Set(reads.map(({ sql, params }) => JSON.stringify([sql, params]))).size).toBe(1);
  expect(reads.every(({ ids }) => ids.length === 1 && ids[0] === INTERPRETER.row.id)).toBe(true);
});
