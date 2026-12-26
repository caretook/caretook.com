import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter, renderWithDevice } from "../../../test/device";
import { TEST_GROUP } from "../../../test/fixtures";
import { advanceStartup, resetStartup, STARTUP_BAR_LABEL, STARTUP_WORDS } from "~/lib/sync/startup";
import { AppLoading } from "~/components/brand";
import { PAGE_LOADING_SLOW_AFTER } from "~/components/ui";
import { FIRST_SYNC_RECONNECT_AFTER_MS, FIRST_SYNC_RELOAD_AFTER_MS } from "~/lib/sync/firstSyncRecovery";
import { FirstSyncPending } from "./index";

// A new device's slow first sync (lib/sync/firstSync.ts) shows the frame's
// full-page loader (`ui/PageLoading`, B-908) at the startup's sync step
// (B-957), keeping the hook the first-sync browser check watches; once the
// first sync is done it reruns the loaders.

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetStartup();
});

const actions = () => ({
  connected: () => true,
  hung: () => false,
  downloaded: () => null,
  reconnect: vi.fn(),
  mayReload: () => true,
  reloadIn: () => null,
  reload: vi.fn(),
});
const mark = () => document.querySelector("main svg")!.getBoundingClientRect();

const syncing = () => page.getByRole("status", { name: STARTUP_WORDS.sync });

describe("FirstSyncPending", () => {
  test("renders through the page loader, at the syncing step, then shows the percentage as the sync advances", async () => {
    await renderInRouter(<FirstSyncPending />, { url: "/app" });
    await expect.element(syncing()).toBeInTheDocument();
    const main = document.querySelector("main[data-first-sync-pending]");
    expect(main).not.toBeNull();
    expect(main?.hasAttribute("data-page-loading")).toBe(true);
    expect(main?.querySelector("svg")).not.toBeNull();
    await expect.element(page.getByRole("progressbar", { name: STARTUP_BAR_LABEL })).toBeInTheDocument();
    // No download yet: the step only, no percentage.
    expect(document.querySelector("[data-loading-detail]")).toBeNull();

    // A first sync in progress shows its percentage, the bar moving with it.
    advanceStartup("sync", 0.4);
    await expect.poll(() => document.querySelector("[data-loading-detail]")?.textContent).toBe("40%");
    const value = () => Number(document.querySelector("progress")?.getAttribute("value"));
    const before = value();
    advanceStartup("sync", 0.8);
    await expect.poll(() => document.querySelector("[data-loading-detail]")?.textContent).toBe("80%");
    expect(value()).toBeGreaterThan(before);
  });

  test("once the first sync is done, it reruns the loaders", async () => {
    let loads = 0;
    await renderWithDevice({
      route: {
        path: "/app/groups/:groupId/*",
        module: {
          clientLoader: () => ++loads,
          default: () => <FirstSyncPending />,
        },
      },
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      firstSyncDone: true,
    });
    await expect.poll(() => loads).toBeGreaterThanOrEqual(2);
  });

  // B-2845: the change from the start-up screen flashed.
  test("it carries the start-up screen on: shown at once, the mark in the same place, the frame hidden until it's slow", async () => {
    const start = await renderInRouter(<AppLoading />, { url: "/app" });
    await expect.poll(() => document.querySelector("main svg")).not.toBeNull();
    advanceStartup("sync", 1);
    await expect.poll(() => document.querySelector("[data-loading-detail]")?.textContent).toBe("100%");
    const before = mark();
    await start.screen.unmount();

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await renderInRouter(
      <>
        <header>The frame</header>
        <FirstSyncPending actions={actions()} />
      </>,
      { url: "/app" },
    );
    const main = () => document.querySelector("main[data-first-sync-pending]")!;
    await expect.poll(main).not.toBeNull();
    expect(getComputedStyle(main()).animationName).toBe("none");
    expect(getComputedStyle(main()).visibility).toBe("visible");
    const frame = () => getComputedStyle(document.querySelector("header")!).visibility;
    expect(frame()).toBe("hidden");
    expect({ x: mark().x, y: mark().y }).toEqual({ x: before.x, y: before.y });

    await vi.advanceTimersByTimeAsync(PAGE_LOADING_SLOW_AFTER);
    await expect.poll(frame).toBe("visible");
    expect({ x: mark().x, y: mark().y }).toEqual({ x: before.x, y: before.y });
  });

  test("stuck at 100%, it reconnects, then reloads; a download that moves starts the wait again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const a = actions();
    await renderInRouter(<FirstSyncPending actions={a} />, { url: "/app" });
    await expect.element(syncing()).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(FIRST_SYNC_RECONNECT_AFTER_MS - 1);
    advanceStartup("sync", 1);
    await expect.poll(() => document.querySelector("[data-loading-detail]")?.textContent).toBe("100%");
    await vi.advanceTimersByTimeAsync(FIRST_SYNC_RECONNECT_AFTER_MS - 1);
    expect(a.reconnect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(a.reconnect).toHaveBeenCalledTimes(1);
    expect(a.reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(FIRST_SYNC_RELOAD_AFTER_MS);
    expect(a.reload).toHaveBeenCalledTimes(1);
  });

  test("shows a slow sync's numbers in staging's web app, never in production", async () => {
    const line = () => document.querySelector("[data-first-sync-numbers]");
    vi.stubEnv("BUILD_TARGET", "web");
    vi.stubEnv("APP_ENV", "production");
    // The page opened long ago.
    vi.spyOn(performance, "timeOrigin", "get").mockReturnValue(0);
    const store = await renderInRouter(<FirstSyncPending actions={actions()} />, { url: "/app" });
    await expect.element(syncing()).toBeInTheDocument();
    expect(line()).toBeNull();
    await store.screen.unmount();
    vi.stubEnv("APP_ENV", "staging");
    await renderInRouter(<FirstSyncPending actions={actions()} />, { url: "/app" });
    await expect.poll(() => line()?.textContent).toMatch(/^Open \d+ s.* · 0 pieces, .* · database /);
    expect(line()?.getAttribute("aria-hidden")).toBe("true");
  });

  test("once slow it offers Try again, which reloads", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const a = actions();
    await renderInRouter(<FirstSyncPending actions={a} />, { url: "/app" });
    await expect.element(syncing()).toBeInTheDocument();
    const again = page.getByRole("button", { name: "Try again" });
    await expect.element(again).not.toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(PAGE_LOADING_SLOW_AFTER);
    await userEvent.click(again);
    expect(a.reload).toHaveBeenCalledTimes(1);
  });
});
