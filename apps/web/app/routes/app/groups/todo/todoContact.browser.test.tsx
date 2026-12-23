import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as todosRoute from "../todos/route";
import * as todoRoute from "./route";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, todo, TEST_GROUP } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";

// A todo a saved person has: who it names on its page and its row, and how
// they're texted about it. Every name and number is made up.

const id = (n: number) => `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f8${String(n).padStart(3, "0")}`;
const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: todosRoute },
  { path: `${BASE}/:todoId`, module: todoRoute },
];
const TODO = id(1);
const NAME = "Bob Kowalski";
const MOBILE = { label: "Mobile", number: "(555) 010-6000" };
const FAX = { label: "Fax", number: "(555) 010-6002" };
const WORK = { label: "Office", number: "(555) 010-6001" };

const open = (
  role: GroupRole,
  {
    phones = [],
    path = `/${TODO}`,
    ...person
  }: Partial<Parameters<typeof fx.provider>[0]> & { path?: string } = {},
  v: Parameters<typeof todo>[0] = {},
) =>
  renderWithDevice({
    route: ROUTES,
    url: `/app/groups/${TEST_GROUP.id}/todos${path}`,
    role,
    fixtures: [
      fx.provider({ id: id(2), type: "neighbor", name: NAME, phones, ...person }),
      todo({ id: TODO, title: "Bins & recycling", contactId: id(2), ...v }),
    ],
  });

const REACH = () => document.querySelector<HTMLElement>("[data-todo-contact]");
const TEXT = () => document.querySelector<HTMLElement>("[data-todo-text]");
const ADD = () => document.querySelector<HTMLElement>("[data-todo-add-phone]");
const LINK = () => document.querySelector("[data-todo-contact-name] a");

test("one number: Text opens a message about the todo; the name opens their page", async () => {
  await open("caretaker", { phones: [MOBILE] });
  const text = await found(TEXT);
  expect(text.getAttribute("href")).toBe("sms:5550106000?&body=Bins%20%26%20recycling");
  expect(LINK()?.getAttribute("href")).toContain(`/providers/${id(2)}`);
});

test("several numbers: Text offers each but a fax; a viewer has it too", async () => {
  await open("viewer", { phones: [MOBILE, FAX, WORK] });
  await userEvent.click(await found(TEXT));
  await expect.element(page.getByRole("menuitem", { name: "(555) 010-6000 Mobile" })).toBeInTheDocument();
  await expect.element(page.getByRole("menuitem", { name: "(555) 010-6001 Office" })).toBeInTheDocument();
  expect(page.getByRole("menuitem").elements()).toHaveLength(2);
});

test("only a fax: nothing to text, so a writer may add a number", async () => {
  await open("caretaker", { phones: [FAX] });
  await found(ADD);
  expect(TEXT()).toBeNull();
});

test("no number: a writer may add one", async () => {
  await open("caretaker");
  expect((await found(ADD)).getAttribute("href")).toContain(`/providers/${id(2)}/edit`);
});

test.each<GroupRole>(["viewer", "easy_viewer"])(
  "no number, as %s: only that they won't see it",
  async (role) => {
    await open(role);
    await found(REACH);
    expect(ADD()).toBeNull();
    expect(TEXT()).toBeNull();
    // An easy role can't open their page.
    expect(!!LINK()).toBe(role === "viewer");
  },
);

test("done, there's no one to text", async () => {
  await open("caretaker", { phones: [MOBILE] }, { doneAt: hoursAgo(1), doneBy: id(3) });
  await found(() => document.querySelector("[data-todo-contact-name]"));
  expect(REACH()).toBeNull();
});

test("a deleted person's todo is open to take", async () => {
  await open("viewer", { deletedAt: hoursAgo(1) });
  await found(() => document.querySelector("[data-claim]"));
  expect(REACH()).toBeNull();
});

test("its row shows their first name, named in full", async () => {
  await open("caretaker", { path: "" });
  const who = await found(() => document.querySelector<HTMLElement>('[data-todo-assignee="contact"]'));
  await waitUntil(() => who.textContent === "Bob", "the first name");
  expect(who.getAttribute("aria-label")).toBe(NAME);
});
