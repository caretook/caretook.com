import type { DisplayKind } from "@caretook/data/domain";

import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { onPhone } from "../../../../../test/standInCapture";
import { openTimeline, TIMELINE_URL as T } from "./timelineWorld";

// Today's add menu offers the scan of devices whatever the phone reads, and one that says so a moment after the
// page opens closes no menu a person has already opened.

const phone = vi.hoisted(() => ({
  kinds: [] as readonly DisplayKind[],
  watchers: new Set<() => void>(),
}));
vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
// A phone's keychain with nothing in it: Capacitor's stand-in answers none, and each page would wait 3 s for it.
vi.mock("capacitor-secure-storage-plugin", () => ({
  SecureStoragePlugin: {
    get: () => Promise.reject(new Error("Item with given key does not exist")),
    keys: () => Promise.resolve({ value: [] }),
  },
}));
vi.mock("~/lib/scan/displayRead", async (original) => {
  const { useSyncExternalStore } = await import("react");
  const watch = (watcher: () => void) => {
    phone.watchers.add(watcher);
    return () => void phone.watchers.delete(watcher);
  };
  return {
    ...(await original<Record<string, unknown>>()),
    useDisplayReads: () => useSyncExternalStore(watch, () => phone.kinds),
    useDisplayMissing: () => null,
  };
});

const plus = () => page.getByRole("button", { name: "Add to Today" });
const items = () => [...document.querySelectorAll('[role="menuitem"]')].map((one) => one.textContent);

test("a phone that reads no device has the scan first in today's add menu, and saying later that it does closes nothing", async () => {
  phone.kinds = [];
  onPhone();
  await openTimeline({ url: T, role: "caretaker", fixtures: [] });
  await plus().click();
  await expect.poll(() => items()[0]).toContain("Scan a reading");

  phone.kinds = ["cuff"];
  for (const watcher of phone.watchers) watcher();
  await new Promise((drawn) => requestAnimationFrame(drawn));
  await expect.poll(() => items()[0]).toContain("Scan a reading");
});
