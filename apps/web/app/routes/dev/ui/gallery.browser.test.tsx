import { afterEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { renderWithDevice } from "../../../../test/device";
import { GALLERY } from "./registry";
import * as gallery from "./route";

// /dev/ui on the test device: its loader is the server gate (unit-tested in
// .server/devUi.test.ts), so the route gets its (empty) loader data.

const open = () =>
  renderWithDevice({
    route: { path: "/dev/ui", module: gallery, loaderData: null },
    url: "/dev/ui",
    role: null,
  });

afterEach(() => {
  delete document.documentElement.dataset.theme;
});

describe("the UI gallery", () => {
  // What each example does is its primitive's own test's.
  test("shows one section per registry entry, in order, named by its title; the theme switch works", async () => {
    const { screen } = await open();
    await expect.element(screen.getByRole("heading", { level: 1, name: "UI gallery" })).toBeVisible();
    const ids = [...document.querySelectorAll<HTMLElement>("[data-gallery-section]")].map(
      (s) => s.dataset.gallerySection,
    );
    expect(ids).toEqual(GALLERY.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
    await expect
      .element(screen.getByRole("region", { name: GALLERY.at(-1)?.title ?? "", exact: true }))
      .toBeInTheDocument();
    const body = () => getComputedStyle(document.body).backgroundColor;
    await userEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    const light = body();
    await userEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await expect.poll(body).not.toBe(light);
    await screen.unmount();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
