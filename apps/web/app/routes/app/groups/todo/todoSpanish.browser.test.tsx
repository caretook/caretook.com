import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, beforeEach, expect, test } from "vitest";
import { bandNames } from "../../../../../test/bands";
import { renderWithDevice } from "../../../../../test/device";
import { todo, TEST_GROUP } from "../../../../../test/fixtures";
import { applyLanguage } from "~/lib/i18n/language";
import * as todoRoute from "./route";
import * as todosRoute from "../todos/route";

// The todo page in Spanish: its bands, the assignee and the due row.

const BASE = "/app/groups/:groupId/todos";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: todosRoute },
  { path: `${BASE}/:todoId`, module: todoRoute },
];
const OPEN = todo({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d31", title: "Water the plants" });

beforeEach(() => applyLanguage("es"));
afterEach(() => applyLanguage("en"));

test("the bands, the assignee and the due row are Spanish", async () => {
  await renderWithDevice({
    route: ROUTES,
    url: `/app/groups/${TEST_GROUP.id}/todos/${OPEN.id}`,
    role: "caretaker",
    fixtures: [OPEN],
  });
  await expect.poll(() => bandNames().includes("Vinculada con")).toBe(true);
  expect(bandNames()).toEqual(["(header)", "Detalles", "Pasos", "Notas", "Vinculada con"]);
  expect(document.querySelector('[data-section="details"] dl')?.textContent).toContain("Asignada a");
  expect(document.querySelector("[data-todo-assignee]")?.textContent).toContain("Yo me encargo");
  expect(document.querySelector("[data-todo-due]")?.textContent).toBe("Sin fecha límite");
});
