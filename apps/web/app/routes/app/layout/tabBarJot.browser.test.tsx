import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { Button, clearToasts, toast } from "~/components/ui";
import { SETUP_FLOW_STATE } from "~/lib/app-shell/setupFlow";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { rgba } from "@caretook/ui/test";
import { renderInRouter, renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP } from "../../../../test/fixtures";
import { expectGhostHover } from "../../../../test/ghostHover";
import { PROBE } from "../../../../test/probe";

// The Jot circle in the phone tab bar: between the two halves of the
// sections, raised above the bar, the phone's way to open the Jot sheet.
// From `sm` the same button is fixed lower right instead (B-1129), and the
// header has none. Each half has its own pill. A Viewer, who can't log, has
// neither, nor the keys.

const G = `/app/groups/${TEST_GROUP.id}`;

const open = (options: Parameters<typeof renderWithDevice>[0] = {}) =>
  renderWithDevice({
    route: PROBE,
    url: `${G}/timeline`,
    frame: true,
    width: 420,
    fixtures: [fx.note({ text: "Slept well" })],
    ...options,
  });

const bar = () => document.querySelector<HTMLElement>("nav[data-tab-bar]");
const circle = () => page.getByRole("button", { name: JOT, exact: true });
const headerJot = () => document.querySelector("body header [data-region='search'] button");
const cornerJot = () => document.querySelector<HTMLElement>("[data-jot-corner]");
const shown = (el: Element | null) =>
  !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0;
/** The bar's links and its button, in DOM order, by name. */
const barOrder = () =>
  [...(bar()?.querySelectorAll("a, button") ?? [])].map((el) => el.getAttribute("aria-label"));

/** The layers of an element's computed box-shadow, each colour as sRGB and alpha. */
const shadows = (el: Element) => {
  const value = getComputedStyle(el).boxShadow;
  if (value === "none") return [];
  // Commas outside a colour's parentheses separate the layers.
  return value.split(/,(?![^(]*\))/).map((layer) => {
    const color = layer.match(/[a-z]+\([^)]*\)/)![0];
    return { geometry: layer.replace(color, "").trim(), color: rgba(color) };
  });
};

/** The bar's computed background is at least 85% opaque, so list text does not read through it. */
const expectOpaqueBar = () => {
  const m = getComputedStyle(bar()!).backgroundColor.match(/\/\s*([\d.]+)(%?)\s*\)|,\s*([\d.]+)\s*\)$/);
  const raw = (m ? (m[1] ?? m[3]) : undefined) ?? "1";
  const alpha = m?.[2] ? parseFloat(raw) / 100 : parseFloat(raw);
  expect(alpha).toBeGreaterThanOrEqual(0.85 - 0.01);
};

describe("the Jot circle", () => {
  test.each([
    // Each look once and each width once: the rim is one rule, not one per pair.
    ["light", 420],
    ["dark", 640],
  ] as const)(
    "in %s at %i the Jot button's only shadow is its grey rim, and a Button beside it has none",
    async (theme, width) => {
      await open({ theme, width });
      await expect.element(circle()).toBeVisible();
      const painted = shadows(circle().element()).filter((s) => s.color[3] > 0);
      expect(painted.map((s) => s.geometry)).toEqual(["0px 0px 0px 1.5px"]);
      const [r, g, b] = painted[0]!.color;
      expect([g, b], "no hue in the rim").toEqual([r, r]);

      await renderInRouter(
        <>
          <Button>Plain</Button>
          <Button variant="primary">Primary</Button>
        </>,
        { theme },
      );
      for (const name of ["Plain", "Primary"]) {
        const button = page.getByRole("button", { name });
        await expect.element(button).toBeVisible();
        expect(
          shadows(button.element()).filter((s) => s.color[3] > 0),
          `${name}, ${theme}`,
        ).toEqual([]);
      }
    },
  );

  test("in dark the bar's computed background is at least 85% opaque, so list text does not read through it", async () => {
    await open({ theme: "dark" });
    await expect.element(circle()).toBeVisible();
    expectOpaqueBar();
  });

  test("at 420 in light: between Timeline and Planner and Medications and Providers, raised 15.2px and whole, a 68px button named Jot that opens the Jot sheet; the corner button and a header button are not there; the bar's computed background is at least 85% opaque, so list text does not read through it", async () => {
    await open();
    await expect.element(circle()).toBeVisible();
    expectOpaqueBar();
    expect(barOrder()).toEqual(["Timeline", "Planner", JOT, "Medications", "Providers"]);
    const button = circle().element();
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("title")).toBe(JOT);
    const c = button.getBoundingClientRect();
    const b = bar()!.getBoundingClientRect();
    expect(c.width).toBeCloseTo(68, 0);
    expect(c.height).toBeCloseTo(68, 0);
    // Raised 15.2px above the bar's top edge, and not clipped there: its top is its own.
    expect(b.top - c.top).toBeCloseTo(15.2, 0);
    // So over the 48px bar it runs about 5px past the bottom edge.
    expect(c.bottom - b.bottom).toBeCloseTo(4.8, 0);
    expect(button.contains(document.elementFromPoint(c.left + c.width / 2, c.top + 6))).toBe(true);
    // Centred between the halves.
    expect(Math.abs(c.left + c.width / 2 - (b.left + b.width / 2))).toBeLessThan(2);

    expect(shown(cornerJot()), "the corner button at 420").toBe(false);
    expect(headerJot(), "a header Jot button at 420").toBeNull();

    // Hovered, the kit's ghost fill (B-1574).
    // At rest the disc fills the button. The page's pointer outlives a test
    // file: an earlier one that tapped the circle leaves it over this spot, so
    // the circle renders hovered (disc at 0.85). Move it off, then wait out the
    // shrink's transition (B-2057).
    const disc = button.querySelector("[data-jot-icon]")!;
    await userEvent.unhover(button);
    await expect.poll(() => disc.getBoundingClientRect().width).toBeCloseTo(c.width, 0);
    await expectGhostHover(button);
    // And the fill shows: hovered, the disc draws inside the button, leaving a
    // ring of it (B-1657), while the button keeps its size.
    await userEvent.hover(button);
    await expect.poll(() => c.width - disc.getBoundingClientRect().width).toBeGreaterThanOrEqual(8);
    expect(button.getBoundingClientRect().width).toBeCloseTo(68, 0);
    expect(button.getBoundingClientRect().height).toBeCloseTo(68, 0);
    await userEvent.unhover(button);

    await userEvent.click(circle());
    await expect.element(page.getByRole("dialog", { name: JOT })).toBeVisible();
  });

  test("at 640 a 56px Jot button fixed 24px from the lower right corner, no header button, no tab bar, and a toast near the bottom edge clears it", async () => {
    const width = 640;
    await open({ width });
    await expect.element(circle()).toBeVisible();
    const button = circle().element();
    expect(button).toBe(cornerJot());
    expect(headerJot(), `a header Jot button at ${width}`).toBeNull();
    expect(shown(bar()), `the tab bar at ${width}`).toBe(false);
    expect(getComputedStyle(button).position).toBe("fixed");
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.textContent?.trim(), "no text beside it").toBe("");
    const r = button.getBoundingClientRect();
    expect(r.width).toBeCloseTo(56, 0);
    expect(r.height).toBeCloseTo(56, 0);
    expect(document.documentElement.clientWidth - r.right).toBeCloseTo(24, 0);
    expect(innerHeight - r.bottom).toBeCloseTo(24, 0);

    toast({ message: `Saved at ${width}`, timeout: null });
    const shownToast = page.getByRole("alertdialog", { name: `Saved at ${width}` });
    await expect.element(shownToast).toBeVisible();
    // Beside it, not over it: the region's width stops short of the button on both sides.
    const t = shownToast.element().getBoundingClientRect();
    expect(t.bottom <= r.top || t.right <= r.left, `the toast clears the button at ${width}`).toBe(true);
    expect(innerHeight - t.bottom).toBeLessThanOrEqual(24);

    await userEvent.click(circle());
    await expect.element(page.getByRole("dialog", { name: JOT })).toBeVisible();
    // It never times out, and toasts stack: the next test measures its own alone.
    clearToasts();
  });

  test.each([
    ["/timeline", "Timeline"],
    ["/providers", "Providers"],
  ])("at %s the shown pill is in %s's half, over it; the other half's is faded", async (path, section) => {
    await open({ url: `${G}${path}` });
    await expect.element(circle()).toBeVisible();
    const link = bar()!.querySelector<HTMLElement>(`a[aria-label="${section}"]`)!;
    expect(link.getAttribute("aria-current")).toBe("page");
    const pills = [...bar()!.querySelectorAll<HTMLElement>("[data-tab-bar-indicator]")];
    expect(pills.length).toBe(2);
    const current = pills.filter((p) => p.hasAttribute("data-current"));
    expect(current.length).toBe(1);
    const pill = current[0]!;
    expect(pill.closest("[data-tab-bar-half]")).toBe(link.closest("[data-tab-bar-half]"));
    await expect
      .poll(() => pill.getBoundingClientRect().left - link.getBoundingClientRect().left)
      .toBeCloseTo(0, 0);
    await expect.poll(() => getComputedStyle(pill).opacity).toBe("1");
    const other = pills.find((p) => p !== pill)!;
    await expect.poll(() => getComputedStyle(other).opacity).toBe("0");
  });

  test("a Viewer at 640: no fixed Jot button", async () => {
    await open({ role: "viewer", width: 640 });
    await expect.element(page.getByText(/· reader/)).toBeVisible();
    expect(cornerJot(), "the corner button at 640").toBeNull();
    expect(circle().query()).toBeNull();
  });

  test("a Viewer at 420: no Jot tab, and the four sections fill the bar evenly; a Viewer's / and Cmd/Ctrl+K open nothing", async () => {
    await open({ role: "viewer" });
    await expect.element(page.getByText(/· reader/)).toBeVisible();
    await expect.poll(() => barOrder()).toEqual(["Timeline", "Planner", "Medications", "Providers"]);
    expect(circle().query()).toBeNull();
    const nav = bar()!;
    expect(nav.querySelector("[data-tab-bar-jot]")).toBeNull();
    const b = nav.getBoundingClientRect();
    const [first, second, third, fourth] = [...nav.querySelectorAll<HTMLElement>("a")].map((a) =>
      a.getBoundingClientRect(),
    );
    if (!first || !second || !third || !fourth) throw new Error("four tab links");
    for (const r of [second, third, fourth]) expect(r.width).toBeCloseTo(first.width, 0);
    // Edge to edge inside the bar's 2px padding, with no gap between the halves.
    const left = first.left - b.left;
    const right = b.right - fourth.right;
    const gap = third.left - second.right;
    expect(left).toBeCloseTo(2, 0);
    expect(right).toBeCloseTo(2, 0);
    expect(gap).toBeCloseTo(0, 0);
    const settled = () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const sheet = () => document.querySelector("[role=dialog] [data-quick-entry]");
    for (const keys of ["/", "{Meta>}k{/Meta}", "{Control>}k{/Control}"]) {
      await userEvent.keyboard(keys);
      await settled();
      expect(sheet(), `${keys} as a Viewer`).toBeNull();
    }
  });

  test("a Caretaker's / and Cmd/Ctrl+K open Jot", async () => {
    await open({ role: "caretaker" });
    await expect.element(circle()).toBeVisible();
    for (const keys of ["/", "{Meta>}k{/Meta}", "{Control>}k{/Control}"]) {
      await userEvent.keyboard(keys);
      await expect.element(page.getByRole("dialog", { name: JOT })).toBeVisible();
      closeQuickEntry();
      await expect.element(page.getByRole("dialog", { name: JOT })).not.toBeInTheDocument();
    }
  });

  test.each([420, 640])(
    "at %i a setup page, a welcome page and a condition sheet opened from setup have no tab bar, spacer or Jot button; the timeline does again",
    async (width) => {
      const spacer = () => document.querySelector("[data-tab-bar-spacer]");
      const places = [
        { url: `${G}/setup/profile` },
        { url: `${G}/welcome` },
        { url: `${G}/profile/conditions/new`, state: SETUP_FLOW_STATE },
      ];
      for (const { url, state } of places) {
        const view = await open({ url, width, state });
        await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(bar(), `a tab bar at ${url}`).toBeNull();
        expect(spacer(), `a spacer at ${url}`).toBeNull();
        expect(document.querySelector("[data-tab-bar-jot]"), `the circle at ${url}`).toBeNull();
        expect(cornerJot(), `the corner button at ${url}`).toBeNull();
        await view.screen.unmount();
      }
      await open({ width });
      await expect.element(circle()).toBeVisible();
    },
  );

  test("easy mode has no tab bar, so no circle", async () => {
    await open({ role: "easy_viewer" });
    await expect.element(page.getByRole("link", { name: "Search this care group" })).toBeVisible();
    expect(bar()).toBeNull();
    expect(circle().query()).toBeNull();
  });
});
