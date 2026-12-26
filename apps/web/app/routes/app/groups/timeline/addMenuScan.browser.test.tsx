import type { DisplayKind } from "@caretook/data/domain";

import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { onPhone } from "../../../../../test/standInCapture";
import { openTimeline, TIMELINE_URL as T } from "./timelineWorld";

// Today's add menu on a phone that says a moment after the page opens that it reads devices: the menu a person
// has already opened stays open, and gains the scan the next time it opens.

const phone = vi.hoisted(() => ({
  kinds: [] as readonly DisplayKind[],
  watchers: new Set<() => void>(),
}));
vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("~/lib/scan/displayRead", async (original) => {
  const { useSyncExternalStore } = await import("react");
  const watch = (watcher: () => void) => {
    phone.watchers.add(watcher);
    return () => void phone.watchers.delete(watcher);
  };
  return {
    ...(await original<Record<string, unknown>>()),
    useDisplayKinds: () => useSyncExternalStore(watch, () => phone.kinds),
    useDisplayMissing: () => null,
  };
});

const plus = () => page.getByRole("button", { name: "Add to Today" });
const items = () => [...document.querySelectorAll('[role="menuitem"]')].map((one) => one.textContent);

test("the phone saying it reads devices doesn't close today's add menu under the finger", async () => {
  phone.kinds = [];
  onPhone();
  await openTimeline({ url: T, role: "caretaker", fixtures: [] });
  await plus().click();
  await expect.poll(() => items().length).toBeGreaterThan(0);
  expect(items()[0]).not.toContain("Scan a reading");

  phone.kinds = ["cuff"];
  for (const watcher of phone.watchers) watcher();
  // Open still, and the scan stands first in it.
  await expect.poll(() => items()[0]).toContain("Scan a reading");
});
