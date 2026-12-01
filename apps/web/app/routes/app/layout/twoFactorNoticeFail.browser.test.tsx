import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";

// The two-factor notice whose chunk can't load (offline, say).

const load = vi.hoisted(() => ({ calls: 0 }));
vi.mock("./TwoFactorNoticeView", () => {
  load.calls++;
  throw new Error("no chunk");
});

test("the page goes on without the notice when its code can't load", async () => {
  await renderWithDevice({ route: PROBE, url: `/app/groups/${TEST_GROUP.id}/timeline`, frame: true });
  await expect.poll(() => load.calls).toBeGreaterThan(0);
  // Counted while it loads: a failed chunk then doesn't reload the page.
  await expect.poll(() => window.optionalChunks).toBe(0);
  await expect.element(page.getByRole("heading", { name: "Probe" })).toBeVisible();
  await expect.element(page.getByRole("banner")).toBeVisible();
  expect(document.querySelector("[data-two-factor-notice]")).toBeNull();
});
