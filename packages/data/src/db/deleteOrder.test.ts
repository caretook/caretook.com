import { describe, expect, it } from "vitest";

import { deleteOrder } from "./deleteOrder";

describe("deleteOrder", () => {
  it("puts a table before every table it references", () => {
    const order = deleteOrder(
      ["care_group", "timeline_entry", "note_update", "care_group_member"],
      [
        { child: "timeline_entry", parent: "care_group" },
        { child: "note_update", parent: "timeline_entry" },
        { child: "care_group_member", parent: "care_group" },
        // A kept table's reference and a self-reference don't hold anything back.
        { child: "session", parent: "care_group" },
        { child: "timeline_entry", parent: "timeline_entry" },
      ],
    );
    expect(order).toEqual(["care_group_member", "note_update", "timeline_entry", "care_group"]);
  });

  it("returns null for a cycle", () => {
    expect(
      deleteOrder(
        ["a", "b"],
        [
          { child: "a", parent: "b" },
          { child: "b", parent: "a" },
        ],
      ),
    ).toBeNull();
  });
});
