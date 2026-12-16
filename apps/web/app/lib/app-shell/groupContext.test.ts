import type { GroupRow } from "../timeline/timeline.sync";

import { describe, expect, it } from "vitest";
import { toGroupContext } from "./groupContext";

const row = (patch: Partial<GroupRow> = {}): GroupRow => ({
  id: "g1",
  name: "Edie's Family",
  role: "caretaker",
  recipient_id: "r1",
  recipient_name: "Edith",
  recipient_preferred_name: "Grandma Edie",
  recipient_time_zone: "America/Los_Angeles",
  recipient_home_id: null,
  recipient_city: null,
  recipient_state: null,
  ...patch,
});

describe("toGroupContext", () => {
  it("names the group after its recipient's preferred name", () => {
    expect(toGroupContext(row(), "u1")).toEqual({
      userId: "u1",
      id: "g1",
      name: "Edie's Family",
      displayName: "Grandma Edie",
      role: "caretaker",
      canWrite: true,
      canLog: true,
      easyRole: false,
      recipient: {
        id: "r1",
        name: "Edith",
        preferredName: "Grandma Edie",
        displayName: "Grandma Edie",
        timeZone: "America/Los_Angeles",
        home: null,
        place: null,
      },
    });
  });

  it("falls back to the recipient's name, then the group's", () => {
    expect(toGroupContext(row({ recipient_preferred_name: "" }), "u1").displayName).toBe("Edith");
    expect(toGroupContext(row({ recipient_preferred_name: null }), "u1").recipient?.preferredName).toBeNull();
    const none = toGroupContext(row({ recipient_id: null }), "u1");
    expect(none.recipient).toBeNull();
    expect(none.displayName).toBe("Edie's Family");
  });

  it("places the recipient at their home's City, State", () => {
    const home = { recipient_home_id: "h1", recipient_city: "Springfield", recipient_state: "OR" };
    expect(toGroupContext(row(home), "u1").recipient).toMatchObject({
      home: { city: "Springfield", state: "OR" },
      place: "Springfield, OR",
    });
  });

  it("lets owners, admins and caretakers write, and nobody else", () => {
    expect(toGroupContext(row({ role: "owner" }), "u").canWrite).toBe(true);
    expect(toGroupContext(row({ role: "admin" }), "u").canWrite).toBe(true);
    expect(toGroupContext(row({ role: "viewer" }), "u").canWrite).toBe(false);
    expect(toGroupContext(row({ role: "superuser" }), "u").canWrite).toBe(false);
    expect(toGroupContext(row({ role: null }), "u")).toMatchObject({ role: null, canWrite: false });
  });

  it.each([
    ["owner", { canWrite: true, canLog: true, easyRole: false }],
    ["admin", { canWrite: true, canLog: true, easyRole: false }],
    ["caretaker", { canWrite: true, canLog: true, easyRole: false }],
    ["viewer", { canWrite: false, canLog: false, easyRole: false }],
    ["easy_helper", { canWrite: false, canLog: true, easyRole: true }],
    ["easy_viewer", { canWrite: false, canLog: false, easyRole: true }],
    ["superuser", { canWrite: false, canLog: false, easyRole: false }],
  ] as const)("gives a %s canWrite, canLog and easyRole from the role sets", (role, expected) => {
    expect(toGroupContext(row({ role }), "u")).toMatchObject(expected);
  });
});
