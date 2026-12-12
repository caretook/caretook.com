import { describe, expect, it } from "vitest";
import { intlZoneParts, ZONE_DAYS_MAX, zoneDaysHeld, zoneParts } from "./zoneParts";

const LA = "America/Los_Angeles";
// Its clocks move by half an hour, in the middle of a UTC day.
const LORD_HOWE = "Australia/Lord_Howe";

const HOUR = 3_600_000;

describe("zoneParts", () => {
  it.each([
    ["spring-forward", LA, "2026-03-08T10:00:00.000Z"],
    ["fall-back", LA, "2026-11-01T09:00:00.000Z"],
    ["spring-forward", LORD_HOWE, "2026-10-03T15:30:00.000Z"],
    ["fall-back", LORD_HOWE, "2026-04-04T15:00:00.000Z"],
  ])("reads the wall clock as Intl does around a %s in %s", (_, zone, change) => {
    const at = Date.parse(change);
    // The clocks really change then, or the moments below prove nothing.
    const offset = (ms: number) => intlZoneParts(new Date(ms), zone).asUtc - ms;
    expect(offset(at)).not.toBe(offset(at - 1000));

    const moments = [at - 1, at, at + 1];
    for (let ms = at - 48 * HOUR; ms <= at + 48 * HOUR; ms += HOUR / 4) moments.push(ms);
    const intl = moments.map((ms) => intlZoneParts(new Date(ms), zone));
    // Twice: asked for first, then remembered.
    expect(moments.map((ms) => zoneParts(new Date(ms), zone))).toEqual(intl);
    expect(moments.map((ms) => zoneParts(new Date(ms), zone))).toEqual(intl);
  });

  it("remembers no more than its cap of days, and is right past it", () => {
    const start = Date.parse("2026-01-01T12:00:00.000Z");
    let most = 0;
    for (let day = 0; day < ZONE_DAYS_MAX + 50; day += 1) {
      const at = new Date(start + day * 24 * HOUR);
      expect(zoneParts(at, LA)).toEqual(intlZoneParts(at, LA));
      most = Math.max(most, zoneDaysHeld());
    }
    expect(most).toBe(ZONE_DAYS_MAX);
  });
});
