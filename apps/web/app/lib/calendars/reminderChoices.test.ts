import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { clockText, REMINDER_HOURS, REMINDER_LEADS } from "@caretook/data/domain";
import { leadChoices, leadLabel, withLead } from "./reminderChoices";

describe("the Reminders card's leads", () => {
  it("labels each lead and holds the others back once three are picked", () => {
    const two = leadChoices(["eveningBefore", 60]);
    expect(two.map((c) => [c.label, c.checked, c.disabled])).toEqual([
      ["The evening before, at 18:00", true, false],
      ["The morning of, at 7:00", false, false],
      ["2 h before", false, false],
      ["1 h before", true, false],
      ["30 min before", false, false],
    ]);
    const three = leadChoices(["eveningBefore", 120, 60]);
    expect(three.filter((c) => c.disabled).map((c) => c.lead)).toEqual(["morningOf", 30]);
  });

  it("labels them in the words it's given", () => {
    const spanish = wordsOf(serverText("es", { throwOnMissing: true }), "es");
    expect(leadChoices([], spanish).map((c) => c.label)).toEqual([
      `La noche anterior, a las ${clockText("18:00", spanish)}`,
      `La mañana del mismo día, a las ${clockText("07:00", spanish)}`,
      "2 h antes",
      "1 h antes",
      "30 min antes",
    ]);
  });

  it("leaves no placeholder in any lead's label, and reads the two timed ones by the locale", () => {
    const english = wordsOf(serverText("en", { throwOnMissing: true }), "en", "en-US");
    const spanish = wordsOf(serverText("es", { throwOnMissing: true }), "es", "es-ES");
    for (const words of [undefined, english, spanish])
      for (const lead of REMINDER_LEADS) expect(leadLabel(lead, words)).not.toContain("{{");
    expect(leadLabel("eveningBefore", english)).toBe(`The evening before, at ${clockText("18:00", english)}`);
    expect(leadLabel("morningOf", english)).toBe(`The morning of, at ${clockText("07:00", english)}`);
    expect(leadLabel("morningOf", spanish)).toBe(
      `La mañana del mismo día, a las ${clockText("07:00", spanish)}`,
    );
    // The hours are the planner's own, exported once.
    expect(REMINDER_HOURS).toEqual({ eveningBefore: "18:00", morningOf: "07:00" });
    expect(clockText("18:00", english)).not.toBe(clockText("18:00", spanish));
    expect(leadLabel(60, english)).toBe("1 h before");
  });

  it("adds and removes a lead in order, and never past three", () => {
    expect(withLead(["eveningBefore", 60], 30, true)).toEqual(["eveningBefore", 60, 30]);
    expect(withLead([60, "eveningBefore"], "morningOf", true)).toEqual(["eveningBefore", "morningOf", 60]);
    expect(withLead(["eveningBefore", 60], 60, false)).toEqual(["eveningBefore"]);
    expect(withLead(["eveningBefore", 120, 60], 30, true)).toEqual(["eveningBefore", 120, 60]);
  });
});
