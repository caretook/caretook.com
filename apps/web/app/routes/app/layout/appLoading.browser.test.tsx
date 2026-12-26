import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, test } from "vitest";
import { cdp, page } from "vitest/browser";
import { STARTUP_WORDS } from "~/lib/sync/startup";
import { applyLanguage } from "~/lib/i18n/language";
import { deviceText } from "~/lib/i18n/text";
import { HydrateFallback } from "~/root";
import { PageLoading } from "~/components/ui";
import { renderInRouter, renderWithDevice } from "../../../../test/device";
import { found } from "../../../../test/found";
import { TEST_GROUP } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";

// The loading screen while the app starts (B-806): root.tsx's HydrateFallback
// (the only one) shows it while the /app layout waits on the session and the
// local database, instead of a blank page. It stays invisible for its first
// 300 ms, follows the theme, and has no spinner or bar under reduced motion (emulated
// from this file, reset after each test).

/** Chrome DevTools, for media emulation (Vitest types the session loosely). */
const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };

afterEach(async () => {
  await devtools().send("Emulation.setEmulatedMedia", { features: [] });
});

const status = () => page.getByRole("status", { name: STARTUP_WORDS.app });
const screen = () => found(() => document.querySelector<HTMLElement>("[data-app-loading]"));
const opacity = (el: Element) => getComputedStyle(el).opacity;

/** Its one animation, paused, so the test reads it at a moment of its own choosing. */
const pausedAt = (el: HTMLElement, ms: number) => {
  const [appear] = el.getAnimations();
  expect(appear).toBeDefined();
  appear!.pause();
  appear!.currentTime = ms;
  return appear!;
};

describe("the loading screen", () => {
  test("HydrateFallback renders the mark and its first step as a status, with its bar", async () => {
    await renderInRouter(<HydrateFallback />);
    await expect.element(status()).toHaveTextContent(STARTUP_WORDS.app);
    const el = await screen();
    await expect.element(page.getByRole("progressbar", { name: "Starting Caretook" })).toBeInTheDocument();
    expect(el.querySelector("svg")).not.toBeNull();
    // A spinner in daisyUI's loading style, hidden from assistive tech.
    expect(el.querySelector(".loading.loading-spinner[aria-hidden='true']")).not.toBeNull();
  });

  test("nothing shows for the first 300 ms, then it fades in", async () => {
    await renderInRouter(<HydrateFallback />);
    const el = await screen();
    expect(getComputedStyle(el).animationDelay).toBe("0.3s");
    const appear = pausedAt(el, 0);
    expect(opacity(el)).toBe("0");
    appear.currentTime = 299;
    expect(opacity(el)).toBe("0");
    appear.play();
    await expect.poll(() => opacity(el)).toBe("1");
  });

  test("under reduced motion: no spinner or bar, and it appears at once at 300 ms", async () => {
    await devtools().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await renderInRouter(<HydrateFallback />);
    const el = await screen();
    const spinner = el.querySelector(".loading");
    expect(spinner).not.toBeNull();
    expect(getComputedStyle(spinner as Element).display).toBe("none");
    // Just the step line: no bar.
    const bar = el.querySelector("progress");
    expect(bar).not.toBeNull();
    expect(getComputedStyle(bar as Element).display).toBe("none");
    expect(getComputedStyle(el).animationDuration).toBe("0s");
    const appear = pausedAt(el, 299);
    expect(opacity(el)).toBe("0");
    appear.currentTime = 300;
    expect(opacity(el)).toBe("1");
  });

  test("follows the theme: the page's own surface and text, light and dark", async () => {
    for (const theme of ["light", "dark"] as const) {
      const { screen: rendered } = await renderInRouter(<HydrateFallback />, { theme });
      const el = await screen();
      expect(getComputedStyle(el).backgroundColor).toBe(getComputedStyle(document.body).backgroundColor);
      expect(getComputedStyle(el).color).toBe(getComputedStyle(document.body).color);
      await rendered.unmount();
    }
  });

  test("has the theme's horizon at its foot, and the page loader carrying it on has the same", async () => {
    const horizon = (el: Element) => {
      const { backgroundImage, backgroundPosition, backgroundSize } = getComputedStyle(el);
      return { backgroundImage, backgroundPosition, backgroundSize };
    };
    const images = new Set<string>();
    for (const theme of ["light", "dark"] as const) {
      const start = await renderInRouter(<HydrateFallback />, { theme });
      const el = await screen();
      const shown = horizon(el);
      expect(shown.backgroundImage).toContain("blue-ridge");
      images.add(shown.backgroundImage);
      await start.screen.unmount();
      const next = await renderInRouter(<PageLoading message="Syncing…" startup slowAfter={500} />, {
        theme,
      });
      expect(horizon(await found(() => document.querySelector("[data-page-loading]")))).toEqual(shown);
      // Slow too, when the frame and the buttons show (B-3926).
      await found(() => document.querySelector('[data-page-loading-startup="slow"]'));
      expect(horizon(await found(() => document.querySelector("[data-page-loading]")))).toEqual(shown);
      await next.screen.unmount();
    }
    expect(images.size).toBe(2);
    // The app's own page loads have none.
    await renderInRouter(<PageLoading message="Opening…" />);
    const inApp = await found(() => document.querySelector("[data-page-loading]"));
    expect(getComputedStyle(inApp).backgroundImage).toBe("none");
  });

  test("the /app layout shows it while the database opens, then the page", async () => {
    let opened!: () => void;
    const until = new Promise<void>((resolve) => (opened = resolve));
    await renderWithDevice({
      route: PROBE,
      url: `/app/groups/${TEST_GROUP.id}/timeline`,
      frame: true,
      settle: false,
      starting: { until, fallback: HydrateFallback },
    });
    await expect.element(status()).toBeInTheDocument();
    expect(document.querySelector("body header")).toBeNull();

    opened();
    await expect.element(page.getByRole("heading", { name: "Probe" })).toBeVisible();
    expect(document.querySelector("body header")).not.toBeNull();
    expect(document.querySelector("[data-app-loading]")).toBeNull();
  });
});

describe("the loading screen's language", () => {
  const Stub = createRoutesStub([{ path: "/", Component: () => <HydrateFallback /> }]);
  const SPANISH = "Abriendo Caretook…";
  const host = document.createElement("div");
  const words = () => host.querySelector('[role="status"]')?.textContent;
  const bar = () => host.querySelector("progress")?.getAttribute("aria-label");
  afterEach(() => {
    host.remove();
    document.documentElement.lang = "en";
  });

  /**
   * The page as `shell` holds it, hydrated on a device whose language is on
   * screen: the words before and at hydration's first render, and what React reported.
   */
  const hydrate = async (shell: "en" | "es") => {
    const shown = deviceText.language;
    await deviceText.changeLanguage(shell);
    document.documentElement.lang = shell;
    host.innerHTML = renderToString(<Stub />);
    document.body.append(host);
    const sent = words();
    await deviceText.changeLanguage(shown);
    const errors: unknown[] = [];
    const seen: (string | null)[] = [];
    const observer = new MutationObserver((list) => list.forEach((m) => seen.push(m.target.textContent)));
    observer.observe(host, { characterData: true, childList: true, subtree: true });
    const root = hydrateRoot(host, <Stub />, { onRecoverableError: (e) => errors.push(e) });
    await expect.poll(words).toBe(deviceText.language === "es" ? SPANISH : STARTUP_WORDS.app);
    observer.disconnect();
    return { sent, seen, errors, unmount: () => root.unmount() };
  };

  test("a Spanish shell is Spanish from the first render, and hydrates as it is", async () => {
    await applyLanguage("es");
    const { sent, seen, errors, unmount } = await hydrate("es");
    expect(sent).toBe(SPANISH);
    expect(bar()).toBe("Iniciando Caretook");
    expect(seen).toEqual([]);
    expect(errors).toEqual([]);
    unmount();
  });

  test("an English shell hydrates in English, then switches to Spanish", async () => {
    await applyLanguage("es");
    const { sent, errors, unmount } = await hydrate("en");
    expect(sent).toBe(STARTUP_WORDS.app);
    expect(bar()).toBe("Iniciando Caretook");
    expect(errors).toEqual([]);
    unmount();
  });

  test("a Spanish shell on a device in English switches to English", async () => {
    const { sent, errors, unmount } = await hydrate("es");
    expect(sent).toBe(SPANISH);
    expect(bar()).toBe("Starting Caretook");
    expect(errors).toEqual([]);
    unmount();
  });

  test("an English shell stays as it is in English", async () => {
    const { sent, seen, errors, unmount } = await hydrate("en");
    expect(sent).toBe(STARTUP_WORDS.app);
    expect(seen).toEqual([]);
    expect(errors).toEqual([]);
    unmount();
  });
});
