import { afterEach, describe, expect, test, vi } from "vitest";
import { dismissToast, toast } from "~/components/ui";
import { page, userEvent } from "vitest/browser";
import { waitingWorker, type WaitingWorker } from "~/lib/app-shell/serviceWorkerRegister";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";

// The update notice (a toast from the frame, no time limit): a new service
// worker has installed and waits; Reload asks it to take over
// (lib/app-shell/serviceWorker.ts).

const show = (width?: number) =>
  renderWithDevice({
    route: PROBE,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    width,
    fixtures: [fx.note({ text: "Slept well" })],
  });

const rect = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();

/** A waiting worker that records what the page posts to it (it never activates). */
const fakeWaiting = () =>
  Object.assign(new EventTarget(), {
    state: "installed",
    postMessage: vi.fn(),
  }) as unknown as WaitingWorker & {
    postMessage: ReturnType<typeof vi.fn>;
  };

afterEach(() => waitingWorker.set(null));

describe("the update notice", () => {
  test("is hidden while no new version waits", async () => {
    await show();
    await expect.element(page.getByText("Slept well")).toBeVisible();
    expect(document.querySelector("[data-update-notice]")).toBeNull();
  });

  test("shows when a new version is waiting, and Reload posts skip-waiting", async () => {
    await show();
    const worker = fakeWaiting();
    waitingWorker.set(worker);
    const notice = page.getByRole("alertdialog", { name: "A new version is ready" });
    await expect.element(notice).toBeVisible();
    const reload = notice.getByRole("button", { name: "Reload" });
    await userEvent.click(reload);
    expect(worker.postMessage).toHaveBeenCalledWith("skip-waiting");
    // Waiting for the new version to take over: the notice goes, so Reload can't post twice.
    await expect.element(notice).not.toBeInTheDocument();
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
  });

  test("shows on a worker that was already waiting when the frame mounted", async () => {
    waitingWorker.set(fakeWaiting());
    await show();
    await expect.element(page.getByRole("alertdialog")).toBeVisible();
  });

  test("goes when the waiting worker is gone", async () => {
    waitingWorker.set(fakeWaiting());
    await show();
    const notice = page.getByRole("alertdialog", { name: "A new version is ready" });
    await expect.element(notice).toBeVisible();
    waitingWorker.set(null);
    await expect.element(notice).not.toBeInTheDocument();
  });

  test("at 420 it sits just above the tab bar, clear of the Jot circle", async () => {
    waitingWorker.set(fakeWaiting());
    await show(420);
    const notice = page.getByRole("alertdialog", { name: "A new version is ready" });
    await expect.element(notice).toBeVisible();
    const bar = rect("nav[data-tab-bar]");
    const circle = rect("[data-tab-bar-jot]");
    expect(bar?.height, "the tab bar").toBeGreaterThan(0);
    const t = notice.element().getBoundingClientRect();
    // The circle rises 15.2px over the bar's top; the toast clears it by a small gap.
    expect(t.bottom).toBeLessThanOrEqual(circle?.top ?? 0);
    expect((bar?.top ?? 0) - t.bottom).toBeGreaterThan(0);
    expect((bar?.top ?? 0) - t.bottom).toBeLessThanOrEqual(24);
  });

  test.each([640, 1280])(
    "at %i, with no tab bar, it sits near the bottom edge, beside the corner Jot button",
    async (width) => {
      waitingWorker.set(fakeWaiting());
      await show(width);
      const notice = page.getByRole("alertdialog", { name: "A new version is ready" });
      await expect.element(notice).toBeVisible();
      expect(rect("nav[data-tab-bar]")?.height ?? 0, "the tab bar").toBe(0);
      const t = notice.element().getBoundingClientRect();
      expect(innerHeight - t.bottom).toBeGreaterThan(0);
      expect(innerHeight - t.bottom).toBeLessThanOrEqual(24);

      // A toast as wide as the region allows still stops short of the corner button.
      waitingWorker.set(null);
      await expect.element(notice).not.toBeInTheDocument();
      const id = toast({ message: "A long message ".repeat(12), timeout: null });
      const wide = page.getByRole("alertdialog");
      await expect.element(wide).toBeVisible();
      const w = wide.element().getBoundingClientRect();
      const corner = rect("[data-jot-corner]");
      expect(corner?.width, "the corner Jot button").toBeGreaterThan(0);
      expect(w.right).toBeLessThanOrEqual(corner?.left ?? 0);
      expect(innerHeight - w.bottom).toBeLessThanOrEqual(24);
      dismissToast(id);
    },
  );
});
