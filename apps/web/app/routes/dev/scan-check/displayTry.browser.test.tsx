import type * as DisplayTryModule from "./displayTry";
import type { ArmRead, DisplayTryResult, SnapRead } from "./displayTry";

import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { capture, onPhone } from "../../../../test/standInCapture";
import { DisplayTry } from "./displayTryScreen";

vi.mock("@capacitor/core", () => import("../../../../test/standInCapture"));
const phone = {
  snap: (): Promise<SnapRead> => Promise.resolve({ ok: true, by: "scanner" }),
  read: (_way: string): Promise<ArmRead> => Promise.resolve({ rows: [] }),
  kept: [] as DisplayTryResult[],
  dropped: 0,
};
vi.mock("./displayTry", async (original) => ({
  ...(await original<typeof DisplayTryModule>()),
  snapDisplay: () => phone.snap(),
  readWay: (way: string) => phone.read(way),
  dropStill: () => Promise.resolve(void (phone.dropped += 1)),
  kept: (build: string) =>
    Promise.resolve({ kind: "caretook-display-try", build, snaps: {}, tallies: {}, failed: {} }),
  keep: (result: DisplayTryResult) => Promise.resolve(void phone.kept.push(structuredClone(result))),
}));

// The display try with a stand-in camera and a stand-in still: a photo that fails leaves a camera to try again
// with, a way that never answers holds nothing, and only counts are kept. The numbers here are made up.

const button = (name: string | RegExp) => page.getByRole("button", { name });
beforeEach(() => {
  capture.reset();
  phone.snap = () => Promise.resolve({ ok: true, by: "scanner" });
  phone.read = () => Promise.resolve({ rows: [] });
  phone.kept = [];
  phone.dropped = 0;
});

test("a photo that fails is counted by its kind, said, and the camera starts again", async () => {
  onPhone();
  phone.snap = () => Promise.resolve({ failed: "photo TestDomain 7" });
  await render(<DisplayTry onBack={() => {}} />);
  await expect.element(button("Take the photo")).toBeEnabled();
  await button("Take the photo").click();
  await expect.element(page.getByRole("status").getByText(/photo TestDomain 7/)).toBeVisible();
  expect(phone.kept.at(-1)?.failed).toEqual({ "photo TestDomain 7": 1 });
  // The camera runs again, and the next photo can be taken.
  await expect.poll(() => capture.running).toBe(true);
  await expect.element(button("Take the photo")).toBeEnabled();
});

test("a photo still being taken can be left", async () => {
  onPhone();
  phone.snap = () => new Promise(() => {});
  await render(<DisplayTry onBack={() => {}} />);
  await button("Take the photo").click();
  await button("Stop").click();
  await expect.element(button("Take the photo")).toBeEnabled();
});

test("each way shows as it comes, one still unread holds no one, and only counts are kept", async () => {
  onPhone();
  phone.snap = () => Promise.resolve({ ok: true, by: "own" });
  phone.read = (way) =>
    way === "still"
      ? Promise.resolve({ rows: ["128", "74"] })
      : way === "raw"
        ? Promise.resolve({ failed: "timeout" })
        : way === "thickDark"
          ? Promise.resolve({ rows: [] })
          : new Promise(() => {});
  await render(<DisplayTry onBack={() => {}} />);
  await button("BP cuff").click();
  await button("Take the photo").click();
  await expect.element(page.getByText("128")).toBeVisible();
  // The last way never answers: the person can still throw the photo away.
  await expect.element(button("Reading…")).toBeDisabled();
  await button("Throw this one away").click();
  await expect.element(button("Take the photo")).toBeEnabled();
  expect(phone.kept.at(-1)?.snaps).toEqual({});
  expect(phone.kept.at(-1)?.stills).toEqual({ own: 1 });

  phone.read = (way) => Promise.resolve(way === "still" ? { rows: ["128", "74"] } : { rows: [] });
  await button("Take the photo").click();
  await button("All right").click();
  await button("Count it, next photo").click();
  const last = phone.kept.at(-1);
  expect(last?.snaps).toEqual({ "cuff real": 1 });
  expect(last?.tallies["cuff real"]?.still?.allRight).toBe(1);
  expect(last?.tallies["cuff real"]?.thickDark?.nothing).toBe(1);
  expect(JSON.stringify(last)).not.toMatch(/128|74/);
});
