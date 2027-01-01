import type { PrintedSheetCreateInput } from "../db";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb, withTransaction } from "../db";
import { printedSheetSchema } from "../db/schema";
import { isError } from "../errors";
import { printedSheetModel } from "../models";
import { PERMISSIONS } from "../permissions";
import { accountDeletionService, careGroupService, printedSheetService, recordsDeletionService } from ".";

// What a printed sheet showed: who saves and reads it, one code a sheet in a
// group, and how long it lives. Every test builds its own group and users.
// All data is fictional.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const setup = async () => {
  const world = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"],
    extras: ["outsider"],
  });
  const sheet = (change: Partial<PrintedSheetCreateInput> = {}) =>
    ({
      id: randomUUID(),
      groupId: world.group.id,
      kind: "todos",
      code: "7KQ4M2XP",
      layoutVersion: 1,
      shown: {
        locale: "en",
        people: [{ userId: world.u.owner.user.id, initials: "OO" }],
        sheets: [{ rows: [{ todoId: randomUUID(), top: 300, height: 75.6 }], newTodosTop: 400 }],
      },
      ...change,
    }) as PrintedSheetCreateInput;
  const rows = () =>
    getDb().select().from(printedSheetSchema).where(eq(printedSheetSchema.groupId, world.group.id));
  return { ...world, sheet, rows };
};

describe("printedSheetService", () => {
  it.each(["owner", "admin", "caretaker", "viewer"] as const)("%s saves one", async (who) => {
    const { u, sheet, rows } = await setup();
    const input = sheet();
    expect(ok(await printedSheetService.upsert(u[who].ctx, input))).toMatchObject({ created: true });
    expect(await rows()).toMatchObject([{ id: input.id, shown: input.shown, createdBy: u[who].user.id }]);
  });

  it.each(["easy_helper", "easy_viewer", "outsider"] as const)("%s can't save one", async (who) => {
    const { u, sheet, rows } = await setup();
    expect(codeOf(await printedSheetService.upsert(u[who].ctx, sheet()))).toBe("permissions:unauthorized");
    expect(await rows()).toEqual([]);
  });

  it.each(["owner", "admin", "caretaker", "viewer", "easy_helper", "easy_viewer"] as const)(
    "%s reads another member's",
    async (who) => {
      const { u, sheet } = await setup();
      const input = sheet();
      ok(await printedSheetService.upsert(u.viewer.ctx, input));
      expect(ok(await printedSheetModel.getById(input.id, u[who].ctx))).toMatchObject({ code: "7KQ4M2XP" });
      expect(ok(await printedSheetModel.getById(input.id, u.outsider.ctx))).toBeNull();
    },
  );

  it("keeps an emoji in someone's initials, and refuses half of one", async () => {
    const { u, sheet, rows } = await setup();
    const withInitials = (initials: string) => {
      const input = sheet();
      const people = [{ userId: u.owner.user.id, initials }];
      return { ...input, shown: { ...input.shown, people } } as PrintedSheetCreateInput;
    };
    expect(codeOf(await printedSheetService.upsert(u.owner.ctx, withInitials("G\ud83d")))).toBe(
      "printedSheetService:invalid",
    );
    ok(await printedSheetService.upsert(u.owner.ctx, withInitials("G💜")));
    expect(await rows()).toMatchObject([{ shown: { people: [{ initials: "G💜" }] } }]);
  });

  it("refuses unknown keys and a record past its size", async () => {
    const { u, sheet, rows } = await setup();
    const { shown } = sheet();
    const tooLarge = {
      locale: "en",
      people: [],
      sheets: Array.from({ length: 200 }, () => ({
        rows: Array.from({ length: 60 }, () => ({ todoId: randomUUID(), top: 300, height: 75.6 })),
        newTodosTop: null,
      })),
    };
    for (const wrong of [{ ...shown, note: "Slept well" }, tooLarge])
      expect(
        codeOf(
          await printedSheetService.upsert(
            u.owner.ctx,
            sheet({ shown: wrong } as Partial<PrintedSheetCreateInput>),
          ),
        ),
      ).toBe("printedSheetService:invalid");
    expect(await rows()).toEqual([]);
  });

  it("is never updated or deleted by a person", () => {
    const { update, delete: remove } = PERMISSIONS.printedSheetSchema;
    for (const entry of [update, remove]) {
      expect(entry).not.toHaveProperty("group");
      expect([entry.admin, entry.support, entry.member]).toEqual([["none"], ["none"], ["none"]]);
    }
  });

  it("keeps one row for the same id twice, and refuses it changed", async () => {
    const { u, sheet, rows } = await setup();
    const input = sheet();
    ok(await printedSheetService.upsert(u.viewer.ctx, input));
    expect(ok(await printedSheetService.upsert(u.viewer.ctx, input))).toMatchObject({ created: false });
    expect(codeOf(await printedSheetService.upsert(u.viewer.ctx, { ...input, code: "M2XP7KQ4" }))).toBe(
      "printedSheetService:immutable",
    );
    expect(await rows()).toHaveLength(1);
  });

  it("refuses a second sheet with a code the group has, and takes it in another group", async () => {
    const { u, sheet, rows } = await setup();
    ok(await printedSheetService.upsert(u.owner.ctx, sheet()));
    expect(codeOf(await printedSheetService.upsert(u.caretaker.ctx, sheet()))).toBe(
      "printedSheetService:codeTaken",
    );
    expect(await rows()).toHaveLength(1);
    const other = await createWorld({ members: [] });
    expect(
      codeOf(await printedSheetService.upsert(other.u.owner.ctx, sheet({ groupId: other.group.id }))),
    ).toBe("ok");
  });

  it("stays when whoever printed it deletes their records, then their account, and goes with the group", async () => {
    const { u, group, sheet, rows } = await setup();
    const userId = u.caretaker.user.id;
    ok(await printedSheetService.upsert(u.caretaker.ctx, sheet()));
    await withTransaction(async (tx) => {
      ok(await recordsDeletionService.deleteRecordsOf(tx, { userId }));
      return null;
    });
    expect(await rows()).toHaveLength(1);
    await withTransaction(async (tx) => {
      ok(await accountDeletionService.deleteAccount(tx, { userId, actorId: userId }));
      return null;
    });
    expect(await rows()).toHaveLength(1);
    ok(await careGroupService.remove(u.owner.ctx, { groupId: group.id, confirmName: group.name }));
    expect(await rows()).toEqual([]);
  });
});
