import { afterAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

// The installed app whose pull chunk can't load (offline, say).

const load = vi.hoisted(() => ({ calls: 0 }));
vi.mock("./PullToRefreshView", () => {
  load.calls++;
  throw new Error("no chunk");
});

const media = window.matchMedia.bind(window);
const spy = vi
  .spyOn(window, "matchMedia")
  .mockImplementation((q) => media(q === "(display-mode: standalone)" ? "all" : q));
afterAll(() => spy.mockRestore());

test("the installed app goes on without the pull when its code can't load", async () => {
  const { PullToRefresh } = await import("./PullToRefresh");
  await render(
    <>
      <p>The page</p>
      <PullToRefresh />
    </>,
  );
  await expect.poll(() => load.calls).toBeGreaterThan(0);
  await expect.poll(() => window.optionalChunks).toBe(0);
  await expect.element(page.getByText("The page")).toBeVisible();
});
