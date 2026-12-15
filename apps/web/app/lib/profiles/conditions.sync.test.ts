import { conditionChangeId } from "@caretook/data/schema";
import { describe, expect, it } from "vitest";
import { addedEntryRow } from "./conditions.sync";

const CONDITION = {
  id: "5a1c7e2b-3d4f-4a6b-8c9d-0e1f2a3b4c5d",
  groupId: "g1",
  recipientId: "r1",
};
// A device's save at 21:30 on 7 December in Los Angeles (the 8th in UTC), as its SQLite text.
const NOW = "2026-12-08T05:30:00.000000Z";
const LA = "America/Los_Angeles";

const added = (since: { sinceYear: number | null; sinceMonth: number | null }) =>
  addedEntryRow("u1", CONDITION, { name: "Asthma", status: "active", note: null, ...since }, NOW, LA);

describe("addedEntryRow", () => {
  it("dates a new condition's entry the first of its since month, or 1 January for a year, at midnight in the zone", () => {
    expect(added({ sinceYear: 2024, sinceMonth: 3 })?.occurredAt).toBe("2024-03-01T08:00:00.000000Z");
    expect(added({ sinceYear: 2024, sinceMonth: null })?.occurredAt).toBe("2024-01-01T08:00:00.000000Z");
  });

  it("keeps the save's time with no since, or a since after the save, and the id from the save", () => {
    for (const since of [
      { sinceYear: null, sinceMonth: null },
      { sinceYear: 2027, sinceMonth: null },
    ]) {
      const entry = added(since);
      expect(entry).toMatchObject({
        occurredAt: NOW,
        createdAt: NOW,
        id: conditionChangeId(CONDITION.id, NOW),
      });
    }
    expect(added({ sinceYear: 2024, sinceMonth: 3 })?.id).toBe(conditionChangeId(CONDITION.id, NOW));
  });
});
