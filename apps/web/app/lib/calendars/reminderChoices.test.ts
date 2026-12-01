import { wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { leadChoices, withLead } from "./reminderChoices";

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
      "La noche anterior, a las 18:00",
      "La mañana del mismo día, a las 7:00",
      "2 h antes",
      "1 h antes",
      "30 min antes",
    ]);
  });

  it("adds and removes a lead in order, and never past three", () => {
    expect(withLead(["eveningBefore", 60], 30, true)).toEqual(["eveningBefore", 60, 30]);
    expect(withLead([60, "eveningBefore"], "morningOf", true)).toEqual(["eveningBefore", "morningOf", 60]);
    expect(withLead(["eveningBefore", 60], 60, false)).toEqual(["eveningBefore"]);
    expect(withLead(["eveningBefore", 120, 60], 30, true)).toEqual(["eveningBefore", 120, 60]);
  });
});
