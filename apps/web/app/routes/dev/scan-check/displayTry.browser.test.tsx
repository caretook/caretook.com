import type * as DisplayTryModule from "./displayTry";
import type { ArmRead, DisplayTryResult, KeptPhoto, PhotoTaken } from "./displayTry";

import { beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { DISPLAY_TRY_KIND } from "./displayTryNames";
import { DisplayTry } from "./displayTryScreen";

const phone = {
  take: (): Promise<PhotoTaken> => Promise.resolve({ ok: true, by: "phone" }),
  read: (_way: string): Promise<ArmRead> => Promise.resolve({ rows: [] }),
  kept: [] as DisplayTryResult[],
  photos: [] as KeptPhoto[],
};
vi.mock("./displayTry", async (original) => ({
  ...(await original<typeof DisplayTryModule>()),
  takePhoto: () => phone.take(),
  readWay: (way: string) => phone.read(way),
  dropStill: () => Promise.resolve(),
  keepPhoto: (note: KeptPhoto) => Promise.resolve(phone.photos.push(structuredClone(note)) > 0),
  kept: (build: string) =>
    Promise.resolve({
      result: { kind: DISPLAY_TRY_KIND, build, snaps: {}, tallies: {}, failed: {} },
      setAside: false,
    }),
  photosOutOfBackups: () => Promise.resolve(null),
  keep: (result: DisplayTryResult) => Promise.resolve(void phone.kept.push(structuredClone(result))),
}));

// The display try with a stand-in for the phone's camera screen and its photo: a used photo always reaches the
// readings page, a photo that fails or a way that never answers holds no one, and only counts are kept. The
// numbers here are made up.

const button = (name: string | RegExp) => page.getByRole("button", { name });
beforeEach(() => {
  phone.take = () => Promise.resolve({ ok: true, by: "phone" });
  phone.read = () => Promise.resolve({ rows: [] });
  phone.kept = [];
  phone.photos = [];
});

test("a photo that fails is counted by its kind and said; a closed camera is neither", async () => {
  phone.take = () => Promise.resolve({ failed: "noPixels" });
  await render(<DisplayTry onBack={() => {}} />);
  await button("Take a photo").click();
  await expect.element(page.getByRole("status").getByText(/noPixels/)).toBeVisible();
  expect(phone.kept.at(-1)?.failed).toEqual({ noPixels: 1 });
  phone.take = () => Promise.resolve({ failed: "cancelled" });
  await button("Take a photo").click();
  await expect.element(page.getByRole("status")).not.toBeInTheDocument();
  expect(phone.kept.at(-1)?.failed).toEqual({ noPixels: 1 });
  await expect.element(button("Take a photo")).toBeEnabled();
});

test("a camera screen that never answers can be left", async () => {
  phone.take = () => new Promise(() => {});
  await render(<DisplayTry onBack={() => {}} />);
  await button("Take a photo").click();
  await button("Start over").click();
  await expect.element(button("Take a photo")).toBeEnabled();
});

test("a used photo reaches the readings page even when every way fails, and can be counted", async () => {
  phone.read = () => Promise.resolve({ failed: "read" });
  await render(<DisplayTry onBack={() => {}} />);
  await button("Take a photo").click();
  await expect.element(page.getByRole("heading", { name: "What each way read" })).toBeVisible();
  await button("Count it, next photo").click();
  await expect.poll(() => phone.kept.at(-1)?.tallies["thermometer real"]?.still?.failed).toBe(1);
});

test("each way shows as it comes, one still unread holds no one, and only counts are kept", async () => {
  phone.take = () => Promise.resolve({ ok: true, by: "library" });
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
  await button("Take a photo").click();
  await expect.element(page.getByText("128")).toBeVisible();
  // The last way never answers: the person can still throw the photo away.
  await expect.element(button("Reading…")).toBeDisabled();
  await button("Throw this one away").click();
  await expect.element(button("Take a photo")).toBeEnabled();
  expect(phone.kept.at(-1)?.snaps).toEqual({});
  expect(phone.kept.at(-1)?.stills).toEqual({ library: 1 });

  phone.read = (way) => Promise.resolve(way === "still" ? { rows: ["128", "74"] } : { rows: [] });
  await button("Take a photo").click();
  await button("All right").click();
  await button("Count it, next photo").click();
  await expect.poll(() => phone.kept.at(-1)?.keptPhotos).toBe(1);
  const last = phone.kept.at(-1);
  expect(last?.snaps).toEqual({ "cuff real": 1 });
  expect(last?.tallies["cuff real"]?.still?.allRight).toBe(1);
  expect(last?.tallies["cuff real"]?.thickDark?.nothing).toBe(1);
  expect(JSON.stringify(last)).not.toMatch(/128|74/);
  // The counted photo is kept with what was said of it, and nothing that was read; the one thrown away is not.
  expect(last?.keptPhotos).toBe(1);
  expect(phone.photos).toHaveLength(1);
  expect(phone.photos[0]).toMatchObject({
    device: "cuff",
    real: true,
    outcomes: { still: "allRight", raw: "nothing" },
  });
  // Its random id may hold those digits by chance.
  expect(JSON.stringify(phone.photos.map((photo) => ({ ...photo, id: "" })))).not.toMatch(/128|74/);
});
