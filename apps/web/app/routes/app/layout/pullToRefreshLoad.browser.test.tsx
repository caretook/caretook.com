import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { PullToRefresh, STANDALONE_QUERY } from "./PullToRefresh";

// The pull's code (PullToRefreshView.tsx) is its own chunk, loaded in the
// installed app only. Nothing here imports it, so its load is a cold one.

// The setup files fill the browser's default list of 250.
performance.setResourceTimingBufferSize(10_000);

afterEach(() => {
  vi.restoreAllMocks();
});

/** The pull's code has been asked for (the dev server serves each module by its own name). */
const loaded = () =>
  performance.getEntriesByType("resource").some(({ name }) => name.includes("/PullToRefreshView.tsx"));

const touch = (y: number) => new Touch({ identifier: 1, target: document.body, clientX: 200, clientY: y });
const fire = (type: string, y: number) =>
  document.body.dispatchEvent(
    new TouchEvent(type, { touches: [touch(y)], changedTouches: [touch(y)], bubbles: true }),
  );

test("a browser tab never loads it; the installed app does, and the first pull works", async () => {
  await render(<PullToRefresh />);
  expect(loaded()).toBe(false);

  // The same page in the installed app.
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((q) => media(q === STANDALONE_QUERY ? "all" : q));
  const added = vi.spyOn(window, "addEventListener");
  await render(<PullToRefresh />);
  await vi.waitFor(() => expect(added.mock.calls.map(([type]) => type)).toContain("touchstart"));
  expect(loaded()).toBe(true);
  fire("touchstart", 200);
  fire("touchmove", 400);
  await expect.poll(() => document.querySelector("[data-pull-refresh='armed']")).not.toBeNull();
});
