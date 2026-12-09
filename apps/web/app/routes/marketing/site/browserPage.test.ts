import { describe, expect, it } from "vitest";

import { browserPage } from "./browserPage";

const CHROME = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

describe("browserPage", () => {
  it("sends a Spanish-first browser to the Spanish page", () => {
    expect(browserPage("/about", ["es", "en"], CHROME)).toBe("/es/about");
    expect(browserPage("/", ["es"], CHROME)).toBe("/es");
  });

  it("sends an English-first browser from a Spanish page to the English one", () => {
    expect(browserPage("/es/faq", ["en-US", "es"], CHROME)).toBe("/faq");
  });

  it("counts a regional Spanish as Spanish", () => {
    expect(browserPage("/about", ["es-MX"], CHROME)).toBe("/es/about");
  });

  it("never moves a crawler", () => {
    expect(browserPage("/about", ["es"], GOOGLEBOT)).toBeNull();
    expect(browserPage("/es/about", ["en"], GOOGLEBOT)).toBeNull();
  });

  it("stays on the page's own language", () => {
    expect(browserPage("/es/about", ["es"], CHROME)).toBeNull();
    expect(browserPage("/about", ["en"], CHROME)).toBeNull();
  });

  it("stays off paths that aren't site pages", () => {
    expect(browserPage("/app/today", ["es"], CHROME)).toBeNull();
  });

  it("stays when no browser language is one we speak", () => {
    expect(browserPage("/about", ["fr", "de-AT"], CHROME)).toBeNull();
    expect(browserPage("/about", [], CHROME)).toBeNull();
  });
});
