import { CalendarClock, List } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { useNavigate } from "react-router";
import { afterEach, describe, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";

import { rgba } from "../test";
import { renderInRouter } from "../test/render";
import { FormTabs, TabNav } from "./index";

// TabNav's per-tab fields (icon, count, current, replace), its sideways
// scroll, the current tab's underline, its place and slide, and the tabs'
// widths (FormTabs' too). Its contract (a named nav of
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
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const b = bar.getBoundingClientRect();
    const t = nav().getByRole("link", { name: "Section 7" }).element().getBoundingClientRect();
    expect(t.left).toBeGreaterThanOrEqual(b.left - 1);
    expect(t.right).toBeLessThanOrEqual(b.right + 1);
  });

  test("keyboard focus draws the ring inside the tab, where the bar's clip can't hide it", async () => {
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
    const current = nav().getByRole("link", { name: "List" });
    await expect.element(current).toHaveAttribute("aria-current", "page");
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

  // The underline (`[data-tab-pill]`), for both kinds of tabs.

  const pillIn = (bar: Element) => bar.querySelector<HTMLElement>("[data-tab-pill]")!;
  const currentIn = (bar: Element) =>
    bar.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]')!;
  const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

  afterEach(async () => {
    await devtools().send("Emulation.setEmulatedMedia", { features: [] });
  });

  type TabsProps = { names: string[] };
  const KINDS = [
    {
      kind: "TabNav",
      Tabs: ({ names }: TabsProps) => (
        <TabNav
          label="Pill tabs"
          tabs={names.map((label, i) => ({ label, to: `/s/${i + 1}`, count: 2, icon: List }))}
        />
      ),
      bar: () => page.getByRole("navigation", { name: "Pill tabs" }).element() as HTMLElement,
    },
    {
      kind: "FormTabs",
      Tabs: ({ names }: TabsProps) => (
        <FormTabs
          label="Pill tabs"
          tabs={names.map((label, i) => ({ id: `${i}`, label, count: 2, icon: List, panel: label }))}
        />
      ),
      bar: () => page.getByRole("tablist", { name: "Pill tabs" }).element() as HTMLElement,
    },
  ];
  const THREE = ["One", "Two", "Medications"];
  const EIGHT = Array.from({ length: 8 }, (_, i) => `Section ${i + 1}`);

  /** What the current tab's ink, underline and focus ring are measured against. */
  const Probes = () => (
    <>
      <span data-probe="ink" className="text-primary-ink" />
      <span data-probe="underline" className="bg-primary" />
      <span data-probe="radius" className="rounded-field" />
    </>
  );
  const probe = (name: string) => getComputedStyle(document.querySelector(`[data-probe="${name}"]`)!);

  describe.each(KINDS)("$kind's underline", ({ kind, Tabs, bar }) => {
    test.each(["light", "dark"] as const)(
      "marks selection with a solid primary underline and primary ink, no change of weight, in %s",
      async (theme) => {
        await renderInRouter(
          <>
            <Tabs names={THREE} />
            <Probes />
          </>,
          { url: "/s/1", theme },
        );
        const style = getComputedStyle(pillIn(bar()));
        expect(style.borderTopWidth).toBe("0px");
        expect(style.height).toBe("3px");
        expect(rgba(style.backgroundColor)[3]).toBe(1);
        expect(style.backgroundColor).toBe(probe("underline").backgroundColor);
        const [current, other] = [currentIn(bar()), bar().children[1] as HTMLElement];
        expect(getComputedStyle(current).color).toBe(probe("ink").color);
        expect(getComputedStyle(current).color).not.toBe(getComputedStyle(other).color);
        expect(getComputedStyle(current).fontWeight).toBe(getComputedStyle(other).fontWeight);
        await userEvent.tab();
        expect(currentIn(bar()).matches(":focus-visible")).toBe(true);
        expect(getComputedStyle(currentIn(bar())).outlineStyle).toBe("solid");
      },
    );

    test("shows the underline as a border in forced colors", async () => {
      await devtools().send("Emulation.setEmulatedMedia", {
        features: [{ name: "forced-colors", value: "active" }],
      });
      await renderInRouter(<Tabs names={THREE} />, { url: "/s/1" });
      expect(getComputedStyle(pillIn(bar())).borderTopWidth).toBe("3px");
    });

    const widths = () => [...bar().children].map((tab) => tab.getBoundingClientRect().width);

    test("tabs share a phone's width equally when their labels fit", async () => {
      await renderInRouter(<Tabs names={["One", "Two", "Three"]} />, { url: "/s/1", width: 420 });
      const [one = 0, two = 0, three = 0] = widths();
      expect(Math.abs(one - three)).toBeLessThan(1);
      expect(Math.abs(two - three)).toBeLessThan(1);
      const last = bar().lastElementChild!.getBoundingClientRect();
      expect(last.right).toBeCloseTo(bar().getBoundingClientRect().right, 0);
    });

    test("from sm, tabs fit their labels", async () => {
      await renderInRouter(<Tabs names={THREE} />, { url: "/s/1", width: 800 });
      const [, short = 0, long = 0] = widths();
      expect(long).toBeGreaterThan(short + 10);
    });

    /** How far the underline's sides are from the current tab's, and its height from 3 px, to a tenth. */
    const offTab = () => {
      const p = pillIn(bar()).getBoundingClientRect();
      const t = currentIn(bar()).getBoundingClientRect();
      return [p.left - t.left, p.right - t.right, p.bottom - t.bottom, p.height - 3].map(
        (by) => Math.abs(Math.round(by * 10)) / 10,
      );
    };
    // Polled: a slide still to start has no end to wait for, and a bar mounted just after another carries its slide on.
    const expectUnderline = () => expect.poll(offTab).toEqual([0, 0, 0, 0]);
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

    test("a tap leaves no focus ring, even after a key press; keyboard focus draws one with the field radius", async () => {
      await renderInRouter(
        <>
          <button type="button">Before</button>
          <Tabs names={THREE} />
          <Probes />
        </>,
        { url: "/s/1" },
      );
      await tap(2);
      // A key press makes a focused tab :focus-visible; a tapped page tab isn't
      // focused, a tapped form tab is (focus stays in its form) but draws no ring.
      await userEvent.keyboard("{Shift}");
      expect(kind === "TabNav" ? bar().querySelector(":focus-visible") : null).toBeNull();
      expect(getComputedStyle(currentIn(bar())).outlineStyle).toBe("none");
      (page.getByRole("button", { name: "Before" }).element() as HTMLElement).focus();
      await userEvent.tab();
      const focused = bar().querySelector<HTMLElement>(":focus-visible");
      expect(focused).not.toBeNull();
      const ring = getComputedStyle(focused!);
      expect(ring.outlineStyle).toBe("solid");
      expect(ring.borderTopLeftRadius).toBe(probe("radius").borderTopLeftRadius);
      expect(parseFloat(ring.borderTopLeftRadius)).toBeGreaterThan(0);
    });

    test("runs along the current tab's foot, and slides to the next", async () => {
      await renderInRouter(<Tabs names={THREE} />, { url: "/s/1", width: 420 });
      await expectUnderline();
      const from = pillIn(bar()).getBoundingClientRect();
      await tap(2);
      // Frozen at its start, the slide stands where the underline was.
      const pill = pillIn(bar());
      expect(getComputedStyle(pill).animationName).toBe("tab-pill");
      for (const index of [0, 2]) {
        const label = getComputedStyle(tabAt(index).element());
        expect(label.transitionProperty).toContain("color");
        expect(label.transitionDuration.split(",")[0]).toBe(getComputedStyle(pill).animationDuration);
        expect(
          label.transitionTimingFunction.startsWith(getComputedStyle(pill).animationTimingFunction),
        ).toBe(true);
      }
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
      await expectUnderline();
      expect(bar().querySelectorAll("[data-tab-pill]")).toHaveLength(1);
    });

    test("scrolls with its tab, which is kept in view", async () => {
      await renderInRouter(<Tabs names={EIGHT} />, { url: "/s/1", width: 420 });
      await tap(7);
      await expectUnderline();
      const b = bar().getBoundingClientRect();
      expect(currentIn(bar()).getBoundingClientRect().right).toBeLessThanOrEqual(b.right + 1);
      expect(bar().scrollLeft).toBeGreaterThan(0);
      const x = pillIn(bar()).getBoundingClientRect().left;
      const by = 60;
      bar().scrollLeft -= by;
      expect(pillIn(bar()).getBoundingClientRect().left).toBeCloseTo(x + by, 0);
      await expectUnderline();
    });

    test("doesn't slide under reduced motion", async () => {
      await devtools().send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      await renderInRouter(<Tabs names={THREE} />, { url: "/s/1", width: 420 });
      await tap(2);
      const style = getComputedStyle(pillIn(bar()));
      expect(style.animationName).toBe("none");
      expect(parseFloat(getComputedStyle(currentIn(bar())).transitionDuration)).toBe(0);
      expect(parseFloat(style.transitionDuration)).toBe(0);
      await expectUnderline();
    });
  });
});
