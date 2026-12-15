import type { DeviceRoute } from "../../../../../test/device";

import { PowerSyncDatabase } from "@powersync/web";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as todoRoute from "./route";
import * as todosRoute from "../todos/route";
import { renderWithDevice } from "../../../../../test/device";
import { at, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../../../test/fixtures";
import { waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { forbidden, myGroupsQuery } from "~/lib/timeline/timeline.sync";
import { todoQuery } from "~/lib/todos/todos.sync";
import { addDays, localDate } from "@caretook/data/domain";

// The todo page after its own Delete or skip: it leaves for the list when
// the write lands, whichever of the row and the answer comes first; one
// refused or thrown leaves the page open, and a later delete by someone
// else then reads as theirs.

const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: todosRoute },
  { path: `${BASE}/:todoId`, module: todoRoute },
];
const LIST = `/app/groups/${TEST_GROUP.id}/todos`;
const today = localDate(new Date(), TEST_TIME_ZONE);

const PLAIN = todo({
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fc001",
  title: "Fax the form",
  dueOn: addDays(today, 1),
  assigneeId: TEST_USER.id,
});
const REPEATING_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fc002";
const REPEATING = todo({
  id: REPEATING_ID,
  title: "Put the bins out",
  dueOn: today,
  assigneeId: TEST_USER.id,
  repeatRule: "FREQ=DAILY;INTERVAL=1",
  repeatStartsOn: today,
  repeatId: REPEATING_ID,
});

type Way = { name: string; fixture: typeof PLAIN; title: string; choice?: string };
const WAYS: Way[] = [
  { name: "Delete", fixture: PLAIN, title: "Fax the form" },
  { name: "skip", fixture: REPEATING, title: "Put the bins out", choice: "[data-repeat-skip]" },
  {
    name: "Delete and stop repeating",
    fixture: REPEATING,
    title: "Put the bins out",
    choice: "[data-repeat-stop]",
  },
];

const open = (way: Way) =>
  renderWithDevice({ route: ROUTES, url: `${LIST}/${way.fixture.id}`, fixtures: [PLAIN, REPEATING] });
type Device = Awaited<ReturnType<typeof open>>;

const act = async ({ title, choice }: Way) => {
  await userEvent.click(page.getByRole("button", { name: `Actions for ${title}` }));
  await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
  if (!choice) return;
  await userEvent.click(getByCss(`dialog[open] ${choice}`));
  await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
};

/** A promise the test opens when it chooses. */
const gate = () => {
  let resolve = () => {};
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
};

/** The write's next check of the member's groups finds none (once `until` opens): the write is refused. */
const refuseNext = (device: Device, until?: Promise<void>) => {
  const { powersync } = device.db;
  const getAll = powersync.getAll.bind(powersync);
  const { sql } = myGroupsQuery(device.db.userId);
  let left = 1;
  vi.spyOn(powersync, "getAll").mockImplementation(async <T,>(query: string, params?: unknown[]) => {
    if (query !== sql || left-- <= 0) return getAll<T>(query, params);
    await until;
    return [];
  });
};

const throwNext = (device: Device) =>
  void vi.spyOn(device.db.drizzle, "transaction").mockRejectedValueOnce(new Error("disk I/O error"));

/** The next transaction waits for `before` to start, and for `after` to answer once it's written. */
const holdNext = (device: Device, { before, after }: { before?: Promise<void>; after?: Promise<void> }) => {
  const { drizzle } = device.db;
  const transaction = drizzle.transaction.bind(drizzle);
  let begun = false;
  vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (...args) => {
    begun = true;
    await before;
    const result = await transaction(...args);
    await after;
    return result;
  });
  return { begun: () => begun };
};

const FAILURES = [
  { how: "refused", fail: (device: Device) => refuseNext(device) },
  { how: "thrown", fail: throwNext },
];
const [DELETE, SKIP, STOP] = WAYS as [Way, Way, Way];
const [REFUSED, THROWN] = FAILURES as [(typeof FAILURES)[number], (typeof FAILURES)[number]];
// Both failures for the plain delete; the repeating ways each add one of them.
const CASES = [
  { way: DELETE, failure: REFUSED },
  { way: DELETE, failure: THROWN },
  { way: SKIP, failure: REFUSED },
  { way: STOP, failure: THROWN },
].map(({ way, failure }) => ({ ...way, ...failure, way }));

const ERROR = () => page.getByRole("alert");
const deletedAt = async (device: Device, way: Way) =>
  (
    await device.query<{ deleted_at: string | null }>("SELECT deleted_at FROM todo WHERE id = ?", [
      way.fixture.id,
    ])
  )[0]?.deleted_at;

/** The write failed: the page stays, with its message, and nothing changed. */
const stayed = async (device: Device, way: Way) => {
  await expect.element(ERROR()).toBeVisible();
  await device.settle();
  expect(device.location()).toBe(`${LIST}/${way.fixture.id}`);
  expect(await deletedAt(device, way)).toBeNull();
  expect(await device.queued()).toEqual([]);
};

const leftForList = async (device: Device, way: Way) => {
  await expect.poll(() => device.location()).toBe(LIST);
  expect(await deletedAt(device, way)).toBeTruthy();
};

beforeEach(() => {
  // The menu logs what it caught; keep the expected error out of the output.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

describe("a failed delete on the todo page", () => {
  // Whoever deleted it, the page reads the same: the plain delete's two failures stand for every way.
  test.each(CASES.slice(0, 2))(
    "$name $how, then deleted by someone else: the page says so",
    async ({ way, fail }) => {
      const device = await open(way);
      fail(device);
      await act(way);
      await stayed(device, way);

      await device.sync({ ...way.fixture, row: { ...way.fixture.row, deleted_at: at() } });
      await expect.element(getByCss("[data-todo-deleted]")).toBeVisible();
      await device.settle();
      expect(device.location()).toBe(`${LIST}/${way.fixture.id}`);
    },
  );

  test.each(CASES)("$name $how, then tried again: the page leaves for the list", async ({ way, fail }) => {
    const device = await open(way);
    fail(device);
    await act(way);
    await stayed(device, way);

    await act(way);
    await leftForList(device, way);
  });

  test("a refusal says why", async () => {
    const [way] = WAYS as [Way];
    const device = await open(way);
    refuseNext(device);
    await act(way);
    await expect.element(ERROR()).toHaveTextContent(forbidden.ok ? "" : forbidden.error);
  });

  test("the first of two refused with the second in flight: the second still leaves for the list", async () => {
    const [way] = WAYS as [Way];
    const device = await open(way);
    const refusal = gate();
    const write = gate();
    refuseNext(device, refusal.promise);
    await act(way);
    const second = holdNext(device, { before: write.promise });
    await act(way);
    await waitUntil(second.begun, "the second write");
    refusal.resolve();
    await expect.element(ERROR()).toBeVisible();
    write.resolve();
    await leftForList(device, way);
  });
});

describe("a delete in flight on the todo page", () => {
  const IN_FLIGHT = [DELETE, SKIP];
  test.each(IN_FLIGHT)("$name: the row first, the answer after: leaves for the list", async (way) => {
    const device = await open(way);
    const answer = gate();
    holdNext(device, { after: answer.promise });
    await act(way);
    await leftForList(device, way);
    answer.resolve();
    await device.settle();
    expect(device.location()).toBe(LIST);
  });

  test.each(IN_FLIGHT)("$name: the answer first, the row after: leaves for the list", async (way) => {
    // Hold the live row's results from the screen.
    type Handler = { onResult: (result: unknown) => void };
    type Watch = (
      this: unknown,
      sql: string,
      params: unknown[],
      handler: Handler,
      ...rest: unknown[]
    ) => unknown;
    const row = todoQuery(way.fixture.id);
    const proto = PowerSyncDatabase.prototype as unknown as { watch: Watch };
    const watch = proto.watch;
    let holding = false;
    const held: (() => void)[] = [];
    vi.spyOn(proto, "watch").mockImplementation(function (this: unknown, sql, params, handler, ...rest) {
      const isRow = sql === row.sql && params[0] === row.params[0];
      const onResult = (result: unknown) =>
        isRow && holding ? void held.push(() => handler.onResult(result)) : handler.onResult(result);
      return watch.call(this, sql, params, { ...handler, onResult }, ...rest);
    });
    const device = await open(way);
    holding = true;
    await act(way);
    await waitUntil(() => held.length > 0, "the live row's result");
    await expect.poll(() => deletedAt(device, way)).toBeTruthy();
    await device.settle();
    expect(device.location()).toBe(`${LIST}/${way.fixture.id}`);

    holding = false;
    for (const hand of held) hand();
    await leftForList(device, way);
  });
});
