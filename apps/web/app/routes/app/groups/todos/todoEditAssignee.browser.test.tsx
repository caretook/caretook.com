import type { DeviceRoute } from "../../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as editSheet from "./edit/route";
import * as newSheet from "./new/route";
import * as todosRoute from "./route";
import { renderWithDevice } from "../../../../../test/device";
import { fx, todo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// The edit sheet writes the assignee only when it was changed there: one
// that syncs in while the sheet is open (someone takes the todo, or lets it
// go) is kept by a Save of anything else.

const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: todosRoute,
    children: [
      { path: `${BASE}/new`, module: newSheet },
      { path: `${BASE}/:todoId/edit`, module: editSheet },
    ],
  },
];
const LIST = `/app/groups/${TEST_GROUP.id}/todos`;

const ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9a01";
const SAM = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9a02", name: "Sam Okafor" });
const JUDY = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9a03", name: "Judy Vance" });

type Assignee = { assigneeId?: string | null; assigneeName?: string | null };
const row = (assignee: Assignee) => todo({ id: ID, title: "Call the pharmacy", ...assignee });

const openAt = (url: string, assignee: Assignee = {}) =>
  renderWithDevice({ route: ROUTES, url, role: "owner", fixtures: [SAM, JUDY, row(assignee)] });
type Device = Awaited<ReturnType<typeof openAt>>;

const edit = async (assignee: Assignee) => {
  const device = await openAt(`${LIST}/${ID}/edit`, assignee);
  await expect.element(dialog()).toBeInTheDocument();
  return device;
};
const dialog = () => page.getByRole("dialog", { name: "Edit todo" });

/** Another device's change of the assignee arriving while the sheet is open. */
const meanwhile = async (device: Device, assignee: Assignee) => {
  await device.sync([row(assignee)]);
  await device.settle();
};
const clear = () => userEvent.click(dialog().getByRole("button", { name: "Clear the assignee" }));
const choose = async (name: string) => {
  await userEvent.click(page.getByRole("combobox", { name: "Assign to" }));
  await userEvent.click(page.getByRole("option", { name }));
};
const retitle = () => userEvent.fill(dialog().getByRole("textbox", { name: "Todo" }), "Call the clinic");

const save = async () => {
  await userEvent.click(dialog().getByRole("button", { name: "Save" }));
  await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
};

const assigneeOf = async (device: Device, id = ID) =>
  (
    await device.query<{ assignee_id: string | null; assignee_name: string | null }>(
      "SELECT assignee_id, assignee_name FROM todo WHERE id = ?",
      [id],
    )
  )[0];
const patches = async (device: Device) =>
  (await device.queued()).map(({ op, type, data }) => ({ op, type, data: data ?? {} }));
/** The one queued PATCH is the title's, and names no assignee column. */
const expectOnlyTitle = async (device: Device) => {
  const [patch, ...rest] = await patches(device);
  expect(rest).toEqual([]);
  expect(patch).toMatchObject({ op: "PATCH", type: "todo", data: { title: "Call the clinic" } });
  expect(patch?.data).not.toHaveProperty("assignee_id");
  expect(patch?.data).not.toHaveProperty("assignee_name");
};

describe("a title saved while the assignee changes elsewhere", () => {
  const JUDYS = { assigneeId: JUDY.id };
  const NOBODYS = {};
  const AUNTS = { assigneeName: "Aunt May" };
  test.each([
    { what: "taken", from: NOBODYS, to: JUDYS },
    { what: "cleared", from: JUDYS, to: NOBODYS },
    { what: "given to someone else", from: { assigneeId: SAM.id }, to: JUDYS },
    { what: "taken over from a typed name", from: AUNTS, to: JUDYS },
    { what: "a typed name cleared", from: AUNTS, to: NOBODYS },
  ])("$what: it stays, and the upload names no assignee", async ({ from, to }) => {
    const device = await edit(from);
    await meanwhile(device, to);
    await retitle();
    await save();
    expect(await assigneeOf(device)).toEqual({
      assignee_id: (to as Assignee).assigneeId ?? null,
      assignee_name: (to as Assignee).assigneeName ?? null,
    });
    await expectOnlyTitle(device);
  });

  test("a choice put back to the one it opened with is no change", async () => {
    const device = await edit({ assigneeId: SAM.id });
    await clear();
    await choose("Sam Okafor");
    await meanwhile(device, JUDYS);
    await retitle();
    await save();
    expect(await assigneeOf(device)).toEqual({ assignee_id: JUDY.id, assignee_name: null });
    await expectOnlyTitle(device);
  });
});

describe("the assignee changed in the sheet", () => {
  test("is written, over one that arrived meanwhile", async () => {
    const device = await edit({});
    await meanwhile(device, { assigneeName: "Aunt May" });
    await choose("Sam Okafor");
    await save();
    expect(await assigneeOf(device)).toEqual({ assignee_id: SAM.id, assignee_name: null });
    expect(await patches(device)).toMatchObject([
      { op: "PATCH", type: "todo", data: { assignee_id: SAM.id, assignee_name: null } },
    ]);
  });

  test.each([{ from: { assigneeId: SAM.id } }, { from: { assigneeName: "Aunt May" } }])(
    "cleared, it's nobody's again: $from",
    async ({ from }) => {
      const device = await edit(from);
      await clear();
      await save();
      expect(await assigneeOf(device)).toEqual({ assignee_id: null, assignee_name: null });
      const [patch] = await patches(device);
      expect(patch).toMatchObject({ op: "PATCH", type: "todo" });
      expect(patch?.data).toHaveProperty("assigneeId" in from ? "assignee_id" : "assignee_name", null);
    },
  );

  test("cleared and not saved, leaving asks first", async () => {
    const device = await edit({ assigneeId: SAM.id });
    await clear();
    await userEvent.click(dialog().getByRole("button", { name: "Close" }));
    await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
    expect(await patches(device)).toEqual([]);
  });
});

describe("a new todo", () => {
  test.each([
    { who: "nobody", pick: null, id: null },
    { who: "me", pick: `${TEST_USER.name} (you)`, id: TEST_USER.id },
  ])("for $who is written as such", async ({ pick, id }) => {
    const device = await openAt(`${LIST}/new`);
    const sheet = page.getByRole("dialog", { name: "Add a todo" });
    await userEvent.fill(sheet.getByRole("textbox", { name: "Todo" }), "Water the plants");
    if (pick) await choose(pick);
    await userEvent.click(sheet.getByRole("button", { name: "Add todo" }));
    await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
    const [made] = await device.query<{ id: string }>("SELECT id FROM todo WHERE title = 'Water the plants'");
    expect(await assigneeOf(device, made?.id)).toEqual({ assignee_id: id, assignee_name: null });
  });
});
