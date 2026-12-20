import type { NavigateFunction } from "react-router";
import type { DeviceRoute } from "../../../../../../test/device";

import { useLayoutEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { editTarget } from "~/components/quick-entry/quickEntryCards";
import { addDays, localDate } from "@caretook/data/domain";
import { renderWithDevice } from "../../../../../../test/device";
import { at, fx, TEST_GROUP, TEST_TIME_ZONE } from "../../../../../../test/fixtures";
import * as newTodo from "./route";

// The add-todo sheet opened by quick entry's Edit, as a caretaker on the test
// device: every field is filled in from the draft in history state, for the
// person who wrote it and nobody else; the URL says nothing. What quick entry
// reads from a line is timelineQuickEntryTodos.browser.test.tsx's.

const GROUP = TEST_GROUP.id;
const NEW = `/app/groups/${GROUP}/todos/new`;
const LAUNCH = `/app/groups/${GROUP}/launch`;

const SAM = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c02", name: "Sam Okafor", role: "viewer" });
const LARK = fx.provider({ name: "Dr. Mira Lark" });
const METFORMIN = fx.medication({ name: "Metformin", strength: "500 mg" });
/** Further back than the sheet's recent events. */
const OLD = fx.event({ title: "Old visit", occurredAt: at(new Date(Date.now() - 40 * 86_400_000)) });

const DUE = addDays(localDate(new Date(), TEST_TIME_ZONE), 5);
const FULL = {
  type: "addTodo",
  title: "Pick up the walker",
  assigneeId: SAM.id,
  dueOn: DUE,
  dueTime: "15:00",
  providerId: LARK.id,
  medicationId: METFORMIN.id,
  eventId: OLD.id,
  repeatRule: "FREQ=DAILY;INTERVAL=1",
} as const;

/** Where Edit goes, and with what state. */
const edit = (action: Parameters<typeof editTarget>[0]) => {
  const target = editTarget(action, GROUP);
  if (typeof target === "string") throw new Error("expected a link");
  return target;
};

let go: NavigateFunction;
/** Holds the router's navigate, so a test can navigate while the sheet covers the screen. */
function Frame() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    go = navigate;
  }, [navigate]);
  return <Outlet />;
}
const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId",
    id: "frame",
    module: { default: Frame },
    children: [
      { path: "/app/groups/:groupId/launch", module: { default: () => <h1>Launch</h1> } },
      { path: "/app/groups/:groupId/todos", module: { default: () => <h1>List</h1> } },
      { path: "/app/groups/:groupId/todos/new", module: newTodo },
    ],
  },
];

const open = (url = LAUNCH) =>
  renderWithDevice({ route: ROUTES, url, role: "caretaker", fixtures: [SAM, LARK, METFORMIN, OLD] });

const dialog = page.getByRole("dialog", { name: "Add a todo" });
const title = () => dialog.getByRole("textbox", { name: "Todo" });
const links = () => dialog.getByRole("list", { name: "Linked to" });
const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[role=dialog] input[name="${name}"]`)?.value;

const expectFull = async () => {
  await expect.element(title()).toHaveValue(FULL.title);
  await expect.element(dialog.getByText("Sam Okafor")).toBeVisible();
  expect(field("dueOn")).toBe(DUE);
  expect(field("dueTime")).toBe("15:00");
  await expect.element(dialog.getByRole("button", { name: /^Repeat: Repeats daily/ })).toBeInTheDocument();
  await expect.element(links().getByText("Dr. Mira Lark", { exact: true })).toBeInTheDocument();
  await expect.element(links().getByText("Metformin 500 mg", { exact: true })).toBeInTheDocument();
  await expect.element(links().getByText(/^Old visit · /)).toBeInTheDocument();
};
const expectEmpty = async () => {
  await expect.element(title()).toHaveValue("");
  expect(field("assigneeId") ?? "").toBe("");
  expect(field("dueOn")).toBe("");
  expect(field("providerId")).toBe("");
  expect(field("medicationId")).toBe("");
  expect(field("entryIds")).toBe("");
  expect(document.querySelectorAll('[role=dialog] input[name="entryIds"]')).toHaveLength(1);
  expect(links().query()).toBeNull();
  expect(dialog.element().textContent).not.toMatch(/Lark|Metformin|Old visit/);
};

describe("the add-todo sheet from quick entry's Edit", () => {
  test("opens with every field, none of it in the URL; Back, then Forward, opens it again", async () => {
    const device = await open();
    const { to, state } = edit(FULL);
    void go(to, { state });
    await expectFull();
    expect(device.location()).toBe(NEW);
    void go(-1);
    await expect.poll(() => device.location()).toBe(LAUNCH);
    void go(1);
    await expectFull();
    expect(await device.query("SELECT id FROM todo")).toEqual([]);

    await userEvent.click(dialog.getByRole("button", { name: "Add todo" }));
    await expect
      .poll(() =>
        device.query(
          `SELECT title, assignee_id, due_on, due_time, provider_id, medication_id, repeat_rule,
             (SELECT group_concat(entry_id) FROM timeline_entry_todo l WHERE l.todo_id = todo.id) AS entries
           FROM todo`,
        ),
      )
      .toEqual([
        {
          title: FULL.title,
          assignee_id: SAM.id,
          due_on: DUE,
          due_time: "15:00",
          provider_id: LARK.id,
          medication_id: METFORMIN.id,
          repeat_rule: FULL.repeatRule,
          entries: OLD.id,
        },
      ]);
  });

  test("another person's draft, reached by Back, opens an empty sheet", async () => {
    const device = await open();
    const { to, state } = edit(FULL);
    void go(to, { state: { ...state, quickEntryDraftOwner: "6a1f0c2e-7b3d-4e5f-8a9b-0c1d2e3f4a5b" } });
    await expect.element(dialog).toBeVisible();
    void go(LAUNCH);
    await expect.poll(() => device.location()).toBe(LAUNCH);
    void go(-1);
    await expect.element(dialog).toBeVisible();
    await device.settle();
    await expectEmpty();
  });

  test("a second draft while the sheet is open is a new form, Back is the first; a repeat that does not parse opens with no repeat", async () => {
    await open();
    const first = edit(FULL);
    void go(first.to, { state: first.state });
    await expectFull();
    const second = edit({ type: "addTodo", title: "Fax the form" });
    void go(second.to, { state: second.state });
    await expect.element(title()).toHaveValue("Fax the form");
    expect(field("dueOn")).toBe("");
    expect(links().query()).toBeNull();
    void go(-1);
    await expectFull();

    // A repeat that doesn't parse opens the form with no repeat.
    const odd = edit({ ...FULL, title: "Order oxygen", repeatRule: "FREQ=YEARLY;BYMONTH=13" });
    void go(odd.to, { state: odd.state });
    await expect.element(title()).toHaveValue("Order oxygen");
    await expect.element(dialog.getByRole("button", { name: "Repeat: Doesn't repeat" })).toBeEnabled();
  });

  test("an old link, the draft in its URL, opens a plain sheet", async () => {
    const { title, assigneeId, dueOn, dueTime, providerId, medicationId, eventId, repeatRule } = FULL;
    const old = { title, assigneeId, dueOn, dueTime, providerId, medicationId, eventId, repeatRule };
    const device = await open(`${NEW}?${new URLSearchParams(old)}`);
    await expect.element(dialog).toBeVisible();
    await device.settle();
    await expectEmpty();
    await expect.element(dialog.getByRole("button", { name: "Add todo" })).toBeVisible();
  });

  test("a page's link and due day still start the sheet from the URL", async () => {
    await open(`${NEW}?who=mine&providerId=${LARK.id}&entryId=${OLD.id}&dueOn=${DUE}`);
    await expect.element(links().getByText("Dr. Mira Lark", { exact: true })).toBeInTheDocument();
    await expect.element(links().getByText(/^Old visit · /)).toBeInTheDocument();
    expect(field("dueOn")).toBe(DUE);
  });

  test("a link's day that doesn't exist is no day: Time and Repeat are off, as with none", async () => {
    await open(`${NEW}?dueOn=2027-02-31`);
    await expect.element(dialog.getByRole("button", { name: /^Repeat: / })).toBeDisabled();
    await expect.element(dialog.getByRole("combobox", { name: /hour/i })).toBeDisabled();
    expect(field("dueOn")).toBe("");
  });
});
