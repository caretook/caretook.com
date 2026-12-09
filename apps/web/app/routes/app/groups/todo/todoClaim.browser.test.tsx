import type { Device } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { TODO_CLAIM_METADATA, TODO_RELEASE_METADATA } from "@caretook/data/domain";
import { entryMembers as words, todos as todoWords } from "@caretook/data/i18n";
import { PowerSyncDatabase } from "@powersync/web";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { todoQuery } from "~/lib/todos/todos.sync";
import * as todoRoute from "./route";
import { storedDatabases } from "../../../../../test/database";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, todo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";

// Taking a todo, and giving it back, beside Assigned to on its page: who may,
// what's queued, Undo both ways, and where focus goes. The device is offline
// throughout. Every name is made up.

const ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f8b01";
const JUDY_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f8b02";
const JUDY = fx.person({ id: JUDY_ID, name: "Judy Marsh", role: "caretaker" });
const TITLE = "Pick up the groceries";

type Values = NonNullable<Parameters<typeof todo>[0]>;
const it = (v: Values = {}) => todo({ id: ID, title: TITLE, ...v });
const mine: Values = { assigneeId: TEST_USER.id, claimed: 1 };
const judys: Values = { assigneeId: JUDY_ID, claimed: 1 };

// In IndexedDB: in memory, "Undo once it's done" finds focus on the todo's Reopen, not by who has it.
// Where focus lands after a claim's Undo depends on whether its write answers before the toast hands
// focus back (`useClaimMoves`), an app race filed in the backlog.
storedDatabases();

const open = (v: Values = {}, role: GroupRole = "viewer") =>
  renderWithDevice({
    route: { path: "/app/groups/:groupId/todos/:todoId", module: todoRoute },
    url: `/app/groups/${TEST_GROUP.id}/todos/${ID}`,
    role,
    fixtures: [JUDY, it(v)],
  });

const { claim, remove } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const REGION = () => document.querySelector<HTMLElement>("[data-todo-assignee] [data-todo-claim]");
const CLAIM = () => REGION()?.querySelector<HTMLElement>("[data-claim]") ?? null;
const CHIP = () => REGION()?.querySelector<HTMLElement>("[data-chip]") ?? null;
const X = () => CHIP()?.querySelector("button") ?? null;
const ERROR = () => REGION()?.querySelector("[role=alert]") ?? null;
const DONE = () => document.querySelector<HTMLElement>("[data-todo-complete]");
const claimButton = () => page.getByRole("button", { name: fill(claim.label, { role: TITLE }), exact: true });
const focused = (el: () => Element | null) =>
  expect.poll(() => el() !== null && document.activeElement === el()).toBe(true);
const toastOf = (text: string) => page.getByRole("alertdialog", { name: fill(text, { role: TITLE }) });
const undo = (text: string) => userEvent.click(toastOf(text).getByRole("button", { name: "Undo" }));
const rowOf = async (device: Device) =>
  (
    await device.query<{ assignee_id: string | null; claimed: number }>(
      "SELECT assignee_id, claimed FROM todo WHERE id = ?",
      [ID],
    )
  )[0];
const TAKEN = { assignee_id: TEST_USER.id, claimed: 1 };
const FREE = { assignee_id: null, claimed: 0 };
/** What's queued for the todo: each write's flag. */
const queued = async (device: Device) =>
  ((await device.db.powersync.getCrudBatch(100))?.crud ?? [])
    .filter((op) => op.table === "todo")
    .map((op) => `${op.op} ${op.metadata ?? ""}`.trim());
const TAKE = `PATCH ${TODO_CLAIM_METADATA}`;
const GIVE = `PATCH ${TODO_RELEASE_METADATA}`;
const ROLES: GroupRole[] = ["viewer", "easy_viewer", "easy_helper", "caretaker"];

describe("taking it and giving it back", () => {
  test.each(ROLES)(
    "%s: their chip with an x and the tick, the x opens it again, Undo of each does the other",
    async (role) => {
      const device = await open({}, role);
      await found(CLAIM);
      expect(!!DONE()).toBe(role === "caretaker");
      await userEvent.click(claimButton());
      const x = await found(X);
      const name = CHIP()?.querySelector(":scope > span:last-of-type")?.textContent ?? "";
      expect(x.getAttribute("aria-label")).toBe(fill(remove.label, { name, role: TITLE }));
      expect(CLAIM()).toBeNull();
      expect(await rowOf(device)).toEqual(TAKEN);
      expect(await queued(device)).toEqual([TAKE]);
      await found(DONE);
      await expect.element(toastOf(claim.claimed)).toBeVisible();

      // Undo of the claim gives it back.
      await undo(claim.claimed);
      await found(CLAIM);
      expect(await rowOf(device)).toEqual(FREE);
      await focused(CLAIM);

      await userEvent.click(claimButton());
      await userEvent.click(await found(X));
      await found(CLAIM);
      expect(CHIP()).toBeNull();
      expect(await rowOf(device)).toEqual(FREE);
      expect(await queued(device)).toEqual([TAKE, GIVE, TAKE, GIVE]);
      await expect.poll(() => !!DONE()).toBe(role === "caretaker");
      await expect.element(toastOf(claim.released)).toBeVisible();

      // Undo of the release takes it again.
      await undo(claim.released);
      await found(X);
      expect(await rowOf(device)).toEqual(TAKEN);
      expect(await queued(device)).toEqual([TAKE, GIVE, TAKE, GIVE, TAKE]);
      await focused(X);
    },
  );
});

describe("what has no control", () => {
  const done: Values = { doneAt: hoursAgo(1), doneBy: JUDY_ID };
  const CASES: [string, Values][] = [
    ["a done one nobody has", done],
    ["a done one I took", { ...mine, ...done }],
    ["a typed name's", { assigneeName: "Aunt May" }],
    ["another member's claim", judys],
    ["one a writer gave me", { assigneeId: TEST_USER.id, claimed: 0 }],
  ];
  describe.each<GroupRole>(["viewer", "caretaker"])("%s", (role) => {
    test.each(CASES)("%s", async (_, v) => {
      await open(v, role);
      const region = await found(REGION);
      expect(region.querySelector("button")).toBeNull();
      expect(region.textContent?.length).toBeGreaterThan(0);
    });
  });
});

describe("focus", () => {
  test("by keyboard, it stays in place", async () => {
    await open({}, "caretaker");
    (await found(CLAIM)).focus();
    await userEvent.keyboard("{Enter}");
    await focused(X);
    await userEvent.keyboard(" ");
    await focused(CLAIM);
    await userEvent.keyboard(" ");
    await focused(X);
  });

  test("moved elsewhere meanwhile, it stays there", async () => {
    const device = await open();
    const control = await found(CLAIM);
    const back = await found(() => document.querySelector<HTMLElement>("main a[href]"));
    control.click();
    back.focus();
    await found(X);
    await device.settle();
    expect(document.activeElement === back).toBe(true);
  });

  test("Undo once it's done changes nothing, and focus stays by who has it", async () => {
    const device = await open();
    await userEvent.click(claimButton());
    await userEvent.click(await found(DONE));
    await waitUntil(() => REGION() && !CHIP() && !CLAIM(), "the done todo shown");
    await undo(claim.claimed);
    await focused(REGION);
    expect(await rowOf(device)).toEqual(TAKEN);
    expect(ERROR()).toBeNull();
  });
});

/** The todo's live rows, held back from the screen from `hold()` on, in order. */
const holdRows = () => {
  const { sql: heldSql } = todoQuery(ID);
  type Answer = { rows?: { _array?: { claimed: number }[] } };
  type Handler = { onResult: (a: Answer) => void };
  type Watch = (sql: string, params: unknown[], handler: Handler, o: unknown) => unknown;
  const proto = PowerSyncDatabase.prototype as unknown as { watch: Watch };
  const real = proto.watch;
  let holding = false;
  const held: { claimed: number | undefined; pass: () => void }[] = [];
  const spy = vi.spyOn(proto, "watch").mockImplementation(function (this: unknown, sql, params, handler, o) {
    if (sql !== heldSql) return real.call(this, sql, params, handler, o);
    const onResult = (answer: Answer) => {
      const pass = () => handler.onResult(answer);
      if (holding) held.push({ claimed: answer.rows?._array?.[0]?.claimed, pass });
      else pass();
    };
    return real.call(this, sql, params, { ...handler, onResult }, o);
  });
  onTestFinished(() => spy.mockRestore());
  const reached = (claimed: number) =>
    waitUntil(() => held.some((a) => a.claimed === claimed), `claimed ${claimed} held`);
  return {
    hold: () => void (holding = true),
    reached,
    show: async (claimed: number) => {
      await reached(claimed);
      for (const { pass } of held.splice(0, held.findIndex((a) => a.claimed === claimed) + 1)) pass();
    },
  };
};

test.each([
  { what: "claim", from: {}, press: CLAIM, message: claim.claimed, between: X, rows: [1, 0] as const },
  { what: "release", from: mine, press: X, message: claim.released, between: CLAIM, rows: [0, 1] as const },
])("a $what Undone before it shows: focus ends on the control that's back", async (setting) => {
  const { from, press, message, between, rows } = setting;
  const live = holdRows();
  await open(from);
  const control = await found(press);
  live.hold();
  await userEvent.click(control);
  await live.reached(rows[0]);
  await undo(message);
  await live.reached(rows[1]);
  await live.show(rows[0]);
  await found(between);
  await live.show(rows[1]);
  await found(press);
  await focused(press);
});

describe("a refused write shows its error", () => {
  test("taking one someone else took, its rows not shown yet", async () => {
    const live = holdRows();
    const device = await open();
    const control = await found(CLAIM);
    live.hold();
    await device.db.powersync.execute("UPDATE todo SET assignee_id = ?, claimed = 1 WHERE id = ?", [
      JUDY_ID,
      ID,
    ]);
    await userEvent.click(control);
    await found(ERROR);
    expect(await rowOf(device)).toEqual({ assignee_id: JUDY_ID, claimed: 1 });
    await expect.element(toastOf(claim.claimed)).not.toBeInTheDocument();
  });

  test("Undo of a release, taken by someone else since", async () => {
    const device = await open(mine);
    await userEvent.click(await found(X));
    await found(CLAIM);
    await device.sync([it(judys)]);
    await waitUntil(() => !CLAIM(), "hers");
    await undo(claim.released);
    await found(ERROR);
    expect(await rowOf(device)).toEqual({ assignee_id: JUDY_ID, claimed: 1 });
  });

  test("giving back what a writer has given me since", async () => {
    const device = await open(mine);
    const x = await found(X);
    await device.db.powersync.execute("UPDATE todo SET claimed = 0 WHERE id = ?", [ID]);
    x.click();
    await found(ERROR);
    await waitUntil(() => !CHIP(), "no x");
    expect(await rowOf(device)).toEqual({ assignee_id: TEST_USER.id, claimed: 0 });
  });

  test("one that fails to store", async () => {
    const device = await open();
    const failing = vi.spyOn(device.db.drizzle, "transaction").mockRejectedValue(new Error("Disk full"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    onTestFinished(() => {
      failing.mockRestore();
      logged.mockRestore();
    });
    await userEvent.click(claimButton());
    await expect.poll(() => ERROR()?.textContent).toContain(todoWords.text.writeFailed);
    expect(CLAIM()).not.toBeNull();
    expect(await rowOf(device)).toMatchObject({ assignee_id: null });
  });
});
