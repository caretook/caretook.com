import { describe, expect, it } from "vitest";
import { accountDeletedMessage, deletedSearch, parseDeleted } from "./accountDeletion";

const roundTrip = (records: Parameters<typeof deletedSearch>[0]) =>
  parseDeleted(new URLSearchParams(deletedSearch(records)));

describe("what went with an account, in the users list's URL", () => {
  it("round-trips, with the records' counts or none", () => {
    expect(roundTrip(null)).toBeNull();
    expect(roundTrip({ entries: 12, todos: 0, emptied: 1 })).toEqual({ entries: 12, todos: 0, emptied: 1 });
  });

  it("is undefined without one, or with one it didn't write", () => {
    for (const search of ["", "?deleted=", "?deleted=1.2", "?deleted=1.2.x", "?deleted=-1.2.3"])
      expect(parseDeleted(new URLSearchParams(search))).toBeUndefined();
  });
});

describe("accountDeletedMessage", () => {
  it("counts what went, and says what stayed emptied only when something did", () => {
    const none = accountDeletedMessage({ entries: 1, todos: 2, emptied: 0 });
    expect(none).toContain("1 entry, 2 todos");
    expect(none).not.toContain("Deleted todo");
    expect(accountDeletedMessage({ entries: 1200, todos: 1, emptied: 3 })).toMatch(
      /1,200 entries, 1 todo\. 3 todos .*Deleted todo/,
    );
    expect(accountDeletedMessage(null)).not.toMatch(/\d/);
  });
});
