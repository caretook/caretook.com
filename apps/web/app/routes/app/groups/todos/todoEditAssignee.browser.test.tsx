import type { DeviceRoute } from "../../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as editSheet from "./edit/route";
import * as todosRoute from "./route";
import { updateTodo } from "~/lib/todos/todos.sync";
import { renderWithDevice } from "../../../../../test/device";
import { fx, todo, TEST_GROUP } from "../../../../../test/fixtures";

// The edit sheet writes the assignee only when it was changed there: one
// that syncs in while the sheet is open (someone takes the todo, or lets it
// go) is kept by a Save of anything else.

const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: todosRoute,
    children: [{ path: `${BASE}/:todoId/edit`, module: editSheet }],
  },
];
const LIST = `/app/groups/${TEST_GROUP.id}/todos`;

const ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9a01";
const SAM = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9a02", name: "Sam Okafor" });
const JUDY = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9a03", name: "Judy Vance" });

type Assignee = { assigneeId?: string | null; assigneeName?: string | null; contactId?: string | null };
const row = (assignee: Assignee) => todo({ id: ID, title: "Call the pharmacy", ...assignee });

type Device = Awaited<ReturnType<typeof renderWithDevice>>;

const edit = async (assignee: Assignee, people: ReturnType<typeof fx.provider>[] = []) => {
  const device = await renderWithDevice({
    route: ROUTES,
    url: `${LIST}/${ID}/edit`,
    role: "owner",
    fixtures: [SAM, JUDY, people, row(assignee)],
  });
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
  await userEvent.click(page.getByRole("option", { name: new RegExp(`^${name}`) }));
};
const retitle = () => userEvent.fill(dialog().getByRole("textbox", { name: "Todo" }), "Call the clinic");

const save = async () => {
  await userEvent.click(dialog().getByRole("button", { name: "Save" }));
  await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull();
};

/** The last save's Undo: an earlier toast still fading out has one too, until it's gone. */
const undo = async () => {
  await expect.poll(() => document.querySelectorAll("[data-toast][data-exiting]").length).toBe(0);
  await userEvent.click(page.getByRole("button", { name: "Undo" }));
};

const assigneeOf = async (device: Device) =>
  (
    await device.query<{ assignee_id: string | null; assignee_name: string | null }>(
      "SELECT assignee_id, assignee_name FROM todo WHERE id = ?",
      [ID],
    )
  )[0];
const patches = async (device: Device) =>
  (await device.queued()).map(({ op, type, data }) => ({ op, type, data: data ?? {} }));
/** The one PATCH queued since `before` is the title's, and names no assignee column. */
const expectOnlyTitle = async (device: Device, before: number) => {
  const [patch, ...rest] = (await patches(device)).slice(before);
  expect(rest).toEqual([]);
  expect(patch).toMatchObject({ op: "PATCH", type: "todo", data: { title: "Call the clinic" } });
  expect(patch?.data).not.toHaveProperty("assignee_id");
  expect(patch?.data).not.toHaveProperty("assignee_name");
};

/** The sheet again, on the list, with another device's assignee on the todo (and its first title back). */
const reopenWith = async (device: Device, assignee: Assignee) => {
  await device.sync([row(assignee)]);
  await device.settle();
  await userEvent.click(page.getByRole("button", { name: "Actions for Call the pharmacy" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
  await expect.element(dialog()).toBeInTheDocument();
};

describe("a title saved while the assignee changes elsewhere", () => {
  const JUDYS = { assigneeId: JUDY.id };
  const NOBODYS = {};
  const AUNTS = { assigneeName: "Aunt May" };
  test("cleared, taken over from a typed name, or a choice put back to the one it opened with: what arrived stays, and the upload names no assignee", async () => {
    const cases: { from: Assignee; to: Assignee; putBack?: string }[] = [
      { from: JUDYS, to: NOBODYS },
      { from: AUNTS, to: JUDYS },
      { from: { assigneeId: SAM.id }, to: JUDYS, putBack: "Sam Okafor" },
    ];
    const device = await edit(JUDYS);
    for (const [n, { from, to, putBack }] of cases.entries()) {
      if (n) await reopenWith(device, from);
      const before = (await patches(device)).length;
      if (putBack) {
        await clear();
        await choose(putBack);
      }
      await meanwhile(device, to);
      await retitle();
      await save();
      expect(await assigneeOf(device)).toEqual({
        assignee_id: to.assigneeId ?? null,
        assignee_name: to.assigneeName ?? null,
      });
      await expectOnlyTitle(device, before);
    }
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

  test("a saved person is written alone; a typed name is saved with the edit, and its Undo takes back both", async () => {
    const BOB = fx.provider({
      id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9a04",
      type: "neighbor",
      name: "Bob Kowalski",
    });
    const device = await edit({ contactId: BOB.id }, [BOB]);
    await clear();
    await userEvent.click(page.getByRole("combobox", { name: "Assign to" }));
    await userEvent.keyboard("Dee");
    await userEvent.click(page.getByRole("option", { name: "Add “Dee”" }));
    await save();
    const held = async () =>
      (
        await device.query<{ name: string }>(
          "SELECT p.name FROM todo t JOIN provider p ON p.id = t.contact_id AND p.deleted_at IS NULL",
        )
      ).map((r) => r.name);
    expect(await held()).toEqual(["Dee"]);
    await undo();
    await expect.poll(held).toEqual(["Bob Kowalski"]);
    await expect
      .poll(() => device.query("SELECT id FROM provider WHERE deleted_at IS NULL"))
      .toEqual([{ id: BOB.id }]);
  });

  test("two edits in one Undo take back the person the first saved; one it was given to since keeps it", async () => {
    const BOB = fx.provider({
      id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9a04",
      type: "neighbor",
      name: "Bob Kowalski",
    });
    const state = async (device: Device) => {
      const [now] = await device.query<{ title: string; contact_id: string | null }>(
        "SELECT title, contact_id FROM todo WHERE id = ?",
        [ID],
      );
      const people = await device.query<{ name: string }>(
        "SELECT name FROM provider WHERE deleted_at IS NULL",
      );
      return { ...now, people: people.map((p) => p.name) };
    };
    const addDee = async () => {
      await userEvent.click(page.getByRole("combobox", { name: "Assign to" }));
      await userEvent.keyboard("Dee");
      await userEvent.click(page.getByRole("option", { name: "Add “Dee”" }));
      await save();
    };
    const reopen = async () => {
      await userEvent.click(page.getByRole("button", { name: "Actions for Call the pharmacy" }));
      await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
      await expect.element(dialog()).toBeInTheDocument();
    };
    const device = await edit({}, [BOB]);
    await addDee();
    await reopen();
    await retitle();
    await save();
    await undo();
    await expect
      .poll(() => state(device))
      .toEqual({ title: "Call the pharmacy", contact_id: null, people: ["Bob Kowalski"] });

    // Given to Bob since, and only its title edited after that: still Bob's.
    await reopen();
    await addDee();
    await updateTodo(device.db, ID, { contactId: BOB.id });
    await reopen();
    await retitle();
    await save();
    await undo();
    await expect
      .poll(() => state(device))
      .toEqual({ title: "Call the pharmacy", contact_id: BOB.id, people: ["Bob Kowalski"] });
  });

  test("given to someone new, then to nobody, in one Undo: whoever had it first has it again", async () => {
    const device = await edit({ assigneeId: SAM.id });
    await clear();
    await userEvent.click(page.getByRole("combobox", { name: "Assign to" }));
    await userEvent.keyboard("Dee");
    await userEvent.click(page.getByRole("option", { name: "Add “Dee”" }));
    await save();
    await userEvent.click(page.getByRole("button", { name: "Actions for Call the pharmacy" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
    await expect.element(dialog()).toBeInTheDocument();
    await clear();
    await save();
    expect(await assigneeOf(device)).toEqual({ assignee_id: null, assignee_name: null });
    await undo();
    await expect.poll(() => assigneeOf(device)).toEqual({ assignee_id: SAM.id, assignee_name: null });
    await expect.poll(() => device.query("SELECT id FROM provider WHERE deleted_at IS NULL")).toEqual([]);
  });

  test("cleared, it's nobody's again, a member's or a typed name; cleared and not saved, leaving asks first", async () => {
    const froms: Assignee[] = [{ assigneeId: SAM.id }, { assigneeName: "Aunt May" }];
    const device = await edit(froms[0]!);
    for (const [n, from] of froms.entries()) {
      if (n) await reopenWith(device, from);
      const before = (await patches(device)).length;
      await clear();
      await save();
      expect(await assigneeOf(device)).toEqual({ assignee_id: null, assignee_name: null });
      const patch = (await patches(device))[before];
      expect(patch).toMatchObject({ op: "PATCH", type: "todo" });
      expect(patch?.data).toHaveProperty("assigneeId" in from ? "assignee_id" : "assignee_name", null);
    }

    await reopenWith(device, froms[0]!);
    const queued = await patches(device);
    await clear();
    await userEvent.click(dialog().getByRole("button", { name: "Close" }));
    await expect.poll(() => document.querySelector("dialog[open]")).not.toBeNull();
    expect(await patches(device)).toEqual(queued);
  });
});
