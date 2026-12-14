import { describe, expect, it } from "vitest";
import { ENGLISH, type Words } from "../../i18n/words";
import { clockText } from "./clockText";

const at = (locale: string | undefined): Words => ({ ...ENGLISH, locale });
/** Narrow no-break spaces read as plain ones. */
const plain = (text: string) => text.replace(new RegExp("[\\u202f\\u00a0]", "g"), " ");

describe("clockText", () => {
  it("keeps the 24-hour clock, minus a leading zero, with no locale", () => {
    expect(clockText("08:00")).toBe("8:00");
    expect(clockText("20:00")).toBe("20:00");
    expect(clockText("00:05", at(undefined))).toBe("0:05");
  });

  it("reads AM and PM in en-US, including midnight and noon", () => {
    expect(plain(clockText("08:00", at("en-US")))).toBe("8:00 AM");
    expect(plain(clockText("20:30", at("en-US")))).toBe("8:30 PM");
    expect(plain(clockText("00:00", at("en-US")))).toBe("12:00 AM");
    expect(plain(clockText("12:00", at("en-US")))).toBe("12:00 PM");
  });

  it("stays 24-hour in en-GB", () => {
    expect(clockText("20:00", at("en-GB"))).toBe("20:00");
  });

  it("matches the options formatTime uses for that moment in UTC", () => {
    const expected = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(new Date("2026-03-04T17:45:00.000Z"));
    expect(clockText("17:45", at("en-US"))).toBe(expected);
  });

  it("returns text that isn't a clock time as given", () => {
    expect(clockText("soon", at("en-US"))).toBe("soon");
    expect(clockText("25:00", at("en-US"))).toBe("25:00");
  });
});
