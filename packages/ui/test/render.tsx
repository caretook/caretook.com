// Render a kit component alone (no app): in a router, so links work, at a
// phone's size, in the device's theme or the one given. The page is reset
// after each test (test/setup.ts).

import type { ReactNode } from "react";

import { useLayoutEffect } from "react";
import { createRoutesStub, useLocation } from "react-router";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

export type RenderOptions = { url?: string; width?: number; height?: number; theme?: "light" | "dark" };

let currentLocation = "/";

/** Keeps the router's location for `location()`. */
function LocationProbe() {
  const { pathname, search, hash } = useLocation();
  useLayoutEffect(() => {
    currentLocation = `${pathname}${search}${hash}`;
  }, [pathname, search, hash]);
  return null;
}

/** Render `element` in a router at `url` (default `/`): its screen and the location it has reached. */
export const renderInRouter = async (element: ReactNode, options: RenderOptions = {}) => {
  await page.viewport(options.width ?? 420, options.height ?? 900);
  if (options.theme) document.documentElement.dataset.theme = options.theme;
  const url = options.url ?? "/";
  const Stub = createRoutesStub([
    {
      path: "*",
      Component: () => (
        <>
          <LocationProbe />
          {element}
        </>
      ),
    },
  ]);
  currentLocation = url;
  const screen = await render(<Stub initialEntries={[url]} />);
  return { screen, location: () => currentLocation };
};

/** Undo what a render set on the page (test/setup.ts, after each test). */
export const resetPage = () => {
  delete document.documentElement.dataset.theme;
};
