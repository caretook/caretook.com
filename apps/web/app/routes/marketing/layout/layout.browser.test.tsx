import { afterEach, describe, expect, test, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import { LANGUAGE_COOKIE, LANGUAGE_NAMES } from "@caretook/data/language";
import { BRAND } from "~/components/brand";
import { HELP_SITE } from "~/lib/app-shell/helpSite";
import { ratio, rgba } from "../../../../test/contrast";
import { renderInRouter } from "../../../../test/device";
import { found } from "../../../../test/found";
import { contentEs as aboutEs } from "../about/content.es";
import { openMarketing, scrollsSideways, SITE_URL } from "../marketingWorld";
import * as home from "../home/route";
import { MARKETING_LINKS } from "../site/pages";
import { BAND_ACCENT } from "../sections/look";
import { layoutContent } from "./content";
import { layoutContentEs } from "./content.es";
import { MarketingHeader } from "./MarketingHeader";
import * as layoutRoute from "./route";

// The marketing frame on one device (moved down from marketing.spec.mjs): the
// landmarks, the skip link, the header at both widths, the phone menu and the
// calls to action, and home's head tags. What needs the built site (the theme
// before first paint, production CSS, no third-party request or app chunk,
// the waitlist dialog on a real address) stays in the browser check; the meta
// builders are site/meta.test.ts's and the hero's links home/content.test.ts's.

const menuPanel = () => document.querySelector<HTMLElement>("[data-marketing-menu]");
const menuShown = () => !!menuPanel()?.checkVisibility({ visibilityProperty: true });
const menuHeight = () => menuPanel()?.getBoundingClientRect().height;
const headerNav = () => document.querySelector("header nav");
const shown = (el: Element | null) => !!el && getComputedStyle(el).display !== "none";
/** Chrome DevTools, for media emulation (Vitest types the session loosely). */
const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
/** The menu's motion made too long to end within a test, so what's read is mid-motion. */
const slowMotion = () => document.documentElement.style.setProperty("--motion", "600s");
/** The menu's own moving parts (the sliding region and the fading panel). */
const moving = () => menuPanel()?.getAnimations({ subtree: true }) ?? [];
const finish = () => moving().forEach((a) => a.finish());
/** A labelled nav's list: its links' text and targets. */
const listLinks = (nav: Element) =>
  [...nav.querySelectorAll(":scope ul > li > a")].map((a) => [a.textContent?.trim(), a.getAttribute("href")]);

afterEach(async () => {
  vi.unstubAllEnvs();
  document.documentElement.style.removeProperty("--motion");
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

describe("the marketing frame", () => {
  test("one h1 and the header, main and footer landmarks", async () => {
    const { screen } = await openMarketing("/");
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    await expect.element(screen.getByRole("banner")).toBeVisible();
    await expect.element(screen.getByRole("main")).toBeInTheDocument();
    await expect.element(screen.getByRole("contentinfo")).toBeVisible();
  });

  test("the skip link is first, visible on focus, and moves focus to main", async () => {
    const { screen } = await openMarketing("/features");
    const skip = screen.getByRole("link", { name: "Skip to content" });
    await expect.element(skip).toHaveAttribute("href", "#main");
    await userEvent.keyboard("{Tab}");
    await expect.element(skip).toHaveFocus();
    const box = skip.element().getBoundingClientRect();
    expect(box.width).toBeGreaterThan(20);
    expect(box.height).toBeGreaterThan(10);
    expect(getComputedStyle(skip.element()).outlineStyle, "focus is visible").not.toBe("none");
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("main")).toHaveFocus();
  });

  test("at 420 the pages are behind a menu button, not in the header", async () => {
    const { screen } = await openMarketing("/", { width: 420 });
    await expect.element(screen.getByRole("button", { name: "Menu" })).toBeVisible();
    expect(shown(headerNav())).toBe(false);
  });

  test("at 1280 the header shows its links and no menu button", async () => {
    const { screen } = await openMarketing("/", { width: 1280 });
    await expect.element(screen.getByRole("banner").getByRole("link", { name: "FAQ" })).toBeVisible();
    expect(shown(headerNav())).toBe(true);
    expect(shown(document.querySelector('header button[aria-label="Menu"]'))).toBe(false);
  });

  test("the phone menu opens with Enter, traps nothing, and Escape closes it, returning focus", async () => {
    const { screen } = await openMarketing("/");
    const button = screen.getByRole("button", { name: "Menu" });
    await expect.element(button).toHaveAttribute("aria-expanded", "false");
    expect(menuShown()).toBe(false);
    await expect.element(button).toHaveAttribute("aria-controls", menuPanel()?.id ?? "");
    button.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(button).toHaveAttribute("aria-expanded", "true");
    expect(menuShown()).toBe(true);
    const links = [...(menuPanel()?.querySelectorAll("a") ?? [])].map((a) => [
      a.textContent?.trim(),
      a.getAttribute("href"),
    ]);
    expect(links).toEqual(
      expect.arrayContaining([
        ["Features", "/features"],
        ["FAQ", "/faq"],
        ["About", "/about"],
        ["Sign in", MARKETING_LINKS.signIn],
      ]),
    );
    await userEvent.keyboard("{Tab}");
    // Tab moves on: the menu traps nothing.
    await expect.element(button).not.toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(button).toHaveAttribute("aria-expanded", "false");
    await expect.poll(menuShown).toBe(false);
    await expect.element(button).toHaveFocus();
  });

  test("the phone menu's links all start their text at the same x (B-2796)", async () => {
    const { screen } = await openMarketing("/");
    const button = screen.getByRole("button", { name: "Menu" });
    await userEvent.click(button);
    await expect.element(button).toHaveAttribute("aria-expanded", "true");
    finish();
    const anchors = [...(menuPanel()?.querySelectorAll("a") ?? [])];
    expect(anchors.map((a) => a.textContent?.trim())).toEqual(
      expect.arrayContaining(["Features", "Sign in"]),
    );
    const starts = anchors.map((a) =>
      Math.round(a.getBoundingClientRect().left + parseFloat(getComputedStyle(a).paddingLeft)),
    );
    expect(new Set(starts).size).toBe(1);
  });

  test("choosing a link in the phone menu goes there and closes the menu", async () => {
    const device = await openMarketing("/");
    const button = device.screen.getByRole("button", { name: "Menu" });
    await userEvent.click(button);
    await expect.element(button).toHaveAttribute("aria-expanded", "true");
    // At 420 the header's own links are hidden, so the banner's FAQ is the menu's.
    await userEvent.click(device.screen.getByRole("banner").getByRole("link", { name: "FAQ" }));
    await expect.poll(() => device.location()).toBe("/faq");
    await expect.element(button).toHaveAttribute("aria-expanded", "false");
    expect(menuShown()).toBe(false);
  });

  test("Join the beta links to the dialog's address; Sign in (the header link at 1280) reaches /sign-in", async () => {
    const device = await openMarketing("/features", { width: 1280 });
    const banner = device.screen.getByRole("banner");
    await expect
      .element(banner.getByRole("link", { name: "Join the beta" }))
      .toHaveAttribute("href", MARKETING_LINKS.waitlist);
    await expect
      .element(banner.getByRole("link", { name: layoutContent.header.demo }))
      .toHaveAttribute("href", "https://demo.caretook.com");
    await userEvent.click(banner.getByRole("link", { name: "Sign in" }).first());
    await expect.poll(() => device.location()).toBe(MARKETING_LINKS.signIn);
  });

  test("with waitlist off, neither the waitlist nor the demo link shows", async () => {
    const { screen } = await renderInRouter(<MarketingHeader waitlist={false} />, { width: 1280 });
    const banner = screen.getByRole("banner");
    await expect.element(banner.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
    await expect.element(banner.getByRole("link", { name: "Join the beta" })).not.toBeInTheDocument();
    await expect
      .element(banner.getByRole("link", { name: layoutContent.header.demo }))
      .not.toBeInTheDocument();
  });
});

describe("the phone menu's motion", () => {
  const openHome = async () => {
    const device = await openMarketing("/");
    const button = device.screen.getByRole("button", { name: "Menu" });
    await expect.element(button).toBeVisible();
    return { device, button };
  };
  /** Where Tab goes from the menu button. */
  const tabFromButton = async (button: { element(): Element }) => {
    (button.element() as HTMLElement).focus();
    await userEvent.tab();
    return document.activeElement;
  };

  // The loaded state and the open/close motion share one render.
  test("loaded, it is closed and still; it slides and fades open, then shut to no height, and the content ends where it was", async () => {
    const { button } = await openHome();
    expect(moving()).toEqual([]);
    expect(menuShown()).toBe(false);
    expect(menuHeight()).toBe(0);
    expect(menuPanel()?.contains(await tabFromButton(button))).toBe(false);
    const mainTop = () => document.querySelector("main")?.getBoundingClientRect().top;
    const before = mainTop();
    slowMotion();
    await userEvent.click(button);
    const properties = () =>
      moving()
        .map((a) => (a as CSSTransition).transitionProperty)
        .sort();
    await expect.poll(properties).toEqual(["grid-template-rows", "opacity"]);
    finish();
    await expect.poll(menuHeight).toBeGreaterThan(100);
    await expect.poll(() => menuPanel()?.hasAttribute("data-settled")).toBe(true);

    await userEvent.click(button);
    await expect.poll(properties).toEqual(["grid-template-rows", "opacity", "visibility"]);
    finish();
    await expect.poll(menuShown).toBe(false);
    expect(menuHeight()).toBe(0);
    expect(mainTop()).toBe(before);
  });

  test("closing, its links are already out of the tab order and the accessibility tree", async () => {
    const { device, button } = await openHome();
    const faq = device.screen.getByRole("banner").getByRole("link", { name: "FAQ" });
    await userEvent.click(button);
    await expect.element(faq).toBeVisible();
    finish();
    slowMotion();
    await userEvent.click(button);
    await expect.element(button).toHaveAttribute("aria-expanded", "false");
    expect(menuShown(), "still sliding").toBe(true);
    // `inert` is what takes it out of both (the role locators don't know it).
    expect(menuPanel()?.inert).toBe(true);
    const next = await tabFromButton(button);
    expect(next).not.toBe(button.element());
    expect(menuPanel()?.contains(next)).toBe(false);
  });

  test("a second tap reverses it mid-motion, either way", async () => {
    const { device, button } = await openHome();
    slowMotion();
    await userEvent.dblClick(button);
    await expect.element(button).toHaveAttribute("aria-expanded", "false");
    expect(menuPanel()?.inert).toBe(true);
    finish();
    await expect.poll(menuShown).toBe(false);
    expect(menuHeight()).toBe(0);

    await userEvent.click(button);
    await expect.poll(() => moving().length).toBe(2);
    finish();
    await userEvent.dblClick(button);
    await expect.element(button).toHaveAttribute("aria-expanded", "true");
    expect(menuPanel()?.inert).toBe(false);
    finish();
    const faq = device.screen.getByRole("banner").getByRole("link", { name: "FAQ" });
    await userEvent.click(faq);
    await expect.poll(() => device.location()).toBe("/faq");
  });

  test("a chosen link closes it with no motion, so the page it goes to doesn't move; the next opening moves", async () => {
    const { device, button } = await openHome();
    await userEvent.click(button);
    await expect.poll(menuHeight).toBeGreaterThan(100);
    finish();
    slowMotion();
    await userEvent.click(device.screen.getByRole("banner").getByRole("link", { name: "FAQ" }));
    await expect.element(button).toHaveAttribute("aria-expanded", "false");
    expect(menuShown()).toBe(false);
    expect(menuHeight()).toBe(0);
    await userEvent.click(button);
    await expect.poll(() => moving().length).toBe(2);
  });

  test("under reduced motion it opens and closes at once, with no transition", async () => {
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    const { button } = await openHome();
    for (const el of [menuPanel(), menuPanel()?.querySelector("nav")]) {
      expect(el && parseFloat(getComputedStyle(el).transitionDuration)).toBe(0);
    }
    await userEvent.click(button);
    expect(moving()).toEqual([]);
    expect(menuHeight()).toBeGreaterThan(100);
    await userEvent.click(button);
    expect(moving()).toEqual([]);
    expect(menuShown()).toBe(false);
    expect(menuHeight()).toBe(0);
  });
});

describe("the header's current page and the footer's groups", () => {
  test("at 1280 the current page's header link has aria-current, and no other does", async () => {
    const { screen } = await openMarketing("/faq", { width: 1280 });
    const banner = screen.getByRole("banner");
    await expect.element(banner.getByRole("link", { name: "FAQ" })).toHaveAttribute("aria-current", "page");
    const current = [...(headerNav()?.querySelectorAll('[aria-current="page"]') ?? [])];
    expect(current.map((a) => a.getAttribute("href"))).toEqual(["/faq"]);
  });

  test("the footer has a labelled site list and a labelled legal list, Accessibility last in it", async () => {
    const { screen } = await openMarketing("/");
    const footer = screen.getByRole("contentinfo");
    const site = footer.getByRole("navigation", { name: "Site" });
    const legal = footer.getByRole("navigation", { name: "Legal" });
    await expect.element(site.getByRole("list")).toBeVisible();
    await expect.element(legal.getByRole("list")).toBeVisible();
    expect(listLinks(site.element())).toEqual(expect.arrayContaining([["Sign in", MARKETING_LINKS.signIn]]));
    expect(listLinks(site.element()).map(([, href]) => href)).not.toContain("/accessibility");
    expect(listLinks(legal.element())).toEqual(
      expect.arrayContaining([
        ["Privacy policy", "/privacy"],
        ["Terms", "/terms"],
      ]),
    );
    expect(listLinks(legal.element()).at(-1)).toEqual(["Accessibility", "/accessibility"]);
  });

  test.each([
    ["/", layoutContent, "/support"],
    ["/es", layoutContentEs, "/es/support"],
  ])("%s lists the support page in the footer only with a support link", async (path, content, href) => {
    const site = async (supportLink: string | null) => {
      const device = await openMarketing(path, { supportLink });
      const nav = device.screen.getByRole("navigation", { name: content.footer.siteNavLabel });
      await expect.element(nav).toBeVisible();
      const links = listLinks(nav.element());
      await device.screen.unmount();
      return links;
    };
    const entry = [content.pages.support, href];
    expect(await site("https://buy.stripe.com/test_fictional")).toContainEqual(entry);
    expect((await site(null)).map(([, to]) => to)).not.toContain(href);
  });

  test.each([
    ["/", layoutContent.footer],
    ["/es", layoutContentEs.footer],
  ])("%s links the help site in the footer, before Sign in, and fits at 320", async (path, words) => {
    const { screen } = await openMarketing(path, { width: 320 });
    const nav = screen.getByRole("navigation", { name: words.siteNavLabel });
    await expect.element(nav).toBeVisible();
    expect(listLinks(nav.element()).slice(-2)).toEqual([
      [words.help, HELP_SITE],
      [words.signIn, MARKETING_LINKS.signIn],
    ]);
    expect(scrollsSideways()).toBe(false);
  });

  test("the header is blurred and see-through, and opaque with no blur under reduced transparency", async () => {
    const { screen } = await openMarketing("/");
    const header = screen.getByRole("banner").element();
    const alpha = () => {
      const probe = document.createElement("canvas").getContext("2d");
      if (!probe) throw new Error("no canvas");
      probe.fillStyle = getComputedStyle(header).backgroundColor;
      probe.fillRect(0, 0, 1, 1);
      return probe.getImageData(0, 0, 1, 1).data[3];
    };
    expect(alpha()).toBeLessThan(255);
    expect(getComputedStyle(header).backdropFilter).toContain("blur");
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
    });
    await expect.poll(alpha).toBe(255);
    expect(getComputedStyle(header).backdropFilter).not.toContain("blur");
  });
});

describe("home's head", () => {
  test("its canonical URL is the site root, with the Organization JSON-LD, and WebSite in English only; the layout leaves the manifest to root", () => {
    const head = (id: string) =>
      home.meta({
        matches: [{ id: "marketing", loaderData: { siteUrl: SITE_URL } }, { id }],
      } as never) as Record<string, unknown>[];
    const tags = head("routes/marketing/home/route");
    expect(tags.find((t) => t.rel === "canonical")?.href).toBe(`${SITE_URL}/`);
    expect(tags.find((t) => t.property === "og:url")?.content).toBe(`${SITE_URL}/`);
    const ld = (of: typeof tags) => of.flatMap((t) => ("script:ld+json" in t ? [t["script:ld+json"]] : []));
    const organization: unknown = expect.objectContaining({ "@type": "Organization", name: BRAND.name });
    const webSite: unknown = expect.objectContaining({
      "@type": "WebSite",
      name: BRAND.name,
      url: `${SITE_URL}/`,
    });
    expect(ld(tags)).toEqual([organization, webSite]);
    expect(ld(head("es/home"))).toEqual([organization]);
    expect("links" in layoutRoute).toBe(false);
  });
});

describe("the site in Spanish", () => {
  test("/es/about is in Spanish, links the Spanish pages at their /es/ address, and has no language switch", async () => {
    document.cookie = `${LANGUAGE_COOKIE}=; Path=/; Max-Age=0`;
    const { screen } = await openMarketing("/es/about", { width: 1280 });
    const banner = screen.getByRole("banner");
    await expect
      .element(screen.getByRole("heading", { level: 1, name: aboutEs.intro.heading }))
      .toBeVisible();
    const words = layoutContentEs.pages;
    await expect
      .element(banner.getByRole("link", { name: words.about }))
      .toHaveAttribute("href", "/es/about");
    await expect
      .element(screen.getByRole("contentinfo").getByRole("link", { name: words.privacy }))
      .toHaveAttribute("href", "/es/privacy");
    const legal = screen.getByRole("navigation", { name: layoutContentEs.footer.legalNavLabel });
    expect(listLinks(legal.element()).at(-1)).toEqual([words.accessibility, "/es/accessibility"]);

    expect(document.querySelector("[data-language-switch]")).toBeNull();
    await expect.element(banner.getByRole("link", { name: LANGUAGE_NAMES.en })).not.toBeInTheDocument();
  });
});

describe("the demo build's frame", () => {
  const links = (landmark: { element(): Element }) =>
    [...landmark.element().querySelectorAll("a")].map((a) => a.getAttribute("href"));

  test.each([
    ["/", 320, "Go back to Caretook", ["/privacy", "/terms"]],
    ["/es", 320, "Volver a Caretook", ["/es/privacy", "/es/terms"]],
  ])(
    "%s has only the start form, Privacy, Terms and, in the header and footer, the two logos, at %i",
    async (path, width, back, legal) => {
      vi.stubEnv("DEMO_BUILD", "true");
      const { screen } = await openMarketing(path, { width });
      await expect.element(screen.getByRole("main").getByRole("textbox")).toBeVisible();
      expect(links(screen.getByRole("banner"))).toEqual([path, MARKETING_LINKS.mainSite]);
      // The footer has them on the header's sides.
      expect(links(screen.getByRole("contentinfo"))).toEqual([path, ...legal, MARKETING_LINKS.mainSite]);
      const marks: Record<string, number> = {};
      for (const landmark of ["banner", "contentinfo"] as const) {
        const own = screen.getByRole(landmark).getByRole("link", { name: `${BRAND.name} Demo`, exact: true });
        const real = screen.getByRole(landmark).getByRole("link", { name: back, exact: true });
        await expect.element(own).toBeVisible();
        await expect.element(real).toBeVisible();
        // The mirrored logo: the same mark, to the right of the words, with no ribbon.
        const mark = async (link: Element) =>
          (await found(() => link.querySelector('svg[viewBox="0 0 64 64"] > rect'))).getBoundingClientRect();
        const box = real.element().getBoundingClientRect();
        const realMark = await mark(real.element());
        expect(realMark.width).toBe((await mark(own.element())).width);
        expect(realMark.right).toBeCloseTo(box.right, 0);
        expect(real.element().querySelector("[data-demo-ribbon]")).toBeNull();
        expect(box.height).toBeGreaterThanOrEqual(44);
        // Beside the demo's logo, at its right, on the narrowest phone too.
        const ownBox = own.element().getBoundingClientRect();
        expect(box.top).toBe(ownBox.top);
        expect(box.left).toBeGreaterThan(ownBox.left);
        marks[landmark] = realMark.width;
      }
      // The footer's logos are smaller than the header's.
      expect(marks.contentinfo).toBeLessThan(marks.banner!);
      expect(document.querySelector("header button")).toBeNull();
      expect(scrollsSideways()).toBe(false);
    },
  );

  test("at 200% text on a phone, the header's link back to Caretook stays on screen", async () => {
    vi.stubEnv("DEMO_BUILD", "true");
    const root = document.documentElement;
    root.style.fontSize = "200%";
    try {
      const { screen } = await openMarketing("/", { width: 320 });
      const link = screen.getByRole("banner").getByRole("link", { name: "Go back to Caretook" });
      await expect.element(link).toBeVisible();
      const { left, right } = link.element().getBoundingClientRect();
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(320);
    } finally {
      root.style.fontSize = "";
    }
  });

  test("the frame's field corner stays off tick boxes: one is a square, not a circle", async () => {
    vi.stubEnv("DEMO_BUILD", "true");
    const { screen } = await openMarketing("/");
    await expect.element(screen.getByRole("checkbox")).toBeVisible();
    const corner = (el: Element) => parseFloat(getComputedStyle(el).borderTopLeftRadius);
    const box = screen.getByRole("checkbox").element();
    expect(corner(box)).toBeLessThan(box.getBoundingClientRect().width / 2);
    expect(corner(screen.getByRole("main").getByRole("textbox").element())).toBeGreaterThan(corner(box));
  });
});

describe("the refreshed look", () => {
  const order = ["Features", "About", "FAQ"];
  const names = (links: Iterable<Element>) =>
    [...links].map((a) => a.textContent?.trim()).filter((t) => order.includes(t ?? ""));

  test("the header and the footer list Features, About, FAQ in that order", async () => {
    const wide = await openMarketing("/", { width: 1280 });
    expect(names(headerNav()?.querySelectorAll("a") ?? [])).toEqual(order);
    expect(names(wide.screen.getByRole("contentinfo").element().querySelectorAll("a"))).toEqual(order);
  });

  test("the phone menu lists Features, About, FAQ in that order", async () => {
    const phone = await openMarketing("/", { width: 420 });
    await userEvent.click(phone.screen.getByRole("button", { name: "Menu" }));
    expect(names(menuPanel()?.querySelectorAll("a") ?? [])).toEqual(order);
  });

  test("at 360 nothing scrolls sideways and the header's button fits", async () => {
    const { screen } = await openMarketing("/", { width: 360 });
    expect(scrollsSideways()).toBe(false);
    const box = screen.getByRole("banner").getByRole("link", { name: "Join the beta" }).element();
    const rect = box.getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
  });

  test.each(["light", "dark"] as const)(
    "the accent band's text reads at 4.5:1 on both ends of its gradient in %s",
    async (theme) => {
      await renderInRouter(
        <p className={BAND_ACCENT} data-probe>
          Words on the band
        </p>,
        { theme },
      );
      const band = await found(() => document.querySelector("[data-probe]"));
      const { backgroundImage, color } = getComputedStyle(band);
      // The gradient's colours as the band computes them: its innermost functions, `oklch(…)` and the like.
      const ends = backgroundImage.match(/[\w-]+\([^()]*\)/g) ?? [];
      expect(ends, backgroundImage).toHaveLength(2);
      for (const end of ends) {
        const painted = rgba(end);
        expect(painted[3], `${end} is opaque`).toBe(1);
        expect(ratio(rgba(color), painted), end).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

describe("the header fits in each language", () => {
  const LANGUAGES = [
    ["English", "/", layoutContent.header.waitlist],
    ["Spanish", "/es", layoutContentEs.header.waitlist],
  ] as const;
  const WIDTHS = [767, 768, 800, 829, 830, 900, 901, 918, 919, 1024, 1151, 1152, 1280];
  /** How many lines an element's text takes. */
  const lines = (el: Element) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  };

  test.each(LANGUAGES.flatMap((language) => WIDTHS.map((width) => [width, ...language] as const)))(
    "at %i px in %s nothing scrolls sideways and the waitlist button is on screen",
    async (width, _, path, waitlist) => {
      const { screen } = await openMarketing(path, { width });
      const button = screen.getByRole("banner").getByRole("link", { name: waitlist });
      await expect.element(button).toBeVisible();
      expect(scrollsSideways()).toBe(false);
      const { left, right } = button.element().getBoundingClientRect();
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(window.innerWidth);
    },
  );

  test.each(LANGUAGES)("in %s at 1280 each header link is on one line", async (_, path) => {
    await openMarketing(path, { width: 1280 });
    await expect.poll(() => shown(headerNav())).toBe(true);
    // Every link but the wordmark's, whose logo is drawn on two lines.
    const links = [...(document.querySelector("header")?.querySelectorAll("a") ?? [])].filter(
      (a) => a.checkVisibility({ visibilityProperty: true }) && a.getAttribute("href") !== path,
    );
    expect(links.length).toBeGreaterThan(4);
    for (const link of links) expect(lines(link), link.textContent ?? "").toBe(1);
  });
});
