import { afterEach, describe, expect, it, vi } from "vitest";
import { auth, common } from "@caretook/data/i18n";
import { documentLanguage } from "./documentLanguage";
import {
  applyLanguage,
  deviceLanguage,
  languageCookie,
  rememberLanguage,
  startLanguage,
  type DeviceInputs,
} from "./language";
import { deviceText, textOf } from "./text";

const inputs = (over: Partial<DeviceInputs> = {}): DeviceInputs => ({
  saved: null,
  cookies: "",
  browserLanguages: [],
  ...over,
});

afterEach(async () => {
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

describe("documentLanguage", () => {
  it("is the language on screen, and English on the pages written in English only", () => {
    expect(documentLanguage("es", ["root", "routes/sign-in"])).toBe("es");
    expect(documentLanguage("es", ["root", "app", "routes/app/home/route"])).toBe("es");
    expect(documentLanguage("es", ["root", "web", "marketing", "routes/marketing/faq/route"])).toBe("en");
    expect(documentLanguage("es", ["root", "web", "routes/admin/layout/route"])).toBe("en");
  });
});
