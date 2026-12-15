import type * as Files from "../files";
import type { KeyService } from "../files";

import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { groupFileKeySchema } from "../db/schema";
import { isError } from "../errors";
import { careGroupMemberService, documentService } from ".";

// The group's file key against a membership ending while a new key is
// wrapped: the key service here runs a step before wrapping.

const hook = vi.hoisted(() => ({ beforeWrap: null as null | (() => Promise<void>) }));

vi.mock("../files", async (importOriginal) => {
  const real = await importOriginal<typeof Files>();
  return {
    ...real,
    keyService: (env?: NodeJS.ProcessEnv): KeyService | null => {
      const keys = real.keyService(env);
      if (!keys) return null;
      return {
        unwrap: keys.unwrap,
        wrap: async (key, groupId) => {
          const run = hook.beforeWrap;
          hook.beforeWrap = null;
          if (run) await run();
          return keys.wrap(key, groupId);
        },
      };
    },
  };
});

afterEach(() => {
  hook.beforeWrap = null;
});

describe("documentService.groupKey", () => {
  it("refuses a member removed while the new key is wrapped, and stores nothing", async () => {
    const w = await createWorld({ members: ["caretaker"] });
    const membership = await w.membershipOf(w.u.caretaker);
    hook.beforeWrap = async () => {
      ok(await careGroupMemberService.remove(w.u.owner.ctx, membership.id));
    };

    const key = await documentService.groupKey(w.u.caretaker.ctx, w.groupId);

    expect(isError(key) && key.code).toBe("documentService:notFound");
    const stored = await getDb()
      .select()
      .from(groupFileKeySchema)
      .where(eq(groupFileKeySchema.groupId, w.groupId));
    expect(stored).toEqual([]);
  });
});
