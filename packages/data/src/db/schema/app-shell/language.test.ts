import { describe, expect, it } from "vitest";
import {
  LANGUAGE_COOKIE,
  languageFromCookies,
  parseAcceptLanguage,
  parseLanguage,
  requestedLanguage,
  resolveLanguage,
} from "./language";
import { resolveLanguagePreference, userPreferencesZSchema } from "./userPreferences";

describe("resolveLanguage", () => {
  it("takes the preference first, then the cookie, then the browser's list", () => {
    expect(resolveLanguage({ preference: "es", cookie: "en", browserLanguages: ["en"] })).toBe("es");
    expect(resolveLanguage({ preference: "en", cookie: "es", browserLanguages: ["es"] })).toBe("en");
    expect(resolveLanguage({ cookie: "es", browserLanguages: ["en"] })).toBe("es");
    expect(resolveLanguage({ browserLanguages: ["es", "en"] })).toBe("es");
    expect(resolveLanguage({ browserLanguages: ["en", "es"] })).toBe("en");
  });

  it("reads a regional variant as its base language", () => {
    expect(resolveLanguage({ browserLanguages: ["es-MX"] })).toBe("es");
    expect(resolveLanguage({ preference: "ES-419" })).toBe("es");
    expect(resolveLanguage({ browserLanguages: ["es-Latn-MX"] })).toBe("es");
  });

  it("skips values it doesn't speak or can't read", () => {
    expect(resolveLanguage({ preference: "fr", cookie: "es" })).toBe("es");
    expect(resolveLanguage({ browserLanguages: ["fr-CA", "es-MX", "en"] })).toBe("es");
    for (const bad of ["", " ", "es_MX", "español", "esperanto", "es;q=1", 7, null, {}, ["es"]])
      expect(resolveLanguage({ preference: bad, cookie: bad, browserLanguages: [bad] })).toBe("en");
  });

  it("is English with nothing to go on", () => {
    expect(resolveLanguage({})).toBe("en");
    expect(resolveLanguage({ preference: null, cookie: null, browserLanguages: null })).toBe("en");
    expect(resolveLanguage({ browserLanguages: [] })).toBe("en");
  });
});

describe("requestedLanguage", () => {
  it("prefers the cookie, then the first browser language we speak", () => {
    expect(requestedLanguage({ cookie: "en", browserLanguages: ["es"] })).toBe("en");
    expect(requestedLanguage({ cookie: "fr", browserLanguages: ["fr-CA", "es-MX", "en"] })).toBe("es");
  });
  it("is undefined when neither names a language we speak", () => {
    expect(requestedLanguage({})).toBeUndefined();
    expect(requestedLanguage({ cookie: null, browserLanguages: ["fr", 5] })).toBeUndefined();
  });
});

describe("parseLanguage", () => {
  it("doesn't take a language whose tag only starts like ours", () => {
    expect(parseLanguage("est")).toBeNull();
    expect(parseLanguage("eng-US")).toBeNull();
  });
});

describe("parseAcceptLanguage", () => {
  it("puts the most wanted first, a tie in the header's order", () => {
    expect(parseAcceptLanguage("en;q=0.5, es-MX, fr;q=0.8, es;q=0.8")).toEqual(["es-MX", "fr", "es", "en"]);
  });

  it("leaves out what isn't wanted and what it can't read", () => {
    expect(parseAcceptLanguage("es;q=0, *, en;q=abc, fr;q=2, de")).toEqual(["de"]);
    expect(parseAcceptLanguage(null)).toEqual([]);
    expect(parseAcceptLanguage("")).toEqual([]);
  });
});

describe("languageFromCookies", () => {
  it("finds the cookie among others, by its whole name", () => {
    expect(languageFromCookies(`a=1; ${LANGUAGE_COOKIE}=es; b=en`)).toBe("es");
    expect(languageFromCookies(`x${LANGUAGE_COOKIE}=es`)).toBeNull();
    expect(languageFromCookies(`${LANGUAGE_COOKIE}=xx`)).toBeNull();
    expect(languageFromCookies(null)).toBeNull();
  });
});

describe("the saved preference", () => {
  it("is optional, and only a language we speak", () => {
    expect(userPreferencesZSchema.safeParse({}).success).toBe(true);
    expect(userPreferencesZSchema.safeParse({ language: "es" }).success).toBe(true);
    expect(userPreferencesZSchema.safeParse({ language: "es-MX" }).success).toBe(false);
    expect(resolveLanguagePreference({ language: "es" })).toBe("es");
    expect(resolveLanguagePreference({})).toBeUndefined();
    expect(resolveLanguagePreference(null)).toBeUndefined();
  });
});
