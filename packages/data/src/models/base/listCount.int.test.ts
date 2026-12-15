import type { RecipientAllergy } from "../../db";

import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../../test/fixtures";
import { countStatements } from "../../../test/statements";
import { softDeleteFunctions } from "./softDeleteModel";

// `list` asks Postgres for a COUNT only when it pages: unpaged, its rows are
// every match, so `count` is their number. Checked on the recipient allergy
// table (a soft-delete table) by the statements each call sends.

const model = softDeleteFunctions({
  schemaName: "recipientAllergySchema",
  dbToModel: (row: RecipientAllergy) => row,
  defaultOrder: [
    { field: "substance", direction: "asc" },
    { field: "id", direction: "asc" },
  ],
});

const isCount = (text: string) => /\bcount\s*\(/i.test(text);

const setup = async () => {
  const { u, group, recipient } = await createWorld({ members: ["caretaker", "viewer"] });
  const add = async (substance: string) => {
    const row = ok(
      await model.create({
        ...u.caretaker.ctx,
        data: { groupId: group.id, recipientId: recipient.id, substance },
      }),
    );
    if (!row) throw new Error("allergy not readable");
    return row;
  };
  for (const substance of ["Bee stings", "Latex", "Peanuts", "Sulfa drugs"]) await add(substance);
  const byGroup = { groupId: { type: "eq", value: group.id } } as const;
  return { u, add, byGroup };
};

describe("list's count", () => {
  it("unpaged, sends one statement and counts its rows", async () => {
    const { u, byGroup } = await setup();
    const { result, statements, sql } = await countStatements(() =>
      model.list({ ...u.viewer.ctx, filter: byGroup }),
    );
    const res = ok(result);
    expect(statements).toBe(1);
    expect(sql.some(isCount)).toBe(false);
    expect(res.data.map((r) => r.substance)).toEqual(["Bee stings", "Latex", "Peanuts", "Sulfa drugs"]);
    expect(res.count).toBe(res.data.length);
  });

  it("paged, sends two statements and counts every match", async () => {
    const { u, byGroup } = await setup();
    const { result, statements, sql } = await countStatements(() =>
      model.list({ ...u.viewer.ctx, filter: byGroup, paginate: { page: 2, limit: 3 } }),
    );
    const res = ok(result);
    expect(statements).toBe(2);
    expect(sql.filter(isCount)).toHaveLength(1);
    expect(res.data.map((r) => r.substance)).toEqual(["Sulfa drugs"]);
    expect(res.count).toBe(4);
  });

  it("an update's re-read sends no COUNT", async () => {
    const { u, add } = await setup();
    const row = await add("Penicillin");
    const { result, statements, sql } = await countStatements(() =>
      model.update({
        ...u.caretaker.ctx,
        filter: { id: { type: "eq", value: row.id } },
        data: { reaction: "Hives" },
      }),
    );
    expect(ok(result).map((r) => r.reaction)).toEqual(["Hives"]);
    expect(sql.some(isCount)).toBe(false);
    expect(statements).toBe(2);
  });
});
