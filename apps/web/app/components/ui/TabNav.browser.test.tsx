import { CalendarClock, List } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { useNavigate } from "react-router";
import { afterEach, describe, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { ratio, rgba, surfaceContrast, surfaceOf, textContrast } from "../../../test/contrast";
import { renderInRouter } from "../../../test/device";
import { accentClass, ACCENTS } from "./accents";
import { FormTabs, TabNav } from "./index";

// TabNav's per-tab fields (icon, count, current, replace), its sideways
// scroll, the current pill's place, slide and contrast (FormTabs' too). Its contract (a named nav of
// links, the first claimant current, pending navigation, prefetch) is
// tested in primitives.browser.test.tsx.

const nav = () => page.getByRole("navigation", { name: "Medications tabs" });

let back = () => {};
function BackProbe() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    back = () => void navigate(-1);
  }, [navigate]);
  return null;
}

describe("TabNav", () => {
  test("an icon is hidden from the tab's name, and a count is part of it", async () => {
    await renderInRouter(
      <TabNav
        label="Medications tabs"
        tabs={[
          { label: "Schedule", to: "/m/schedule", icon: CalendarClock },
          { label: "List", to: "/m/list", icon: List, count: 12 },
        ]}
      />,
      { url: "/m/schedule" },
    );
    const schedule = nav().getByRole("link", { name: "Schedule", exact: true });
    await expect.element(schedule).toHaveAttribute("aria-current", "page");
    expect(schedule.element().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    await expect.element(nav().getByRole("link", { name: "List, 12", exact: true })).toBeVisible();
    expect(nav().getByRole("link", { name: "List, 12" }).element().textContent).toContain("12");
  });

  test("`current` overrides the path match, for tabs told apart by a search parameter", async () => {
    function SignInTabs() {
      const [way, setWay] = useState("email");
      return (
        <>
          <TabNav
            label="Medications tabs"
            tabs={[
              { label: "Password", to: "/sign-in", current: way === "password" },
              { label: "Email", to: "/sign-in?with=email", current: way === "email" },
            ]}
          />
          <button type="button" onClick={() => setWay("password")}>
            Use a password
          </button>
        </>
      );
    }
    await renderInRouter(<SignInTabs />, { url: "/sign-in?with=email" });
    await expect.element(nav().getByRole("link", { name: "Email" })).toHaveAttribute("aria-current", "page");
    await expect.element(nav().getByRole("link", { name: "Password" })).not.toHaveAttribute("aria-current");
    await userEvent.click(page.getByRole("button", { name: "Use a password" }));
    await expect
      .element(nav().getByRole("link", { name: "Password" }))
      .toHaveAttribute("aria-current", "page");
    await expect.element(nav().getByRole("link", { name: "Email" })).not.toHaveAttribute("aria-current");
  });

  test("`replace` switches tabs without adding a history step", async () => {
    const { location } = await renderInRouter(
      <>
        <BackProbe />
        <TabNav
          label="Medications tabs"
          tabs={[
            { label: "Schedule", to: "/m/schedule", replace: true },
            { label: "List", to: "/m/list", replace: true },
            { label: "Passes", to: "/m/passes" },
          ]}
        />
      </>,
      { url: "/m/schedule" },
    );
    await userEvent.click(nav().getByRole("link", { name: "Passes" }));
    await expect.poll(location).toBe("/m/passes");
    await userEvent.click(nav().getByRole("link", { name: "List" }));
    await expect.poll(location).toBe("/m/list");
    // List replaced Passes, so Back goes to Schedule.
    back();
    await expect.poll(location).toBe("/m/schedule");
  });

  test("at 420 with eight tabs the bar scrolls sideways, the page doesn't, and the current tab is in view", async () => {
    const tabs = Array.from({ length: 8 }, (_, i) => ({ label: `Section ${i + 1}`, to: `/s/${i + 1}` }));
    await renderInRouter(<TabNav label="Medications tabs" tabs={tabs} />, { url: "/s/7", width: 420 });
    const bar = nav().element();
    await expect
      .element(nav().getByRole("link", { name: "Section 7" }))
      .toHaveAttribute("aria-current", "page");
    expect(bar.scrollWidth).toBeGreaterThan(bar.clientWidth);
    expect(getComputedStyle(bar).overflowX).toBe("auto");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const b = bar.getBoundingClientRect();
    const t = nav().getByRole("link", { name: "Section 7" }).element().getBoundingClientRect();
    expect(t.left).toBeGreaterThanOrEqual(b.left - 1);
    expect(t.right).toBeLessThanOrEqual(b.right + 1);
  });

  test("at 420 a few tabs fill the width, equally", async () => {
    await renderInRouter(
      <TabNav
        label="Medications tabs"
        tabs={[
          { label: "Schedule", to: "/m/schedule" },
          { label: "List", to: "/m/list" },
        ]}
      />,
      { url: "/m/schedule", width: 420 },
    );
    const links = nav().getByRole("link").elements();
    const widths = links.map((l) => l.getBoundingClientRect().width);
    expect(widths).toHaveLength(2);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(2);
    expect(nav().element().getBoundingClientRect().width).toBeGreaterThan(380);
  });

  test("the footer nav's bar: 48px on its solid surface, 44px tabs edge to edge, the focus ring inside them", async () => {
    await renderInRouter(
      <TabNav
        label="Medications tabs"
        tabs={[
          { label: "Schedule", to: "/m/schedule" },
          { label: "List", to: "/m/list" },
          { label: "Passes", to: "/m/passes" },
        ]}
      />,
      { url: "/m/list", width: 420 },
    );
    const bar = nav().element();
    const current = nav().getByRole("link", { name: "List" });
    await expect.element(current).toHaveAttribute("aria-current", "page");
    const b = bar.getBoundingClientRect();
    expect(b.height).toBe(48);
    expect(rgba(getComputedStyle(bar).backgroundColor)[3]).toBe(1);
    expect(getComputedStyle(bar).backdropFilter).toBe("none");
    expect(getComputedStyle(bar).overflowX).toBe("auto");
    const rects = nav()
      .getByRole("link")
      .elements()
      .map((l) => l.getBoundingClientRect());
    for (const r of rects) expect(r.height).toBeGreaterThanOrEqual(44);
    expect(Math.min(...rects.map((r) => r.left)) - b.left).toBeCloseTo(2, 0);
    expect(Math.min(...rects.map((r) => r.top)) - b.top).toBeCloseTo(2, 0);
    // No gap: each tab starts where the one before it ends.
    const gaps = rects.slice(1).map((r, i) => Math.abs(r.left - rects[i]!.right));
    expect(Math.max(...gaps)).toBeLessThan(1);
    // Keyboard focus draws the ring inside the tab, where the bar's clip can't hide it.
    (nav().getByRole("link", { name: "Schedule" }).element() as HTMLElement).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(current.element());
    const ring = getComputedStyle(current.element());
    expect(ring.outlineStyle).toBe("solid");
    expect(parseFloat(ring.outlineOffset)).toBeLessThan(0);
  });

  test("a new bar with the same label carries the slide on from the one it replaces", async () => {
    const NEXT = [
      { label: "Upcoming", to: "/p" },
      { label: "Past", to: "/p/past" },
    ];
    function Pages() {
      const [on, setOn] = useState(0);
      return (
        <>
          <TabNav
            key={on}
            label="Medications tabs"
            tabs={NEXT.map((tab, i) => ({ ...tab, current: i === on }))}
          />
          <button type="button" onClick={() => setOn(1)}>
            Next page
          </button>
        </>
      );
    }
    await renderInRouter(<Pages />, { url: "/p", width: 420 });
    await userEvent.click(page.getByRole("button", { name: "Next page" }));
    await expect.element(nav().getByRole("link", { name: "Past" })).toHaveAttribute("aria-current", "page");
    expect(getComputedStyle(pillIn(nav().element())).animationName).toBe("tab-pill");
  });

  test.each(["light", "dark"] as const)("in %s the other tabs and the bar stand out", async (theme) => {
    await renderInRouter(
      <TabNav
        label="Medications tabs"
        tabs={[
          { label: "Schedule", to: "/m/schedule" },
          { label: "List", to: "/m/list", count: 3 },
        ]}
      />,
      { url: "/m/schedule", theme },
    );
    const other = nav().getByRole("link", { name: "List, 3" }).element();
    expect(textContrast(other)).toBeGreaterThanOrEqual(4.5);
    // base-100 on base-200 is a quiet step in light, so the shadow carries the edge.
    expect(surfaceContrast(nav().element(), document.body)).toBeGreaterThan(1);
    expect(getComputedStyle(nav().element()).boxShadow).not.toBe("none");
  });
});

// The pill, for both kinds of tabs.

const pillIn = (bar: Element) => bar.querySelector<HTMLElement>("[data-tab-pill]")!;
const currentIn = (bar: Element) =>
  bar.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]')!;
/** Wait out a slide, if one runs. */
const settled = (bar: Element) =>
  Promise.all(
    pillIn(bar)
      .getAnimations()
      .map((a) => a.finished),
  );
/** Computed colours a probe with these classes or styles gets. */
const painted = (className: string, color = "") => {
  const probe = document.createElement("span");
  probe.className = className;
  probe.style.color = color;
  document.body.append(probe);
  const { backgroundColor, color: text } = getComputedStyle(probe);
  probe.remove();
  return { backgroundColor, text: rgba(text) };
};
const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

afterEach(async () => {
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

type TabsProps = { names: string[]; accent?: (typeof ACCENTS)[number] };
const KINDS = [
  {
    kind: "TabNav",
    Tabs: ({ names, accent }: TabsProps) => (
      <TabNav
        label="Pill tabs"
        accent={accent}
        tabs={names.map((label, i) => ({ label, to: `/s/${i + 1}`, count: 2, icon: List }))}
      />
    ),
    bar: () => page.getByRole("navigation", { name: "Pill tabs" }).element() as HTMLElement,
  },
  {
    kind: "FormTabs",
    Tabs: ({ names, accent }: TabsProps) => (
      <FormTabs
        label="Pill tabs"
        accent={accent}
        tabs={names.map((label, i) => ({ id: `${i}`, label, count: 2, icon: List, panel: label }))}
      />
    ),
    bar: () => page.getByRole("tablist", { name: "Pill tabs" }).element() as HTMLElement,
  },
];
const THREE = ["One", "Two", "Medications"];
const EIGHT = Array.from({ length: 8 }, (_, i) => `Section ${i + 1}`);

describe.each(KINDS)("$kind's pill", ({ kind, Tabs, bar }) => {
  const expectInset = async () => {
    await settled(bar());
    const p = pillIn(bar()).getBoundingClientRect();
    const t = currentIn(bar()).getBoundingClientRect();
    const insets = [p.left - t.left, p.top - t.top, t.right - p.right, t.bottom - p.bottom];
    for (const inset of insets) expect(inset).toBeCloseTo(4, 1);
  };
  const tabAt = (index: number) =>
    page
      .elementLocator(bar())
      .getByRole(kind === "TabNav" ? "link" : "tab")
      .nth(index);
  const tap = async (index: number) => {
    const before = pillIn(bar());
    await userEvent.click(tabAt(index));
    await expect.poll(() => currentIn(bar())).toBe(bar().children[index]);
    expect(pillIn(bar())).not.toBe(before);
  };

  test.each([420, 900])("is 4px inside the current tab, and slides to the next (at %i)", async (width) => {
    await renderInRouter(<Tabs names={THREE} />, { url: "/s/1", width });
    await expectInset();
    const from = pillIn(bar()).getBoundingClientRect();
    await tap(2);
    // Frozen at its start, the slide stands where the pill was.
    const pill = pillIn(bar());
    expect(getComputedStyle(pill).animationName).toBe("tab-pill");
    const [slide] = pill.getAnimations();
    if (slide) {
      slide.pause();
      slide.currentTime = 0;
      const at = pill.getBoundingClientRect();
      // Offsets are whole pixels, so to about one.
      expect(Math.abs(at.left - from.left)).toBeLessThan(1.5);
      expect(Math.abs(at.width - from.width)).toBeLessThan(1.5);
      slide.finish();
    }
    await expectInset();
    expect(bar().querySelectorAll("[data-tab-pill]")).toHaveLength(1);
  });

  test("scrolls with its tab, which is kept in view", async () => {
    await renderInRouter(<Tabs names={EIGHT} />, { url: "/s/1", width: 420 });
    await tap(7);
    await settled(bar());
    const b = bar().getBoundingClientRect();
    expect(currentIn(bar()).getBoundingClientRect().right).toBeLessThanOrEqual(b.right + 1);
    expect(bar().scrollLeft).toBeGreaterThan(0);
    const x = pillIn(bar()).getBoundingClientRect().left;
    const by = 60;
    bar().scrollLeft -= by;
    expect(pillIn(bar()).getBoundingClientRect().left).toBeCloseTo(x + by, 0);
    await expectInset();
  });

  test("doesn't slide under reduced motion", async () => {
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await renderInRouter(<Tabs names={THREE} />, { url: "/s/1", width: 420 });
    await tap(2);
    const style = getComputedStyle(pillIn(bar()));
    expect(style.animationName).toBe("none");
    expect(parseFloat(style.transitionDuration)).toBe(0);
    await expectInset();
  });

  describe.each(["light", "dark"] as const)("in %s", (theme) => {
    test.each([undefined, ...ACCENTS])(
      "accent %s colours only the pill: selected text is black or white and reads on it, as does the count",
      async (accent) => {
        await renderInRouter(<Tabs names={THREE} accent={accent} />, { url: "/s/1", theme });
        const tab = currentIn(bar());
        const pill = pillIn(bar());
        const text = rgba(getComputedStyle(tab).color);
        const ink = painted("", theme === "light" ? "var(--color-base-content)" : "white").text;
        expect(text).toEqual(ink);
        const icons = [...tab.querySelectorAll("svg")].map((svg) => rgba(getComputedStyle(svg).color));
        expect(icons).toEqual([ink]);
        expect(ratio(text, surfaceOf(pill))).toBeGreaterThanOrEqual(4.5);
        const fill = painted(accent ? accentClass(accent, "soft") : "bg-(--nav-current-fill)");
        expect(getComputedStyle(pill).backgroundColor).toBe(fill.backgroundColor);
        // Every tab's count, on the bar and on the pill, accented or plain.
        const badges = [...bar().querySelectorAll(".badge")];
        expect(badges).toHaveLength(THREE.length);
        for (const badge of badges) {
          expect(rgba(getComputedStyle(badge).backgroundColor)[3]).toBe(1);
          expect(textContrast(badge)).toBeGreaterThanOrEqual(4.5);
        }
      },
    );
  });
});

describe.each(["light", "dark"] as const)("a form tab's error marker, in %s", (theme) => {
  test.each([undefined, ...ACCENTS])(
    "accent %s: it shows at 3:1 on the pill and on the bar",
    async (accent) => {
      await renderInRouter(
        <FormTabs
          label="Pill tabs"
          accent={accent}
          tabs={THREE.map((label) => ({ id: label, label, panel: label, error: true }))}
        />,
        { theme },
      );
      const bar = page.getByRole("tablist", { name: "Pill tabs" }).element();
      const markers = [...bar.querySelectorAll('[data-tab-marker="error"]')];
      expect(markers).toHaveLength(3);
      for (const marker of markers) {
        const color = rgba(getComputedStyle(marker).color);
        for (const surface of [pillIn(bar), bar])
          expect(ratio(color, surfaceOf(surface))).toBeGreaterThanOrEqual(3);
      }
    },
  );
});
