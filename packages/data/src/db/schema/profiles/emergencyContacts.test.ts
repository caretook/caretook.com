import type { RankedContact } from "./emergencyContacts";

import { describe, expect, it } from "vitest";
import { emergencyListZSchema, emergencyOrder } from "./emergencyContacts";

const A = "0b6f3c1e-0000-4000-8000-00000000000a";
const B = "0b6f3c1e-0000-4000-8000-00000000000b";
const N = "0b6f3c1e-0000-4000-8000-00000000000c";
const M = "0b6f3c1e-0000-4000-8000-00000000000d";

const contact = (id: string, emergencyRank: number | null, more: Partial<RankedContact> = {}) => ({
  id,
  emergencyRank,
  memberUserId: null,
  deletedAt: null,
  phones: [{ label: "", number: "555 010 4410" }],
  ...more,
});
const ids = (order: ReturnType<typeof emergencyOrder>) =>
  order.map((r) => (r.kind === "member" ? r.userId : r.contactId));

describe("emergency order", () => {
  it("merges members and saved people by rank, leaving out the unranked", () => {
    const order = emergencyOrder(
      [
        { userId: A, emergencyRank: 2 },
        { userId: B, emergencyRank: null },
      ],
      [contact(N, 1), contact(M, null)],
    );
    expect(order).toEqual([
      { kind: "contact", contactId: N },
      { kind: "member", userId: A },
    ]);
  });

  it("puts members first on a tied rank, and keeps gaps in order", () => {
    const members = [
      { userId: A, emergencyRank: 5 },
      { userId: B, emergencyRank: 2 },
    ];
    expect(ids(emergencyOrder(members, [contact(N, 2)]))).toEqual([B, N, A]);
  });

  it("leaves out someone deleted, and someone without a phone", () => {
    const contacts = [
      contact(N, 1, { deletedAt: "2026-07-01T10:00:00Z" }),
      contact(M, 2, { phones: [] }),
      contact(B, 3),
    ];
    expect(ids(emergencyOrder([], contacts))).toEqual([B]);
  });

  it("counts a linked person as their member, once, at the better place", () => {
    const linked = (rank: number) => [contact(N, rank, { memberUserId: A, phones: [] }), contact(M, 2)];
    const members = (rank: number | null) => [{ userId: A, emergencyRank: rank }];
    expect(ids(emergencyOrder(members(3), linked(1)))).toEqual([A, M]);
    expect(ids(emergencyOrder(members(1), linked(3)))).toEqual([A, M]);
    expect(ids(emergencyOrder(members(null), linked(3)))).toEqual([M, A]);
    // Naming someone who left is being nobody's.
    expect(emergencyOrder([], [contact(N, 1, { memberUserId: A })])).toEqual([
      { kind: "contact", contactId: N },
    ]);
  });
});

describe("the list as it's saved", () => {
  const ok = (people: unknown) => emergencyListZSchema.safeParse({ people }).success;

  it("refuses someone listed twice, or an unknown kind", () => {
    expect(
      ok([
        { kind: "member", userId: A },
        { kind: "member", userId: A },
      ]),
    ).toBe(false);
    expect(
      ok([
        { kind: "contact", contactId: N },
        { kind: "new", id: N, name: "Rosa Example", phone: "555 010 4410" },
      ]),
    ).toBe(false);
    expect(ok([{ kind: "user", userId: A }])).toBe(false);
    expect(ok([])).toBe(true);
  });

  it("needs a new person's name and phone", () => {
    expect(ok([{ kind: "new", id: N, name: "Rosa Example", phone: "555 010 4410" }])).toBe(true);
    expect(ok([{ kind: "new", id: N, name: " ", phone: "555 010 4410" }])).toBe(false);
    expect(ok([{ kind: "new", id: N, name: "Rosa Example", phone: "" }])).toBe(false);
  });
});
