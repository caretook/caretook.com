import { describe, expect, it } from "vitest";
import { dateTimeFormat } from "./dateFormat";

const at = new Date("2026-11-17T18:30:00Z");

describe("dateTimeFormat", () => {
  it("returns one instance for the same locale and options, in any key order", () => {
    const a = dateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
    const b = dateTimeFormat("en-US", { timeZone: "UTC", minute: "2-digit", hour: "numeric" });
    expect(b).toBe(a);
  });

  it("returns different instances for a different locale, option or time zone", () => {
    const base = dateTimeFormat("en-US", { hour: "numeric", timeZone: "UTC" });
    expect(dateTimeFormat("de-DE", { hour: "numeric", timeZone: "UTC" })).not.toBe(base);
    expect(dateTimeFormat("en-US", { minute: "numeric", timeZone: "UTC" })).not.toBe(base);
    expect(dateTimeFormat("en-US", { hour: "numeric", timeZone: "Asia/Tokyo" })).not.toBe(base);
  });

  it("formats an undefined locale like the default, and matches a fresh formatter", () => {
    const options: Intl.DateTimeFormatOptions = { timeZone: "UTC", month: "short", day: "numeric" };
    expect(dateTimeFormat(undefined, options).format(at)).toBe(
      new Intl.DateTimeFormat(undefined, options).format(at),
    );
    expect(dateTimeFormat("en-US", options).format(at)).toBe(
      new Intl.DateTimeFormat("en-US", options).format(at),
    );
    expect(dateTimeFormat(undefined, options)).not.toBe(dateTimeFormat("en-US", options));
  });
});
