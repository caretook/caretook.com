import type { ContextType } from "react";
import type { RouteObject } from "react-router";
import type { DeviceRoute } from "../../../../../test/device";

import { useContext, useLayoutEffect } from "react";
import {
  createBrowserRouter,
  RouterContextProvider,
  RouterProvider,
  UNSAFE_DataRouterContext,
  UNSAFE_FrameworkContext,
} from "react-router";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { renderWithDevice } from "../../../../../test/device";
import { found, waitUntil } from "../../../../../test/found";
import * as timeline from "../timeline/route";
import { rowWith, TIMELINE_URL, world } from "../timeline/timelineWorld";
import * as entryRoute from "./route";

// The entry page's Back, on an entry opened from a filtered, scrolled
// timeline, in a router on the browser's own history (the step back reads
// its index): it steps back to that timeline, its filters kept, never
// pushing a fresh one.

const FILTERED = `${TIMELINE_URL}?kind=note`;

let dataRouter: ContextType<typeof UNSAFE_DataRouterContext> = null;
let framework: ContextType<typeof UNSAFE_FrameworkContext>;
/** Keeps the device's routes and framework context, to run them again in a browser router. */
function Contexts() {
  const ofRouter = useContext(UNSAFE_DataRouterContext);
  const ofFramework = useContext(UNSAFE_FrameworkContext);
  useLayoutEffect(() => {
    dataRouter = ofRouter;
    framework = ofFramework;
  }, [ofRouter, ofFramework]);
  return null;
}
const Timeline = timeline.default;
function TimelineKeepingContexts(props: Parameters<typeof Timeline>[0]) {
  return (
    <>
      <Contexts />
      <Timeline {...props} />
    </>
  );
}
const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", module: { ...timeline, default: TimelineKeepingContexts } },
  { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute },
];

const here = () => `${window.location.pathname}${window.location.search}`;
const historyIdx = () => (window.history.state as { idx?: number } | null)?.idx;

describe("the entry page's Back to the timeline it came from", () => {
  const start = { state: null as unknown, url: "" };
  let router: ReturnType<typeof createBrowserRouter> | null = null;
  beforeEach(() => {
    start.state = window.history.state as unknown;
    start.url = window.location.href;
  });
  afterEach(() => {
    router?.dispose();
    router = null;
    window.history.replaceState(start.state, "", start.url);
  });

  test("steps back to the filtered timeline instead of pushing a fresh one", async () => {
    const device = await renderWithDevice({ route: ROUTES, url: FILTERED, height: 500, fixtures: world() });
    const routes = dataRouter!.router.routes as RouteObject[];
    const context = framework;
    await device.screen.unmount();
    window.history.replaceState(null, "", FILTERED);
    router = createBrowserRouter(routes, { getContext: () => new RouterContextProvider() });
    await render(
      <UNSAFE_FrameworkContext.Provider value={context}>
        <RouterProvider router={router} />
      </UNSAFE_FrameworkContext.Provider>,
    );
    const row = await found(() => rowWith("Older note 9"));
    await waitUntil(() => document.documentElement.scrollHeight > innerHeight + 400, "a timeline to scroll");
    window.scrollTo(0, 400);
    const opened = historyIdx();
    // Tapped where it is: a pointer click would scroll it into view.
    row.querySelector<HTMLAnchorElement>("a[data-entry-open]")!.click();
    await expect.poll(here).toMatch(/\/entries\/[0-9a-f-]{36}$/);

    const back = page.getByRole("main").getByRole("link", { name: "Timeline", exact: true });
    await expect.element(back).toHaveAttribute("href", FILTERED);
    await userEvent.click(back);
    await expect.poll(here).toBe(FILTERED);
    // The opener's own history entry, not a new one after the entry's.
    expect(historyIdx()).toBe(opened);
    await found(() => rowWith("Older note 9"));
  });
});
