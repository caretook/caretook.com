import type * as I18n from "@caretook/data/i18n";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth, common } from "@caretook/data/i18n";
import { languageCookie, rememberLanguage } from "./chooseLanguage";
import { documentLanguage } from "./documentLanguage";
import { applyLanguage, deviceLanguage, startLanguage, type DeviceInputs } from "./language";
import { deviceText, textOf } from "./text";

const { loads } = vi.hoisted(() => ({ loads: vi.fn() }));
vi.mock("@caretook/data/i18n", async (original) => {
  const real = await original<typeof I18n>();
  return {
    ...real,
    // Asked for, then answered: the real text, unless a test gives an answer of its own.
    loadTranslations: async (language: "en" | "es", group: "public" | "app") => {
      const answer: unknown = loads(language, group);
      await answer;
      return real.loadTranslations(language, group);
    },
  };
});

const inputs = (over: Partial<DeviceInputs> = {}): DeviceInputs => ({
  saved: null,
  cookies: "",
  browserLanguages: [],
  ...over,
});

afterEach(async () => {
  loads.mockReset();
  vi.unstubAllGlobals();
  await applyLanguage("en");
});

describe("deviceLanguage", () => {
  it("is the device's own copy, which needs no server: the native and offline start", () => {
    expect(
      deviceLanguage(inputs({ saved: "es", cookies: "caretook:lang=en", browserLanguages: ["en-US"] })),
    ).toBe("es");
  });

  it("is the cookie next, then the browser's languages, then English", () => {
    expect(deviceLanguage(inputs({ cookies: "a=b; caretook:lang=es", browserLanguages: ["en-US"] }))).toBe(
      "es",
    );
    expect(deviceLanguage(inputs({ browserLanguages: ["fr-FR", "es-MX", "en"] }))).toBe("es");
    expect(deviceLanguage(inputs())).toBe("en");
  });

  it("skips a copy it can't read", () => {
    expect(deviceLanguage(inputs({ saved: "{}", browserLanguages: ["es"] }))).toBe("es");
  });
});

describe("the kept choice", () => {
  it("is a one-year cookie with the code alone, secure on https", () => {
    expect(languageCookie("es", "http:")).toBe("caretook:lang=es; Path=/; Max-Age=31536000; SameSite=Lax");
    expect(languageCookie("es", "https:")).toMatch(/; SameSite=Lax; Secure$/);
  });

  it("is written to the cookie and the device's copy, and blocked storage breaks nothing", () => {
    const doc = { cookie: "" };
    const setItem = vi.fn();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("location", { protocol: "https:" });
    vi.stubGlobal("localStorage", { setItem });
    rememberLanguage("es");
    expect(doc.cookie).toBe(languageCookie("es", "https:"));
    expect(setItem).toHaveBeenCalledWith("caretook:lang", "es");
    setItem.mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => rememberLanguage("en")).not.toThrow();
  });
});

describe("the device's text", () => {
  it("starts in English at once, with nothing to wait for", () => {
    expect(startLanguage(inputs({ browserLanguages: ["en-US"] }))).toBeNull();
  });

  it("starts in the saved language, its text loaded first", async () => {
    await startLanguage(inputs({ saved: "es" }));
    expect(textOf(auth)("signIn.submit")).toBe("Iniciar sesión");
    expect(textOf(common)("language.label")).toBe("Idioma");
  });

  it("shows the newest choice, whichever text arrives last", async () => {
    const outcomes = await Promise.all([applyLanguage("es"), applyLanguage("en")]);
    expect(outcomes).toEqual([false, true]);
    expect(deviceText.language).toBe("en");
  });

  it("throws for a key with no text", () => {
    // @ts-expect-error -- not a key: the catalogs' types refuse it
    expect(() => textOf(auth)("no.such.key")).toThrow("No text for auth:no.such.key");
  });
});

describe("the text a page loads", () => {
  /** The module as a page of its own has it, at `pathname`. */
  /** `lang` is `<html lang>`, the language the server rendered the page in. */
  const pageAt = async (pathname: string, lang = "en") => {
    vi.resetModules();
    vi.stubGlobal("location", { pathname, protocol: "https:" });
    vi.stubGlobal("localStorage", { setItem: vi.fn() });
    vi.stubGlobal("document", { cookie: "", documentElement: { lang } });
    return {
      ...(await import("./language")),
      ...(await import("./chooseLanguage")),
      text: (await import("./text")).deviceText,
    };
  };
  const asked = () => [...new Set(loads.mock.calls.map(([, group]) => group as string))];
  const moveTo = (pathname: string) => vi.stubGlobal("location", { pathname, protocol: "https:" });
  const held = (group: string) => {
    let arrive = () => {};
    const wait = new Promise<void>((resolve) => (arrive = resolve));
    loads.mockImplementation((_language, asks) => (asks === group ? wait : undefined));
    return () => arrive();
  };
  const failing = (group: string) =>
    loads.mockImplementation((_language, asks) =>
      asks === group ? Promise.reject(new TypeError("offline")) : undefined,
    );

  beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("is the public text alone at a signed-out start, and at a switch there", async () => {
    const page = await pageAt("/sign-in");
    await page.startLanguage(inputs({ saved: "es" }));
    expect(page.text.language).toBe("es");
    await page.chooseLanguage("en");
    expect(await page.chooseLanguage("es")).toBe("shown");
    expect(asked()).toEqual(["public"]);
  });

  it("is the rendered language's public text at a start on a translated page, the device staying in its own", async () => {
    const page = await pageAt("/es/contact", "es");
    await page.startLanguage(inputs({ browserLanguages: ["en-US"] }));
    expect(page.text.language).toBe("en");
    expect(page.text.hasResourceBundle("es", "publicForms")).toBe(true);
    expect(asked()).toEqual(["public"]);
  });

  it("is nothing at a start on an English device on a shared page the server rendered in Spanish", async () => {
    for (const path of ["/sign-in", "/app/groups/1/timeline"]) {
      const page = await pageAt(path, "es");
      expect(page.startLanguage(inputs({ saved: "en" }))).toBeNull();
    }
    expect(asked()).toEqual([]);
  });

  it("is the public text of an /es/ page on an English device, and a Spanish device still loads its groups", async () => {
    const about = await pageAt("/es/about", "es");
    await about.startLanguage(inputs({ saved: "en" }));
    expect(asked()).toEqual(["public"]);
    loads.mockClear();
    const app = await pageAt("/app/groups/1/timeline");
    await app.startLanguage(inputs({ saved: "es" }));
    expect(asked()).toEqual(["public", "app"]);
  });

  it("is all of it at a start in the app, and on the pages that lead into it", async () => {
    const page = await pageAt("/app/groups/1/timeline");
    await page.startLanguage(inputs({ saved: "es" }));
    expect(page.text.language).toBe("es");
    expect(asked()).toEqual(["public", "app"]);
    expect(page.groupsOf("/invite/abc")).toEqual(["public", "app"]);
    expect(page.groupsOf("/application")).toEqual(["public"]);
  });

  it("on a signed-out page doesn't need the app's, which entering the app loads", async () => {
    const page = await pageAt("/sign-in");
    failing("app");
    expect(await page.chooseLanguage("es")).toBe("shown");
    expect(page.text.hasResourceBundle("es", "labels")).toBe(false);
    loads.mockReset();
    await page.enterApp();
    expect(asked()).toContain("app");
    expect(page.text.hasResourceBundle("es", "labels")).toBe(true);
    expect(page.text.language).toBe("es");
    loads.mockClear();
    await page.enterApp();
    expect(loads).not.toHaveBeenCalled();
  });

  it("is nothing on entering the app in English", async () => {
    const page = await pageAt("/sign-in");
    await page.enterApp();
    expect(loads).not.toHaveBeenCalled();
  });

  it("lets the app open in English when it fails, and a switch there leave the page as it was", async () => {
    const page = await pageAt("/sign-in");
    failing("app");
    await page.chooseLanguage("es");
    await page.enterApp();
    expect(page.text.language).toBe("en");
    moveTo("/app");
    expect(await page.chooseLanguage("es")).toBe("failed");
    expect(page.text.language).toBe("en");
    // Nothing the person didn't see is opened in: an entry after a failed choice stays in English.
    loads.mockClear();
    await page.enterApp();
    expect(loads).not.toHaveBeenCalled();
  });

  it("is waited for START_WAIT_MS at most: the app opens in English, then shows it when it comes", async () => {
    const page = await pageAt("/sign-in");
    const arrive = held("app");
    await page.chooseLanguage("es");
    vi.useFakeTimers();
    const entered = vi.fn();
    void page.enterApp().then(entered);
    await vi.advanceTimersByTimeAsync(page.START_WAIT_MS - 1);
    expect(entered).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(entered).toHaveBeenCalled();
    expect(page.text.language).toBe("en");
    // On the app's pages nothing waits again, even with a load under way.
    moveTo("/app");
    void page.chooseLanguage("es");
    await page.enterApp();
    vi.useRealTimers();
    arrive();
    await vi.waitFor(() => expect(page.text.language).toBe("es"));
  });

  it("is waited for once at a start in the app", async () => {
    const page = await pageAt("/app");
    held("app");
    vi.useFakeTimers();
    const started = page.startLanguage(inputs({ saved: "es" }));
    await vi.advanceTimersByTimeAsync(page.START_WAIT_MS);
    await started;
    await page.enterApp();
    expect(page.text.language).toBe("en");
  });

  it("of a signed-out page that arrives in the app waits for the app's", async () => {
    const page = await pageAt("/sign-in");
    const arrive = held("public");
    const chosen = page.chooseLanguage("es");
    moveTo("/app");
    arrive();
    expect(await chosen).toBe("shown");
    expect(page.text.hasResourceBundle("es", "labels")).toBe(true);
  });
});

describe("documentLanguage", () => {
  it("is the language on screen, and English on the pages written in English only", () => {
    expect(documentLanguage("es", ["root", "routes/sign-in"])).toBe("es");
    expect(documentLanguage("es", ["root", "app", "routes/app/home/route"])).toBe("es");
    expect(documentLanguage("es", ["root", "web", "marketing", "routes/marketing/faq/route"])).toBe("en");
    expect(documentLanguage("es", ["root", "web", "routes/admin/layout/route"])).toBe("en");
  });

  it("is a translated page's own language, whatever the device's", () => {
    const spanishAbout = ["root", "web", "marketing", "es/about"];
    expect(documentLanguage("en", spanishAbout)).toBe("es");
    expect(documentLanguage("es", spanishAbout)).toBe("es");
    // Home in a Spanish browser with no cookie: English, as the address says.
    expect(documentLanguage("es", ["root", "web", "marketing", "routes/marketing/home/route"])).toBe("en");
  });
});
