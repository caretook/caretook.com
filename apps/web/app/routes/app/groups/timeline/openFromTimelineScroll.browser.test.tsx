import type { DeviceRoute, RouteModule } from "../../../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Outlet, ScrollRestoration } from "react-router";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import * as newTodo from "../todos/new/route";
import * as newSheet from "./new/route";
import * as timeline from "./route";
import * as timelineWithBox from "./timelineWithBox";
import { chooseEasyMode, TIMELINE_URL, world } from "./timelineWorld";

// A page opened from a scrolled timeline starts at its top, as the app's
// `ScrollRestoration` (root.tsx) leaves it: the new-note page from Easy
// mode's note tile, and the to-dos page under the add-todo sheet from quick
// entry's Edit. A sheet over the timeline keeps the timeline where it was.

/** A page taller than the screen, so a scroll carried over from the timeline would show. */
const tall = (name: string) =>
  function Tall() {
    return (
      <main style={{ minHeight: 4000 }}>
        <h1>{name}</h1>
        <Outlet />
      </main>
    );
  };

/** A route's component with the root's `ScrollRestoration` before it, as root.tsx renders it. */
const restoring = (module: RouteModule): RouteModule => {
  const Component = module.default!;
  return {
    ...module,
    default: (props: object) => (
      <>
        <ScrollRestoration />
        <Component {...props} />
      </>
    ),
  };
};

const routes = (screen: RouteModule): DeviceRoute[] => [
  {
    path: "/app/groups/:groupId/timeline",
    module: restoring(screen),
    children: [{ path: "/app/groups/:groupId/timeline/new/:kind", module: newSheet }],
  },
  { path: "/app/groups/:groupId/entries/:entryId", module: restoring({ default: tall("Entry page") }) },
  {
    path: "/app/groups/:groupId/todos",
    module: restoring({ default: tall("Todos page") }),
    children: [{ path: "/app/groups/:groupId/todos/new", module: newTodo }],
  },
];

/**
 * Scroll the timeline down, and wait until it's there. Taps then click in
 * place (`el.click()`): a pointer click would scroll its target into view.
 */
const scrollDown = async () => {
  await waitUntil(() => document.documentElement.scrollHeight > innerHeight + 400, "a timeline to scroll");
  window.scrollTo(0, 400);
  await waitUntil(() => scrollY === 400, "the timeline scrolled down");
};

/** Easy mode's timeline, scrolled down, with a tile tapped where it is. */
const tapTile = async (name: string) => {
  chooseEasyMode();
  const device = await renderWithDevice({
    route: routes(timeline),
    url: TIMELINE_URL,
    role: null,
    height: 500,
    fixtures: [fx.member({ userId: TEST_USER.id, role: "caretaker" }), ...world()],
  });
  const tile = await found(() =>
    [...document.querySelectorAll<HTMLAnchorElement>("[data-tile]")].find((a) =>
      a.textContent?.includes(name),
    ),
  );
  await scrollDown();
  tile.click();
  return device;
};

/** The timeline with quick entry's box, a line typed, scrolled down, and the line's Edit tapped where it is. */
const editLine = async (line: string, kind: string) => {
  const device = await renderWithDevice({
    route: routes(timelineWithBox),
    url: TIMELINE_URL,
    height: 500,
    fixtures: world(),
  });
  await userEvent.fill(page.getByRole("textbox", { name: "What happened?" }), line);
  await waitUntil(
    () => document.querySelector<HTMLElement>("[data-quick-card]")?.dataset.quickCard === kind,
    `the ${kind} card`,
  );
  await scrollDown();
  (page.getByRole("button", { name: `Edit "${line.replace(/^t: /, "")}"` }).element() as HTMLElement).click();
  return device;
};

describe("a page opened from a scrolled timeline", () => {
  test("Easy mode's note tile opens the new-note page at its top", async () => {
    const device = await tapTile("A note about");
    await expect.element(page.getByRole("heading", { name: "Entry page" })).toBeVisible();
    expect(device.location()).toBe(`/app/groups/${TEST_GROUP.id}/entries/new?kind=note`);
    expect(scrollY).toBe(0);
  });

  test("a vital tile's sheet keeps the timeline where it was", async () => {
    const device = await tapTile("Blood pressure");
    await expect.element(page.getByRole("dialog")).toBeVisible();
    expect(device.location()).toMatch(/\/timeline\/new\/vital/);
    expect(scrollY).toBe(400);
  });

  test("quick entry's Edit on a to-do opens the to-dos page at its top, under the add sheet", async () => {
    const device = await editLine("t: pick up the walker", "todo");
    await expect.element(page.getByRole("dialog", { name: "Add a todo" })).toBeVisible();
    expect(device.location()).toBe(`/app/groups/${TEST_GROUP.id}/todos/new`);
    expect(scrollY).toBe(0);
  });

  test("quick entry's Edit on a vital opens its sheet with the timeline where it was", async () => {
    const device = await editLine("bp 120/80", "vital");
    await expect.element(page.getByRole("dialog")).toBeVisible();
    expect(device.location()).toMatch(/\/timeline\/new\/vital/);
    // Less the card Edit took away above (the browser's scroll anchoring keeps the rows still), not back at the top.
    expect(scrollY).toBeGreaterThan(200);
  });
});
