import type { DeviceRoute } from "../../../test/device";
import type { GroupRole } from "../../../test/fixtures";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { holdTimers, shortHold } from "../../../test/holdTimers";
import { LEAVE_MS, TICK_HOLD_MS } from "~/lib/core/useHold";
import { at, fx, todo, TEST_GROUP, TEST_TIME_ZONE, TEST_USER } from "../../../test/fixtures";
import * as medicationRoute from "../../routes/app/groups/medication/route";
import * as providerRoute from "../../routes/app/groups/provider/route";
import { addDays, localDate } from "@caretook/data/domain";

// `LinkedTodos` on the pages that have it: a provider's page
// and a medication's page (an entry's page has its own Todos:
// entry/entryTodos.browser.test.tsx). Open linked todos
// in list order as the shared tree (steps under their todo), with ticks (for
// whoever may complete them) and Undo; writers' quick add (a linked todo) and
// each row's Add step (a linked step); hidden from readers when there are none.

const G = "/app/groups/:groupId";
const ROUTES: DeviceRoute[] = [
  { path: `${G}/providers/:providerId`, module: providerRoute },
  { path: `${G}/medications/:medicationId`, module: medicationRoute },
];
const url = (path: string) => `/app/groups/${TEST_GROUP.id}/${path}`;

const today = localDate(new Date(), TEST_TIME_ZONE);

const SAM_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fa002";
const SAM = fx.person({ id: SAM_ID, name: "Sam Okafor", role: "caretaker" });
const VIEWER_ID = TEST_USER.id;

const LARK = fx.provider({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fa101", name: "Dr. Mira Lark" });
const METFORMIN = fx.medication({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fa301", name: "Metformin" });
const OTHER = fx.provider({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fa102", name: "Corner Pharmacy" });

const linked = (n: number, v: Parameters<typeof todo>[0]) =>
  todo({ id: `7e1c9a40-2b6d-4f3e-8a15-0c9d4e2fa4${String(n).padStart(2, "0")}`, ...v });

const world = () => [
  SAM,
  LARK,
  OTHER,
  METFORMIN,
  // The provider's: a later one, an overdue one of mine, a done one, a deleted one.
  linked(1, {
    title: "Ask about the stress test",
    providerId: LARK.id,
    dueOn: addDays(today, 3),
    assigneeId: SAM_ID,
  }),
  linked(2, {
    title: "Call Dr. Lark's office",
    providerId: LARK.id,
    dueOn: addDays(today, -1),
    assigneeId: VIEWER_ID,
  }),
  linked(3, { title: "Fax the referral", providerId: LARK.id, doneAt: at(), doneBy: SAM_ID }),
  linked(4, { title: "Deleted one", providerId: LARK.id, deletedAt: at() }),
  // The medication's.
  linked(6, { title: "Refill Metformin", medicationId: METFORMIN.id, dueOn: today, assigneeId: VIEWER_ID }),
];

const open = (path: string, role: GroupRole = "owner", fixtures = world()) =>
  renderWithDevice({ route: ROUTES, url: url(path), role, fixtures });

const region = () => page.getByRole("region", { name: "Todos" });
const titles = () =>
  [...document.querySelectorAll("[data-linked-todos] [data-todo-title]")].map((el) => el.textContent?.trim());
const ticks = () => [...document.querySelectorAll<HTMLInputElement>("[data-linked-todos] [data-todo-tick]")];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("LinkedTodos", () => {
  test("a provider's page lists its open todos, overdue first, with ticks and Undo for a writer", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open(`providers/${LARK.id}`);
    await expect.element(region()).toBeInTheDocument();
    expect(titles()).toEqual(["Call Dr. Lark's office", "Ask about the stress test"]);
    expect(
      document.querySelector('[data-linked-todos] [data-todo-state="overdue"] [data-todo-due]')?.textContent,
    ).toBe("Overdue · 1 day");
    expect(ticks()).toHaveLength(2);
    await expect
      .element(region().getByRole("link", { name: "Call Dr. Lark's office" }))
      .toHaveAttribute("href", url(`todos/${linked(2, {}).id}`));

    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Ask about the stress test” done" }));
    await expect.poll(titles).toEqual(["Call Dr. Lark's office"]);
    await expect
      .element(page.getByRole("alertdialog", { name: "Done: Ask about the stress test" }))
      .toBeInTheDocument();
    await userEvent.click(
      page
        .getByRole("alertdialog", { name: "Done: Ask about the stress test" })
        .getByRole("button", { name: "Undo" }),
    );
    await expect.poll(titles).toEqual(["Call Dr. Lark's office", "Ask about the stress test"]);
    const [row] = await device.query<{ done_at: string | null }>("SELECT done_at FROM todo WHERE id = ?", [
      linked(1, {}).id,
    ]);
    expect(row?.done_at).toBeNull();
  });

  test("a tick holds the row, done, marked to fold; unticked in the hold, it shows open again and stays (B-2427)", async () => {
    const holds = holdTimers(TICK_HOLD_MS);
    await open(`providers/${LARK.id}`);
    await expect.element(region()).toBeInTheDocument();
    const rowOf = () =>
      document.querySelector(`[data-linked-todos] [data-todo="${linked(1, {}).id}"]`)?.closest("li");

    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Ask about the stress test” done" }));
    const reopen = page.getByRole("checkbox", { name: "Reopen “Ask about the stress test”" });
    await expect.element(reopen).toBeChecked();
    await expect.poll(() => rowOf()?.hasAttribute("data-ticked-out")).toBe(true);

    await userEvent.click(reopen);
    await expect
      .element(page.getByRole("checkbox", { name: "Mark “Ask about the stress test” done" }))
      .not.toBeChecked();
    await expect.poll(() => rowOf()?.hasAttribute("data-ticked-out")).toBe(false);
    // The hold ends with nothing to fold: the row stays.
    await expect.poll(() => holds.size()).toBe(1);
    holds.run();
    await expect.poll(() => document.querySelector("[data-todos-leaving]")).toBeNull();
    expect(titles()).toEqual(["Call Dr. Lark's office", "Ask about the stress test"]);
  });

  test("a writer's quick add adds a todo linked here, and a row's Add step a linked step; both list here", async () => {
    const device = await open(`providers/${OTHER.id}`);
    const field = region().getByRole("textbox", { name: "New todo" });
    // With none yet, the section shows only the quick add.
    await expect.element(field).toBeInTheDocument();
    expect(titles()).toEqual([]);
    expect(document.querySelector('[aria-label="Open todos"]')).toBeNull();
    await userEvent.click(field);
    await userEvent.keyboard("Call to confirm{Enter}");
    await expect.poll(titles).toEqual(["Call to confirm"]);
    await expect.element(field).toHaveValue("");
    await expect.element(field).toHaveFocus();
    const [made] = await device.query<{ id: string; provider_id: string; parent_id: string | null }>(
      "SELECT id, provider_id, parent_id FROM todo WHERE title = ?",
      ["Call to confirm"],
    );
    expect(made).toMatchObject({ provider_id: OTHER.id, parent_id: null });
    expect(device.location()).toBe(url(`providers/${OTHER.id}`));

    await userEvent.click(region().getByRole("button", { name: "Actions for Call to confirm", exact: true }));
    await userEvent.click(page.getByRole("menuitem", { name: "Add step" }));
    await userEvent.type(region().getByRole("textbox", { name: "New step" }), "Ask about the hours{Enter}");
    await expect.poll(titles).toContain("Ask about the hours");
    const [sub] = await device.query<{ provider_id: string; parent_id: string }>(
      "SELECT provider_id, parent_id FROM todo WHERE title = ?",
      ["Ask about the hours"],
    );
    expect(sub).toEqual({ provider_id: OTHER.id, parent_id: made!.id });
  });

  test("a linked todo's steps show under it, done ones struck in place; a linked step of an unlinked todo stands alone with Part of (B-2339)", async () => {
    const PARENT = linked(10, { title: "Get the referral", providerId: LARK.id, dueOn: addDays(today, 5) });
    const STEP = linked(11, { title: "Call the clinic", parentId: PARENT.id, dueOn: addDays(today, 4) });
    const DONE_STEP = linked(12, {
      title: "Find the form",
      parentId: PARENT.id,
      doneAt: at(),
      doneBy: SAM_ID,
    });
    const LOOSE_TOP = linked(13, { title: "Plan the move" });
    const LOOSE_STEP = linked(14, {
      title: "Ask Dr. Lark about lifting",
      parentId: LOOSE_TOP.id,
      providerId: LARK.id,
    });
    await open(`providers/${LARK.id}`, "owner", [...world(), PARENT, STEP, DONE_STEP, LOOSE_TOP, LOOSE_STEP]);
    await expect.poll(titles).toContain("Call the clinic");
    const under = (parentId: string) =>
      [
        ...(document
          .querySelector(`[data-linked-todos] [data-todo="${parentId}"]`)
          ?.closest("li")
          ?.querySelectorAll(":scope > ul [data-todo-title]") ?? []),
      ].map((el) => el.textContent?.trim());
    // The steps are in the parent's own item, not rows of the list's top level.
    expect(under(PARENT.id)).toEqual(["Call the clinic", "Find the form"]);
    const top = [
      ...document.querySelectorAll('[aria-label="Open todos"] > li > [data-todo] [data-todo-title]'),
    ].map((el) => el.textContent?.trim());
    expect(top).not.toContain("Call the clinic");
    expect(top).toContain("Get the referral");
    expect(document.querySelector(`[data-todo="${DONE_STEP.id}"]`)?.getAttribute("data-todo-state")).toBe(
      "done",
    );
    // The parent isn't linked: its step is a top row, with the way up; a listed step has none.
    expect(top).toContain("Ask Dr. Lark about lifting");
    expect(top).not.toContain("Plan the move");
    await expect
      .element(region().getByRole("link", { name: "Plan the move" }))
      .toHaveAttribute("href", url(`todos/${LOOSE_TOP.id}`));
    expect(document.querySelector(`[data-todo="${STEP.id}"] [data-todo-part-of]`)).toBeNull();
  });

  test("a viewer sees the list with ticks only on their own todos, and no quick add", async () => {
    await open(`providers/${LARK.id}`, "viewer");
    await expect.element(region()).toBeInTheDocument();
    expect(titles()).toEqual(["Call Dr. Lark's office", "Ask about the stress test"]);
    expect(ticks().map((t) => t.getAttribute("aria-label"))).toEqual(["Mark “Call Dr. Lark's office” done"]);
    expect(document.querySelector("[data-todo-quick-add]")).toBeNull();
  });

  test("a medication's page lists its todos; a viewer assigned one can tick it", async () => {
    shortHold(TICK_HOLD_MS, LEAVE_MS);
    const device = await open(`medications/${METFORMIN.id}`, "viewer");
    await expect.element(region()).toBeInTheDocument();
    expect(titles()).toEqual(["Refill Metformin"]);
    await userEvent.click(page.getByRole("checkbox", { name: "Mark “Refill Metformin” done" }));
    // Ticking the last one still offers Undo, in the toast.
    await expect
      .element(page.getByRole("alertdialog", { name: "Done: Refill Metformin" }))
      .toBeInTheDocument();
    await expect.poll(titles).toEqual([]);
    const patch = (await device.queued()).find((w) => w.op === "PATCH");
    expect(Object.keys(patch?.data ?? {}).sort()).toEqual(["done_at", "done_by"]);
  });

  test("hidden from a viewer when there are none", async () => {
    await open(`providers/${OTHER.id}`, "viewer");
    await expect
      .element(page.getByRole("heading", { name: "Corner Pharmacy", level: 1 }))
      .toBeInTheDocument();
    expect(document.querySelector("[data-linked-todos]")).toBeNull();
    expect(document.querySelector("[data-todo-quick-add]")).toBeNull();
  });
});
