import type { Device, DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as todosRoute from "../todos/route";
import * as todoRoute from "./route";
import { renderWithDevice } from "../../../../../test/device";
import { fx, todo, TEST_GROUP } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";

// A writer's "Fill it" beside "I'll take it" on an unassigned todo: on its
// page (and its steps), not for readers or the easy roles, and never on the
// Todos list's rows. The device is offline throughout. Every name is made up.

const id = (n: number) => `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9${String(n).padStart(3, "0")}`;
const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: todosRoute },
  { path: `${BASE}/:todoId`, module: todoRoute },
];
const JUDY_NAME = "Judy Marsh";
const JUDY = fx.person({ id: id(1), name: JUDY_NAME, role: "caretaker" });
const TITLE = "Pick up the groceries";
const FREE = todo({ id: id(10), title: TITLE });
const STEP = todo({ id: id(11), title: "Bring the bags", parentId: FREE.id });

const open = (path: string, role: GroupRole) =>
  renderWithDevice({
    route: ROUTES,
    url: `/app/groups/${TEST_GROUP.id}/todos${path}`,
    role,
    fixtures: [JUDY, FREE, STEP],
  });

const { sheet, assign } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const REGION = () => document.querySelector<HTMLElement>("[data-todo-assignee] [data-todo-claim]");
const CLAIM = () => REGION()?.querySelector<HTMLElement>("[data-claim]") ?? null;
const FILL = () => REGION()?.querySelector<HTMLElement>("[data-fill-need]") ?? null;
const INPUT = () => REGION()?.querySelector<HTMLInputElement>("[data-person-picker=todo] input") ?? null;
const ROW = (of: string) => document.querySelector<HTMLElement>(`[data-todo="${of}"]`);
const assignee = async (device: Device) =>
  (
    await device.query<{ assignee_id: string | null; assignee_name: string | null }>(
      "SELECT assignee_id, assignee_name FROM todo WHERE id = ?",
      [FREE.id],
    )
  )[0];
const NOBODY = { assignee_id: null, assignee_name: null };

describe("Fill it on a todo nobody has", () => {
  test("a writer picks a member on its page: the todo is theirs; Undo leaves it nobody's, focus on Fill it", async () => {
    const device = await open(`/${FREE.id}`, "caretaker");
    await found(CLAIM);
    // Its steps, listed on the page, have it too.
    await found(() => ROW(STEP.id)?.querySelector("[data-fill-need]"));
    await userEvent.click(await found(FILL));
    await waitUntil(() => !!INPUT() && document.activeElement === INPUT(), "the picker, focused");
    await userEvent.click(page.getByRole("option", { name: new RegExp(`^${JUDY_NAME}`) }));
    await expect.poll(() => assignee(device)).toEqual({ assignee_id: id(1), assignee_name: null });
    await expect.poll(FILL).toBeNull();
    expect(CLAIM()).toBeNull();

    const toast = page.getByRole("alertdialog", {
      name: fill(sheet.needs.filled, { name: JUDY_NAME, role: TITLE }),
    });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await expect.poll(() => assignee(device)).toEqual(NOBODY);
    await found(CLAIM);
    await expect.poll(() => FILL() !== null && document.activeElement === FILL()).toBe(true);
  });

  test("a typed name is saved as a person with the todo; Undo takes back both", async () => {
    const device = await open(`/${FREE.id}`, "caretaker");
    await userEvent.click(await found(FILL));
    await waitUntil(() => !!INPUT() && document.activeElement === INPUT(), "the picker, focused");
    await userEvent.keyboard("Dee Alvarez");
    await userEvent.click(page.getByRole("option", { name: fill(assign.add, { name: "Dee Alvarez" }) }));
    const people = () =>
      device.query<{ name: string; type: string; held: string | null }>(
        `SELECT p.name, p.type, t.title AS held FROM provider p
         LEFT JOIN todo t ON t.contact_id = p.id WHERE p.deleted_at IS NULL`,
      );
    await expect.poll(people).toEqual([{ name: "Dee Alvarez", type: "person", held: TITLE }]);
    await found(() => document.querySelector("[data-todo-contact-name]"));

    const toast = page.getByRole("alertdialog", { name: fill(assign.saved, { name: "Dee Alvarez" }) });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    await expect.poll(people).toEqual([]);
    await found(CLAIM);
  });

  test("Escape closes the picker, assigns nobody, and puts focus back on Fill it", async () => {
    const device = await open(`/${FREE.id}`, "caretaker");
    await userEvent.click(await found(FILL));
    await waitUntil(() => document.activeElement === INPUT(), "the picker, focused");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => FILL() !== null && document.activeElement === FILL()).toBe(true);
    expect(await assignee(device)).toEqual(NOBODY);
  });

  test.each<GroupRole>(["viewer", "easy_helper"])("%s has I'll take it alone", async (role) => {
    await open(`/${FREE.id}`, role);
    await found(CLAIM);
    expect(document.querySelector("[data-fill-need]")).toBeNull();
  });

  test("a Todos list row has I'll take it alone, even for a writer", async () => {
    await open("", "caretaker");
    await found(() => ROW(FREE.id)?.querySelector("[data-claim]"));
    expect(document.querySelector("[data-fill-need]")).toBeNull();
  });
});
