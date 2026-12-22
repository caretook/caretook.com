import { describe, expect, test, afterEach } from "vitest";
import { page, userEvent, cdp } from "vitest/browser";
import { heldLook } from "@caretook/ui/test";
import { timelineWelcome } from "~/lib/app-shell/gettingStarted";
import { unsavedSentence } from "~/lib/app-shell/unsavedChanges";
import { applyLanguage } from "~/lib/i18n/language";
import { renderWithDevice } from "../../../../test/device";
import type { DeviceRoute } from "../../../../test/device";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER, fx } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";
import { signOutWarning } from "~/components/shell";
import { APP_HEADER } from "~/lib/app-shell/appHeader";
import { appUrls } from "~/lib/app-shell/appUrls";
import { entries } from "@caretook/data/i18n";
import { waitUntil, fixClock, found } from "../../../../test/found";
import { openTimeline, rows } from "../groups/timeline/timelineWorld";
import { CLOCK, MEDICATION_ROUTES, SCHEDULE, world } from "../groups/medications/medicationWorld";
import { NOW, openPlanner } from "../groups/planner/plannerWorld";
import * as booklet from "../groups/booklet/route";

describe("frame spanish", () => {
  // The app frame in Spanish: what it names its controls, and that its longer words fit the header.

  const NAMES = ["Cronología", "Planificador", "Medicamentos", "Profesionales"];
  const open = (width: number) =>
    renderWithDevice({ route: PROBE, url: `/app/groups/${TEST_GROUP.id}/timeline`, frame: true, width });
  const account = () => page.getByRole("button", { name: `Menú de la cuenta de ${TEST_USER.name}` });

  describe("the frame in Spanish", () => {
    test("names its navigation, search and menus, and follows a switch back to English", async () => {
      await applyLanguage("es");
      await open(420);
      const nav = page.getByRole("navigation", { name: "Secciones del grupo" });
      for (const name of NAMES) await expect.element(nav.getByRole("link", { name })).toBeVisible();
      await expect
        .element(page.getByRole("link", { name: "Buscar en este grupo de cuidado" }))
        .toBeInTheDocument();
      await userEvent.click(page.getByRole("button", { name: /cambiar de grupo de cuidado$/ }));
      await expect
        .element(page.getByRole("menuitem", { name: `Perfil de ${TEST_RECIPIENT.preferredName}` }))
        .toBeVisible();
      await userEvent.keyboard("{Escape}");
      await userEvent.click(account());
      await expect.element(page.getByRole("menuitem", { name: "Cerrar sesión" })).toBeVisible();
      await expect.element(page.getByRole("menuitemradio", { name: "Oscuro" })).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await applyLanguage("en");
      await expect.element(page.getByRole("navigation", { name: "Group sections" })).toBeInTheDocument();
    });

    // The narrowest width with the sections in the header, and a wide one.
    for (const width of [640, 1280])
      test(`at ${width} the sections stay on screen, clear of both menus`, async () => {
        await applyLanguage("es");
        await open(width);
        await expect.element(account()).toBeVisible();
        const links = [...document.querySelectorAll('[data-region="sections"] a')];
        expect(links.map((a) => a.textContent?.trim())).toEqual(NAMES);
        const group = page
          .getByRole("button", { name: /cambiar de grupo de cuidado$/ })
          .element()
          .getBoundingClientRect();
        const user = account().element().getBoundingClientRect();
        for (const link of links) {
          const { left, right } = link.getBoundingClientRect();
          expect(left).toBeGreaterThanOrEqual(group.right);
          expect(right).toBeLessThanOrEqual(user.left);
        }
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      });
  });

  test("the frame's sentences are Spanish, counts and the server's reasons included", async () => {
    await applyLanguage("es");
    expect(signOutWarning(1).title).toBe("1 cambio no llegó al servidor");
    expect(signOutWarning(2).message).toBe("¿Cerrar sesión y perderlos?");
    expect(timelineWelcome({ role: "easy_viewer", setsUp: false })).toContain("marcar las tareas");
    expect(
      unsavedSentence({
        table: "tag",
        op: "DELETE",
        code: "tagService:notFound",
        issues: [],
        label: "Sueño",
      }),
    ).toBe("La eliminación de la etiqueta “Sueño” no se guardó: ya no existe");
  });
});

describe("header sticky", () => {
  // B-1138: the /app header stays at the top of the screen while the page
  // scrolls, compact once it has scrolled and full again at the top, with its
  // search and menus still there to open; the Timeline's sticky day headers sit
  // just under it.

  const header = () => document.querySelector<HTMLElement>("body header[data-app-header]")!;
  const height = () => header().getBoundingClientRect().height;
  const groupButton = () => page.getByRole("button", { name: /switch care group$/ });
  const userButton = () => page.getByRole("button", { name: `Account menu for ${TEST_USER.name}` });
  const searchLink = () => page.getByRole("link", { name: "Search this care group" });

  /** Chrome DevTools, for reduced-motion emulation (Vitest types the session loosely). */
  const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

  const openProbe = (width = 420) =>
    renderWithDevice({
      route: PROBE,
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      frame: true,
      width,
      fixtures: [fx.note({ text: "Slept well" })],
    });

  /** Scroll the window to `y` (with page enough to get there), and wait for the header to finish easing. */
  const scrollTo = async (y: number, to: number) => {
    window.scrollTo(0, y);
    await expect.poll(() => window.scrollY).toBe(y);
    await expect.poll(height).toBeCloseTo(to, 0);
  };

  /** The element on top at an element's centre: the element itself (or inside it) when nothing covers it. */
  const onTop = (el: Element) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  };

  afterEach(() => {
    document.body.style.minHeight = "";
    window.scrollTo(0, 0);
  });

  describe("the header while scrolling", () => {
    test("eases between full and compact (not under reduced motion); still at the top when scrolled, compact, full again at the top; search and both menus open", async () => {
      const device = await openProbe();
      await expect.element(userButton()).toBeVisible();
      const root = getComputedStyle(document.documentElement);
      expect(root.transitionProperty).toContain("--app-header-squeeze");
      expect(parseFloat(root.transitionDuration)).toBeGreaterThan(0);
      await devtools().send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      try {
        expect(
          getComputedStyle(document.documentElement)
            .transitionDuration.split(",")
            .every((d) => parseFloat(d) === 0),
        ).toBe(true);
      } finally {
        await devtools().send("Emulation.setEmulatedMedia", { features: [] });
      }

      expect(height()).toBeCloseTo(APP_HEADER.full, 0);
      const main = document.querySelector("main");
      expect(main).not.toBeNull();
      const mainTop = main?.getBoundingClientRect().top;
      expect(mainTop, "the page starts under the full header").toBeGreaterThanOrEqual(APP_HEADER.full);
      const controls = [userButton(), searchLink(), groupButton()].map((c) => c.element());
      const sizes = controls.map((el) => el.getBoundingClientRect().height);
      document.body.style.minHeight = "4000px";

      await scrollTo(600, APP_HEADER.compact);
      expect(header().getBoundingClientRect().top).toBe(0);
      expect(header().dataset.compact).toBe("");
      controls.forEach((el, i) => {
        const box = el.getBoundingClientRect();
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.bottom).toBeLessThanOrEqual(APP_HEADER.compact);
        expect(box.height, "the same size target as at the top").toBe(sizes[i]);
      });
      // A few pixels from the top is still full; past them it's compact.
      await scrollTo(APP_HEADER.compactPast, APP_HEADER.full);
      await scrollTo(APP_HEADER.compactPast + 4, APP_HEADER.compact);

      await scrollTo(0, APP_HEADER.full);
      expect(header().dataset.compact).toBeUndefined();
      expect(main?.getBoundingClientRect().top, "the page didn't move").toBe(mainTop);

      // Scrolled down, search and the menus are still there to open.
      await scrollTo(800, APP_HEADER.compact);
      for (const button of [groupButton(), userButton()]) {
        expect(onTop(button.element()), "nothing covers it").toBe(true);
        await userEvent.click(button);
        const menu = page.getByRole("menu");
        await expect.element(menu).toBeVisible();
        expect(onTop(menu.element()), "the menu shows over the page").toBe(true);
        await userEvent.keyboard("{Escape}");
        await expect.element(menu).not.toBeInTheDocument();
        expect(window.scrollY, "opening it kept the scroll").toBe(800);
      }

      expect(onTop(searchLink().element())).toBe(true);
      await userEvent.click(searchLink());
      await expect.poll(device.location).toBe(appUrls.search(TEST_GROUP.id));
    });
  });

  describe("the Timeline's day headers", () => {
    test("a day header sticks just under the header; a row's kind link tapped from the top, across the compact switch, filters", async () => {
      const device = await openTimeline({ frame: true });
      await waitUntil(() => rows().length > 0, "the first rows");
      const days = [...document.querySelectorAll<HTMLElement>("main section[aria-labelledby^='day-']")];
      expect(days.length, "days enough to scroll").toBeGreaterThan(3);
      // Into the third day, past its top.
      const third = days[2]!;
      await scrollTo(third.getBoundingClientRect().top + window.scrollY + 40, APP_HEADER.compact);
      const bar = header().getBoundingClientRect();
      expect(bar.top).toBe(0);
      const stuck = third.querySelector<HTMLElement>("[data-day-header]")!;
      expect(third.getBoundingClientRect().top, "the day has scrolled past the header").toBeLessThan(
        bar.bottom,
      );
      expect(stuck.getBoundingClientRect().top).toBeCloseTo(bar.bottom, 0);
      const heading = stuck.querySelector("h3");
      expect(heading).not.toBeNull();
      expect(!!heading && onTop(heading), "the day's heading shows").toBe(true);

      // Back at the top, the first day's header is under the full header.
      await scrollTo(0, APP_HEADER.full);
      const first = days[0]!.querySelector<HTMLElement>("[data-day-header]")!;
      expect(first.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        header().getBoundingClientRect().bottom,
      );

      await waitUntil(() => rows().length > 3, "rows enough to scroll");
      // The last row: the tap scrolls it into view, well past the compact switch.
      const link = rows().at(-1)?.querySelector<HTMLAnchorElement>('a[href*="kind="]');
      expect(link, "the row's kind filter").toBeTruthy();
      if (!link) return;
      const kind = new URL(link.href).searchParams.get("kind");
      expect(link.getBoundingClientRect().top, "below the screen at first").toBeGreaterThan(
        window.innerHeight,
      );

      // Scrolled into view as a tap does, the link is on top while the header
      // eases and after it has settled.
      link.scrollIntoView({ block: "center" });
      expect(window.scrollY).toBeGreaterThan(APP_HEADER.compactPast);
      expect(onTop(link), "on top as the header starts to shrink").toBe(true);
      await expect.poll(height).toBeCloseTo(APP_HEADER.compact, 0);
      expect(onTop(link), "on top once the header is compact").toBe(true);

      // The scroll also loads the older page. The tap finds the link by its names
      // ("Show only vitals" in its day), as they were when it was asked for: that
      // page brings the day a second one, so it's all in before the tap.
      const older = () => document.querySelector("[data-older-entries] [role=status]");
      await waitUntil(() => older()?.textContent === entries.text.older.end, "every older entry");

      // From the top again, a real tap (which scrolls it in itself) lands on it.
      await scrollTo(0, APP_HEADER.full);
      const targets: boolean[] = [];
      const record = (e: Event) => targets.push(e.target instanceof Node && link.contains(e.target));
      window.addEventListener("pointerdown", record, true);
      window.addEventListener("click", record, true);
      try {
        await userEvent.click(link);
        await expect.poll(device.location).toContain(`kind=${kind}`);
      } finally {
        window.removeEventListener("pointerdown", record, true);
        window.removeEventListener("click", record, true);
      }
      expect(targets.length, "the tap reached the page").toBeGreaterThan(0);
      expect(targets.every(Boolean), "every event of the tap hit the link").toBe(true);
    });
  });
});

describe("typeface", () => {
  // The typeface (B-415): app.css's @font-face and --font-sans, on /app pages in
  // the frame. The family is found and loaded from our own files; code keeps the
  // monospace stack; and the wider face doesn't push a narrow phone's page
  // sideways (the Medications and Planner tab bars, a header with a title and
  // two actions, the app header and the bottom bar).

  const FAMILY = "Atkinson Hyperlegible Next";

  const openMedications = (width = 420) =>
    renderWithDevice({
      route: MEDICATION_ROUTES,
      url: SCHEDULE,
      role: "caretaker",
      fixtures: world(),
      frame: true,
      width,
    });

  const firstFamily = (el: Element) =>
    getComputedStyle(el)
      .fontFamily.split(",")[0]!
      .trim()
      .replace(/^["']|["']$/g, "");

  /** The page doesn't scroll sideways, once the face has loaded (it is what could widen it). */
  async function noSidewaysScroll() {
    await document.fonts.ready;
    const root = document.documentElement;
    await expect.poll(() => root.scrollWidth - root.clientWidth).toBeLessThanOrEqual(0);
  }

  describe("the typeface", () => {
    test("the body and a button use it, its file loads, code keeps the monospace stack, and the page doesn't scroll sideways at 420", async () => {
      fixClock(CLOCK);
      await openMedications();
      const button = await found(() => document.querySelector("main header button"));
      expect(firstFamily(document.body)).toBe(FAMILY);
      expect(firstFamily(button)).toBe(FAMILY);

      // Loading it finds a face (the @font-face file was served), for upright and italic.
      for (const style of ["normal", "italic"]) {
        const faces = await document.fonts.load(`${style} 400 16px "${FAMILY}"`);
        expect(faces.length).toBeGreaterThan(0);
        expect(faces.every((f) => f.status === "loaded")).toBe(true);
      }
      expect(document.fonts.check(`600 16px "${FAMILY}"`)).toBe(true);

      const code = document.createElement("code");
      code.textContent = "I l 1 O 0";
      (await found(() => document.querySelector("main"))).append(code);
      expect(firstFamily(code)).toBe("ui-monospace");
      code.remove();

      // The wider face doesn't push the page sideways at 420 either (the 320 cases below are the narrowest).
      await noSidewaysScroll();
    });
  });

  describe.each([320])("at %i px nothing scrolls the page sideways", (width) => {
    test("Medications: its tab bar, its header (the title, Print and Add), the app header and the bottom bar", async () => {
      fixClock(CLOCK);
      await openMedications(width);
      await found(() => document.querySelector('main nav[aria-label="Medications tabs"]'));
      const header = await found(() => document.querySelector("main header"));
      expect(header.querySelector("h1")).not.toBeNull();
      expect(header.querySelectorAll("button, a").length).toBeGreaterThanOrEqual(2);
      expect(document.querySelector("nav[data-tab-bar]")).not.toBeNull();
      await noSidewaysScroll();
    });

    test("the Planner: its tab bar and header", async () => {
      fixClock(NOW);
      await openPlanner({ frame: true, width });
      await found(() => document.querySelector("main header h1"));
      await found(() => document.querySelector("main nav a[aria-current='page']"));
      await noSidewaysScroll();
    });
  });
});

describe("group menu booklet", () => {
  // The group menu's Print care booklet: just above Group settings, opening the
  // whole booklet, for the roles the booklet serves; the easy roles, whom the
  // booklet turns away, never see it; the booklet's Back returns to the page it
  // was opened from. The real /app frame (`frame: true`) around a probe at the
  // timeline's path and the booklet at its own.

  const BOOKLET_ROUTE: DeviceRoute = { path: "/app/groups/:groupId/booklet", module: booklet };

  const open = (role: "owner" | "easy_helper") =>
    renderWithDevice({
      route: [PROBE, BOOKLET_ROUTE],
      url: appUrls.timeline(TEST_GROUP.id),
      frame: true,
      role,
    });

  const groupButton = () =>
    document.querySelector<HTMLButtonElement>('header button[aria-label$="switch care group"]');
  const items = () =>
    [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map(
      (el) => el.textContent?.trim() ?? "",
    );

  describe("the group menu's Print care booklet", () => {
    test("an owner's sits just above Group settings and opens the whole booklet", async () => {
      const device = await open("owner");
      await userEvent.click(await found(groupButton));
      await expect.element(page.getByRole("menu")).toBeVisible();
      expect(items().slice(-2)).toEqual(["Print care booklet", "Group settings"]);
      await userEvent.click(page.getByRole("menuitem", { name: "Print care booklet" }));
      await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id));
      await expect.element(page.getByRole("heading", { name: "Care booklet", level: 1 })).toBeVisible();

      // Back returns to the page it was opened from, a step back in history.
      await userEvent.click(page.getByRole("link", { name: "Back", exact: true }));
      await expect.poll(device.location).toBe(appUrls.timeline(TEST_GROUP.id));
    });

    test("an easy role has none", async () => {
      await open("easy_helper");
      await waitUntil(
        () => !!document.querySelector(`header button[aria-label="Account menu for ${TEST_USER.name}"]`),
        "the header",
      );
      expect(groupButton()).toBeNull();
      expect(document.querySelector(`a[href="${appUrls.booklet(TEST_GROUP.id)}"]`)).toBeNull();
    });
  });
});

describe("the phone's tab bar held down", () => {
  test("each link fills before its page opens, the current one too", async () => {
    await renderWithDevice({
      route: PROBE,
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      frame: true,
      width: 420,
    });
    await waitUntil(() => document.querySelectorAll("[data-tab-bar] a").length === 4, "the tab bar");
    for (const link of document.querySelectorAll("[data-tab-bar] a")) {
      const { rest, held } = await heldLook(link);
      expect(held.backgroundColor, link.textContent ?? "").not.toBe(rest.backgroundColor);
    }
  });
});
