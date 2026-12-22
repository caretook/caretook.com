import { renderWithDevice } from "../../../../../test/device";
import type { DeviceRoute } from "../../../../../test/device";
import { fx, todo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import type { GroupRole } from "../../../../../test/fixtures";
import { describe, expect, test } from "vitest";
import { bandNames, bandsAlternate } from "../../../../../test/bands";
import * as todoRoute from "./route";
import * as todosRoute from "../todos/route";
import { page } from "vitest/browser";

describe("todo bands", () => {
  // The todo page in bands: the header band, then each part
  // as a named band in today's order (the links after the notes; B-2471); a
  // viewer sees the parts they saw before (Mark done, under Details' facts, only
  // when it's theirs to complete), and a part with nothing to show (no links)
  // leaves no band.

  const BASE = "/app/groups/:groupId/todos";
  const ROUTES: DeviceRoute[] = [
    { path: BASE, module: todosRoute },
    { path: `${BASE}/:todoId`, module: todoRoute },
  ];
  const pageOf = (id: string) => `/app/groups/${TEST_GROUP.id}/todos/${id}`;

  const SAM_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d02";
  const SAM = fx.person({ id: SAM_ID, name: "Sam Okafor", role: "caretaker" });
  const LARK = fx.provider({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d21", name: "Dr. Mira Lark" });
  const LINKED = todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d11",
    title: "Ask about the stress test",
    assigneeId: SAM_ID,
    providerId: LARK.id,
  });
  const MINE = todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d12",
    title: "Water the plants",
    assigneeId: TEST_USER.id,
  });

  const open = (id: string, role: GroupRole, theme?: "light" | "dark") =>
    renderWithDevice({ route: ROUTES, url: pageOf(id), role, fixtures: [SAM, LARK, LINKED, MINE], theme });
  const completion = () =>
    document.querySelector('[data-section="details"] [data-todo-status] [data-todo-complete]');
  const onPage = (id: string) => () =>
    !!document.querySelector(`main[data-todo-page="${id}"]`) && !!document.querySelector("main .ProseMirror");
  const onPageWith = async (id: string, also: () => boolean = () => true) => {
    await expect.poll(() => onPage(id)() && also()).toBe(true);
  };

  describe("the todo page's bands", () => {
    test("a writer's bands in order", async () => {
      await open(LINKED.id, "caretaker");
      await onPageWith(LINKED.id, () => bandNames().includes("Linked to"));
      // Subtasks: empty, for the writer's "Add step".
      expect(bandNames()).toEqual(["(header)", "Details", "Steps", "Notes", "Linked to"]);
      expect(completion()).not.toBeNull();
      // Under the facts, not one of them.
      expect(completion()?.closest("dl")).toBeNull();
      expect(bandsAlternate()).toBe(true);
    });

    test.each(["light", "dark"] as const)(
      "a viewer it isn't assigned to gets no Status; the bands still alternate (%s)",
      async (theme) => {
        await open(LINKED.id, "viewer", theme);
        await onPageWith(LINKED.id, () => bandNames().includes("Linked to"));
        expect(bandNames()).toEqual(["(header)", "Details", "Notes", "Linked to"]);
        expect(document.querySelector("[data-todo-status]")).toBeNull();
        expect(bandsAlternate()).toBe(true);
      },
    );

    test("the viewer it's assigned to completes it in Details; no links, no band", async () => {
      await open(MINE.id, "viewer");
      await onPageWith(MINE.id);
      expect(bandNames()).toEqual(["(header)", "Details", "Notes"]);
      expect(completion()).not.toBeNull();
      expect(bandsAlternate()).toBe(true);
    });
  });
});

describe("todo via", () => {
  // The "via" tag (connectors) on todos: a todo a member added through their
  // own AI assistant says so on its row and on its page ("via Claude",
  // `data-via`); one without has none.

  const BASE = "/app/groups/:groupId/todos";
  const ROUTES: DeviceRoute[] = [
    { path: BASE, module: todosRoute },
    { path: `${BASE}/:todoId`, module: todoRoute },
  ];
  const LIST = `/app/groups/${TEST_GROUP.id}/todos`;

  const VIA = todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d01",
    title: "Pick up the prescription",
    assigneeId: TEST_USER.id,
    via: "Claude",
  });
  const PLAIN = todo({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d02",
    title: "Book the eye exam",
    assigneeId: TEST_USER.id,
  });
  const open = (url: string) => renderWithDevice({ route: ROUTES, url, fixtures: [VIA, PLAIN] });

  const rowOf = (id: string) => document.querySelector(`[data-todo="${id}"]`);
  const tagIn = (el: Element | null) => el?.querySelector<HTMLElement>("[data-via]") ?? null;

  describe("the via tag on todos", () => {
    test("the list's row shows it for a todo added through an assistant, and not for others", async () => {
      await open(LIST);
      await expect.poll(() => !!rowOf(VIA.id) && !!rowOf(PLAIN.id)).toBe(true);
      expect(tagIn(rowOf(VIA.id))?.textContent).toBe("via Claude");
      expect(tagIn(rowOf(VIA.id))?.dataset.via).toBe("Claude");
      expect(tagIn(rowOf(PLAIN.id))).toBeNull();
    });

    test("the todo's page shows it in the header, and not for others", async () => {
      const device = await open(`${LIST}/${VIA.id}`);
      await expect
        .element(page.getByRole("heading", { name: "Pick up the prescription", level: 1 }))
        .toBeInTheDocument();
      expect(tagIn(document.querySelector('main header [data-region="title"]'))?.textContent).toBe(
        "via Claude",
      );
      await device.screen.unmount();

      await open(`${LIST}/${PLAIN.id}`);
      await expect
        .element(page.getByRole("heading", { name: "Book the eye exam", level: 1 }))
        .toBeInTheDocument();
      expect(tagIn(document.querySelector("main"))).toBeNull();
    });
  });
});
