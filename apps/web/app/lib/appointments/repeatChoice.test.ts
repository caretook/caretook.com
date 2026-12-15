import { describe, expect, it } from "vitest";
import {
  choiceOfRule,
  choiceRule,
  defaultChoice,
  draftTiming,
  monthlyLabels,
  monthlyOptions,
  monthWeekOf,
  toggleWeekday,
  weekdayOf,
} from "./repeatChoice";
import { clockText, ruleText, repeatText } from "@caretook/data/domain";
import { ENGLISH, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";

// The appointments area's clock: Wed 2026-11-18, in Los Angeles.
const WED = "2026-11-18";
const LA = "America/Los_Angeles";

describe("repeat choices", () => {
  it("know a day's weekday and its week in the month", () => {
    expect(weekdayOf(WED)).toBe("WE");
    expect(weekdayOf("2026-11-22")).toBe("SU");
    expect(monthWeekOf(WED)).toBe(3);
    expect(monthWeekOf("2026-11-29")).toBe(-1);
    expect(monthlyLabels(WED)).toEqual({ date: "On the 18th", weekday: "On the 3rd Wednesday" });
    expect(monthlyLabels("2026-11-30").weekday).toBe("On the last Monday");
    // A stored rule's ordinal and weekday win over the start's (the saved rule keeps them).
    expect(monthlyLabels("2027-02-26", { nth: -1, weekday: "FR" }).weekday).toBe("On the last Friday");
    expect(monthlyLabels("2027-02-26", { nth: 2, weekday: "TU" }).weekday).toBe("On the 2nd Tuesday");
  });

  it("start with no repeat, weekly on the first day's weekday if picked", () => {
    const choice = defaultChoice(WED);
    expect(choiceRule(choice, WED)).toBeNull();
    const weekly = choiceRule({ ...choice, preset: "weekly" }, WED);
    expect(weekly && ruleText(weekly)).toBe("FREQ=WEEKLY;INTERVAL=1;BYDAY=WE");
  });

  it("make each preset's rule, and custom's interval and unit", () => {
    const base = defaultChoice(WED);
    const text = (over: Partial<typeof base>) => {
      const rule = choiceRule({ ...base, ...over }, WED);
      return rule && ruleText(rule);
    };
    expect(text({ preset: "daily" })).toBe("FREQ=DAILY;INTERVAL=1");
    expect(text({ preset: "weekly", weekdays: ["FR", "MO", "WE"] })).toBe(
      "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR",
    );
    expect(text({ preset: "monthly" })).toBe("FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=18");
    expect(text({ preset: "monthly", monthlyBy: "weekday" })).toBe("FREQ=MONTHLY;INTERVAL=1;BYDAY=3WE");
    expect(text({ preset: "custom", unit: "daily", interval: 3, end: "after", count: 12 })).toBe(
      "FREQ=DAILY;INTERVAL=3;COUNT=12",
    );
    expect(
      text({
        preset: "custom",
        unit: "weekly",
        interval: 4,
        weekdays: ["TU"],
        end: "on",
        until: "2027-01-31",
      }),
    ).toBe("FREQ=WEEKLY;INTERVAL=4;BYDAY=TU;UNTIL=20270131");
    // The presets always repeat every 1, whatever custom last held.
    expect(text({ preset: "daily", interval: 5 })).toBe("FREQ=DAILY;INTERVAL=1");
  });

  it("toggle weekdays", () => {
    const choice = toggleWeekday(toggleWeekday(defaultChoice(WED), "MO"), "WE");
    expect(choice.weekdays).toEqual(["MO"]);
  });
});

describe("the monthly choices", () => {
  const labels = (day: string, monthlyBy: "date" | "weekday" | "lastDay" = "date") =>
    monthlyOptions(day, { monthlyBy }).map((o) => o.label);

  it("on the 31st: the date with its skip note, the weekday and the last day", () => {
    expect(labels("2027-03-31")).toEqual([
      "On the 31st (skips shorter months)",
      "On the last Wednesday",
      "On the last day",
    ]);
  });

  it("on the 30th of a 31-day month: two, with the skip note", () => {
    expect(labels("2027-03-30")).toEqual(["On the 30th (skips shorter months)", "On the last Tuesday"]);
  });

  it("on the 30th of a 30-day month, and a leap 29 February, the last day too", () => {
    expect(labels("2027-04-30").at(-1)).toBe("On the last day");
    expect(labels("2028-02-29")).toEqual([
      "On the 29th (skips shorter months)",
      "On the last Tuesday",
      "On the last day",
    ]);
  });

  it("on 28 February in a common year: the last day, no skip note", () => {
    expect(labels("2027-02-28")).toEqual(["On the 28th", "On the 4th Sunday", "On the last day"]);
  });

  it("on the 28th of a longer month, and on the 15th: unchanged", () => {
    expect(labels("2028-02-28")).toEqual(["On the 28th", "On the 4th Monday"]);
    expect(labels("2027-03-15")).toEqual(["On the 15th", "On the 3rd Monday"]);
  });

  it("makes the last-day rule", () => {
    const choice = {
      ...defaultChoice("2027-03-31"),
      preset: "monthly" as const,
      monthlyBy: "lastDay" as const,
    };
    expect(ruleText(choiceRule(choice, "2027-03-31")!)).toBe("FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=-1");
  });

  it("a stored last-day rule keeps its choice and its rule when opened on another day", () => {
    const rule = "FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=-1";
    const choice = choiceOfRule(rule, "2027-03-15");
    expect(choice.monthlyBy).toBe("lastDay");
    expect(monthlyOptions("2027-03-15", choice).map((o) => o.value)).toEqual(["date", "weekday", "lastDay"]);
    expect(ruleText(choiceRule(choice, "2027-03-15")!)).toBe(rule);
  });
});

describe("draftTiming", () => {
  it("takes the first day and time in the recipient's zone, and an event's length", () => {
    expect(
      draftTiming(
        { occurredAt: "2026-11-18T14:00:00.000Z", endsAt: "2026-11-18T18:00:00.000Z", allDay: false },
        { entryTimeZone: "America/New_York", recipientTimeZone: LA },
      ),
    ).toEqual({ startsOn: WED, startTime: "06:00", allDay: false, timeZone: LA, durationMinutes: 240 });
  });

  it("keeps an all-day item's day from its own zone, with no time or length", () => {
    expect(
      draftTiming(
        { occurredAt: "2026-11-18T05:00:00.000Z", endsAt: null, allDay: true },
        { entryTimeZone: "America/New_York", recipientTimeZone: LA },
      ),
    ).toEqual({ startsOn: WED, startTime: null, allDay: true, timeZone: LA, durationMinutes: null });
  });
});

describe("choiceOfRule", () => {
  it("gives back the choice a rule was made from", () => {
    const start = "2026-11-20";
    for (const choice of [
      { ...defaultChoice(start), preset: "weekly" as const, weekdays: ["MO", "WE", "FR"] as const },
      { ...defaultChoice(start), preset: "daily" as const, end: "after" as const, count: 12 },
      { ...defaultChoice(start), preset: "monthly" as const, monthlyBy: "weekday" as const },
      {
        ...defaultChoice(start),
        preset: "custom" as const,
        interval: 4,
        unit: "weekly" as const,
        end: "on" as const,
        until: "2027-03-01",
      },
    ]) {
      const rule = ruleText(choiceRule({ ...choice, weekdays: [...choice.weekdays] }, start)!);
      expect(ruleText(choiceRule(choiceOfRule(rule, start), start)!)).toBe(rule);
    }
  });

  it("keeps a stored ordinal and weekday, the last Friday from a four-Friday month", () => {
    const start = "2027-02-26"; // a month with four Fridays
    for (const rule of ["FREQ=MONTHLY;INTERVAL=1;BYDAY=-1FR", "FREQ=MONTHLY;INTERVAL=1;BYDAY=2TU"]) {
      const choice = choiceOfRule(rule, start);
      expect(ruleText(choiceRule(choice, start)!)).toBe(rule);
    }
  });

  it("builds from the date once the repeat changes", () => {
    const start = "2027-02-26";
    const choice = { ...choiceOfRule("FREQ=MONTHLY;INTERVAL=1;BYDAY=-1FR", start), keptWeekday: undefined };
    expect(ruleText(choiceRule(choice, start)!)).toBe(
      ruleText(choiceRule({ ...choice, monthlyBy: "weekday" }, start)!),
    );
    expect(choiceRule({ ...choice, monthlyBy: "weekday" }, start)!.monthly).toEqual({
      by: "weekday",
      nth: 4,
      weekday: "FR",
    });
  });

  it("starts from the default for an unreadable rule", () => {
    expect(choiceOfRule("FREQ=YEARLY", "2026-11-20")).toEqual(defaultChoice("2026-11-20"));
  });
});

describe("a choice's repeat sentence, in English and Spanish", () => {
  const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");
  const START = "2026-11-30"; // a Monday, its month's last day and last Monday
  const sentence = (over: Partial<ReturnType<typeof defaultChoice>>, startTime: string | null = "18:30") => {
    const rule = ruleText(choiceRule({ ...defaultChoice(START), ...over }, START)!);
    const input = { rule, startTime, allDay: !startTime, startsOn: START, kind: "event" as const };
    return [repeatText(input, ENGLISH), repeatText(input, SPANISH)];
  };

  it("daily, all day, with an end", () => {
    expect(sentence({ preset: "daily", end: "after", count: 12 }, null)).toEqual([
      "Every day · 12 visits",
      "Todos los días · 12 visitas",
    ]);
  });

  it("weekly on three days, until a day", () => {
    expect(
      sentence({ preset: "weekly", weekdays: ["FR", "MO", "WE"], end: "on", until: "2027-01-31" }),
    ).toEqual([
      "Every Mon, Wed, Fri at 18:30 · until 31 Jan",
      `Cada lun, mié, vie, ${clockText("18:30", SPANISH)} · hasta el 31 ene`,
    ]);
  });

  it("every two weeks on two days", () => {
    expect(sentence({ preset: "custom", unit: "weekly", interval: 2, weekdays: ["TU", "TH"] }, null)).toEqual(
      ["Every 2 weeks on Tue, Thu", "Cada 2 semanas: mar, jue"],
    );
  });

  it("every three months on a date", () => {
    expect(sentence({ preset: "custom", unit: "monthly", interval: 3 }, null)).toEqual([
      "Every 3 months on the 30th",
      "Cada 3 meses, el día 30",
    ]);
  });

  it("monthly on the last weekday, at a time", () => {
    expect(sentence({ preset: "monthly", monthlyBy: "weekday" })).toEqual([
      "Monthly on the last Monday at 18:30",
      `Cada mes, el último lunes, ${clockText("18:30", SPANISH)}`,
    ]);
  });
});
