import { getLocalTimeZone } from "@internationalized/date";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyLanguage } from "../i18n/language";
import { localeFor } from "../i18n/locale";
import * as f from "./format";

const NOW = new Date("2027-06-09T19:00:00Z"); // Noon in Los Angeles.
beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  await applyLanguage("es");
  await applyLanguage("en");
});
afterEach(() => vi.useRealTimers());

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();
/** `Intl` puts narrow no-break spaces in: not what's tested. */
const plain = (text: string | null) => text?.replace(/[\u00a0\u202f]/g, " ");

describe("localTimeZone", () => {
  it("is the zone @internationalized/date, which the date fields use, calls local", () => {
    expect(f.localTimeZone()).toBe(getLocalTimeZone());
  });
});

describe("in English", () => {
  it("writes a day", () => {
    expect(f.formatDay(at(0), "en")).toBe("Today");
    expect(f.formatDay(at(-24 * 60), "en")).toBe("Yesterday");
    expect(f.formatDay("2027-06-01T19:00:00Z", "en")).toBe("Tuesday, June 1");
  });
  it("writes a time and an hour", () => {
    expect(plain(f.formatTime(at(0), "en"))).toBe("12:00 PM");
    expect(plain(f.formatHour(8, "en"))).toBe("8 AM");
  });
  it("notes the recipient's time and place only when their zone isn't the device's", () => {
    const home = { timeZone: "America/New_York", place: "Springfield, MA" };
    expect(f.formatTimeInZone(at(0), { ...home, timeZone: "America/Los_Angeles" }, "en")).toBeNull();
    expect(plain(f.formatTimeInZone(at(0), home, "en"))).toBe("3:00 PM in Springfield, MA");
    expect(plain(f.formatTimeInZone(at(0), { ...home, place: null }, "en"))).toBe("3:00 PM in New York");
    // Written in a third zone, at the same moment: still the recipient's time.
    expect(plain(f.formatTimeInZone("2027-06-09T21:00:00+02:00", home, "en"))).toBe(
      "3:00 PM in Springfield, MA",
    );
  });
  it("writes how long ago", () => {
    expect(f.formatAgo(at(-25), undefined, "en")).toBe("25m ago");
    expect(f.formatAgo(at(0), undefined, "en")).toBe("just now");
  });
  it("writes lists and a decimal number", () => {
    expect(f.formatList([], "en")).toBe("");
    expect(f.formatList(["Ann"], "en")).toBe("Ann");
    expect(f.formatList(["Ann", "Bo"], "en")).toBe("Ann and Bo");
    expect(f.formatList(["Ann", "Bo", "Cy"], "en")).toBe("Ann, Bo and Cy");
    expect(f.formatNumber(1234.56, 1, "en")).toBe("1,234.6");
  });
});

describe("in Spanish", () => {
  it("writes a day", () => {
    expect(f.formatDay(at(0), "es")).toBe("Hoy");
    expect(f.formatDay(at(-24 * 60), "es")).toBe("Ayer");
    expect(f.formatDay("2027-06-01T19:00:00Z", "es")).toBe("martes, 1 de junio");
  });
  it("writes a time, here and where the recipient lives, and an hour", () => {
    expect(plain(f.formatTime(at(0), "es"))).toBe("12:00 p.m.");
    const home = { timeZone: "America/New_York", place: null };
    expect(plain(f.formatTimeInZone(at(0), home, "es"))).toBe("3:00 p.m. en New York");
    expect(plain(f.formatHour(8, "es"))).toBe("8 a.m.");
  });
  it("writes how long ago", () => {
    expect(plain(f.formatAgo(at(-25), undefined, "es"))).toBe("hace 25 min");
    expect(f.formatAgo(at(0), undefined, "es")).toBe("hace un momento");
  });
  it('writes lists, "e" before an i, and a decimal number', () => {
    expect(f.formatList(["Ana"], "es")).toBe("Ana");
    expect(f.formatList(["Ana", "Luis"], "es")).toBe("Ana y Luis");
    expect(f.formatList(["Ana", "Luis", "Inés"], "es")).toBe("Ana, Luis e Inés");
    expect(f.formatNumber(1234.56, 1, "es")).toBe("1,234.6");
  });
  it("has day words for a heading", () => {
    expect(f.dayWords("es")).toEqual({ today: "Hoy", yesterday: "Ayer", tomorrow: "Mañana" });
  });
});

describe("localeFor", () => {
  it("is the device's own for its language, else the language's", () => {
    expect(localeFor("en", "en-GB")).toBe("en-GB");
    expect(localeFor("es", "es-MX")).toBe("es-MX");
    expect(localeFor("es", "en-US")).toBe("es-419");
    expect(localeFor("en", "es-MX")).toBe("en");
  });
});
