import type { Tx } from "../../db";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { connectorImportKeyModel, connectorImportModel } from "..";
import { createWorld, ok, system } from "../../../test/fixtures";
import { getDb, withTransaction } from "../../db";
import { connectorImportKeySchema, connectorImportSchema } from "../../db/schema";
import { careGroupService } from "../../services";

// Imports and the keys of what they added. All data is fictional.

const addImport = async (groupId: string, importedBy: string) =>
  ok(
    await connectorImportModel.create({
      ...system,
      data: { groupId, importedBy, clientName: "Test Assistant" },
    }),
  )!;

const addKeys = async (groupId: string, externalIds: string[]) => {
  for (const externalId of externalIds) {
    ok(
      await connectorImportKeyModel.create({
        ...system,
        data: { groupId, kind: "todo", externalId, recordId: randomUUID() },
      }),
    );
  }
};

const todoKeys = (...externalIds: string[]) =>
  externalIds.map((externalId) => ({ kind: "todo" as const, externalId }));

const idsOf = async (importId: string, tx: Tx) =>
  ok(await connectorImportKeyModel.keysOfImport(importId, tx)).map((k) => k.externalId);

describe("connector imports", () => {
  it("list the keys tied to an import for it alone, in its own group, until removed", async () => {
    const { groupId, u } = await createWorld({ members: [] });
    const other = await createWorld({ members: [] });
    const first = await addImport(groupId, u.owner.user.id);
    const second = await addImport(groupId, u.owner.user.id);
    await addKeys(groupId, ["a", "b", "c", "untied"]);
    // The same ids in another group, and as another kind, are other records.
    await addKeys(other.groupId, ["a", "b"]);
    ok(
      await connectorImportKeyModel.create({
        ...system,
        data: { groupId, kind: "note", externalId: "a", recordId: randomUUID() },
      }),
    );

    await withTransaction(async (tx) => {
      ok(await connectorImportKeyModel.setImport(first.id, todoKeys("a", "b"), tx));
      ok(await connectorImportKeyModel.setImport(second.id, todoKeys("c"), tx));
      ok(await connectorImportKeyModel.setImport(second.id, [], tx));

      const keys = ok(await connectorImportKeyModel.keysOfImport(first.id, tx));
      expect(keys.map((k) => [k.kind, k.externalId])).toEqual([
        ["todo", "a"],
        ["todo", "b"],
      ]);
      expect(await idsOf(second.id, tx)).toEqual(["c"]);

      ok(await connectorImportKeyModel.removeKeysOf(groupId, [keys[0]!.recordId], tx));
      expect(await idsOf(first.id, tx)).toEqual(["b"]);
      expect(ok(await connectorImportKeyModel.findKeys(other.groupId, ["a"], tx))).toHaveLength(1);
    });
  });

  it("lock an import only for its own group", async () => {
    const { groupId, u } = await createWorld({ members: [] });
    const other = await createWorld({ members: [] });
    const { id } = await addImport(groupId, u.owner.user.id);

    await withTransaction(async (tx) => {
      expect(ok(await connectorImportModel.lockForGroup(groupId, id, tx))).toMatchObject({
        id,
        importedBy: u.owner.user.id,
        clientName: "Test Assistant",
      });
      expect(ok(await connectorImportModel.lockForGroup(other.groupId, id, tx))).toBeNull();
    });
  });

  it("go with their group, keys and all", async () => {
    const { groupId, group, u } = await createWorld({ members: [] });
    const { id } = await addImport(groupId, u.owner.user.id);
    await addKeys(groupId, ["a", "untied"]);
    ok(await withTransaction((tx) => connectorImportKeyModel.setImport(id, todoKeys("a"), tx)));

    ok(await careGroupService.remove(u.owner.ctx, { groupId, confirmName: group.name }));

    const db = getDb();
    expect(
      await db.select().from(connectorImportSchema).where(eq(connectorImportSchema.groupId, groupId)),
    ).toEqual([]);
    expect(
      await db.select().from(connectorImportKeySchema).where(eq(connectorImportKeySchema.groupId, groupId)),
    ).toEqual([]);
  });
});
