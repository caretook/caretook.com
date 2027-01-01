import { describe, expect, it } from "vitest";
import { BASICS_GROUP_ID, BASICS_RECIPIENT_ID } from "./basicsGroup";
import { reviewGroupOps } from "./reviewGroup";

const NOW = Date.UTC(2026, 10, 17, 20, 0);
const TARGET = {
  groupId: "11111111-1111-4111-8111-111111111111",
  recipientId: "22222222-2222-4222-8222-222222222222",
  userId: "33333333-3333-4333-8333-333333333333",
  startingPassIds: [],
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

describe("the review account's made-up record", () => {
  const ops = reviewGroupOps(NOW, TARGET).flatMap((op) => (op.op === "PUT" ? [op] : []));
  const text = JSON.stringify(ops);

  it("keeps no id of the sample group, and gives each row one of its own", () => {
    expect(text).not.toContain(BASICS_GROUP_ID);
    expect(text).not.toContain(BASICS_RECIPIENT_ID);
    // Every sample id starts alike (basicsGroup.ts `basicsId`).
    expect(text).not.toContain(BASICS_GROUP_ID.slice(0, 30));
    // A document's id is its owner's; otherwise an id is one row's.
    const rows = ops.filter((op) => op.table !== "note_document").map((op) => op.id);
    expect(new Set(rows).size).toBe(rows.length);
    const other = reviewGroupOps(NOW, { ...TARGET, groupId: "44444444-4444-4444-8444-444444444444" });
    const ours = new Set(ops.map((op) => op.id));
    expect(other.filter((op) => ours.has(op.id))).toEqual([]);
  });

  it("points only at rows sent before, the group and the account", () => {
    const sent = new Set<string>(Object.values(TARGET).flat());
    for (const { table, id, data } of ops) {
      // A round of doses is named by an id with no row.
      const details = String(data.details).replace(/"passLogId":"[^"]+"/, "");
      const refs = JSON.stringify({ ...data, details, data: null }).match(UUID) ?? [];
      expect(
        refs.filter((ref) => !sent.has(ref)),
        `${table} ${id}`,
      ).toEqual([]);
      sent.add(id);
    }
  });

  it("covers each kind of record, and holds only made-up contact details", () => {
    const tables = new Set(ops.map((op) => op.table));
    for (const table of [
      "provider",
      "provider_place",
      "medication_pass",
      "medication",
      "recipient_condition",
      "recipient_allergy",
      "timeline_entry",
      "note_document",
      "note_update",
      "timeline_entry_provider",
      "appointment_series",
      "todo",
    ])
      expect(tables, table).toContain(table);
    for (const number of text.match(/\(\d{3}\) \d{3}-\d{4}/g) ?? []) expect(number).toMatch(/^\(555\) 01/);
    for (const [, domain] of text.matchAll(/[\w.]+@([\w.]+)/g)) expect(domain).toBe("example.com");
    for (const { data } of ops) if (data.address) expect(data.address).toMatch(/Springfield, CA 90000$/);
  });
});
