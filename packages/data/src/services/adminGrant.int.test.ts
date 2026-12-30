import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createUser, givePasskeys, ok, system } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { getDb } from "../db";
import { adminAuditLogSchema, passkeySchema } from "../db/schema";
import { isError } from "../errors";
import { userModel } from "../models";
import { accountAdminService, adminGrantService } from ".";

// `pnpm admin:grant`: sets the role as the system and records
// it with no actor; an unknown address is refused.

const entriesFor = (userId: string) =>
  getDb().select().from(adminAuditLogSchema).where(eq(adminAuditLogSchema.targetUserId, userId));

describe("adminGrantService.grant", () => {
  it("makes an account staff and records it with no actor", async () => {
    const { user } = await createUser("grant-me");
    await givePasskeys(user.id);
    const res = ok(await adminGrantService.grant({ email: user.email.toUpperCase(), role: "support" }));
    expect(res).toMatchObject({ userId: user.id, role: "support", changed: true });
    expect(ok(await userModel.getWholeById(user.id, system))?.role).toBe("support");

    const [entry, ...rest] = await entriesFor(user.id);
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({
      actorId: null,
      action: "user.setRole",
      changes: { role: ["member", "support"] },
    });
    expect(entry?.reason).toBeTruthy();

    ok(await adminGrantService.grant({ email: user.email, role: "admin" }));
    expect(ok(await userModel.getWholeById(user.id, system))?.role).toBe("admin");
    expect(await entriesFor(user.id)).toHaveLength(2);
  });

  it("changes and records nothing for a role the account already has", async () => {
    const { user } = await createUser("grant-same", "admin");
    expect(ok(await adminGrantService.grant({ email: user.email, role: "admin" }))).toMatchObject({
      changed: false,
    });
    expect(await entriesFor(user.id)).toHaveLength(0);
  });

  it.each(["admin", "support"])("refuses the %s role for an account with no passkey", async (role) => {
    const { user } = await createUser("grant-bare");
    const res = await adminGrantService.grant({ email: user.email, role });
    expect(isError(res) && res.code).toBe("adminGrant:noPasskey");
    expect(ok(await userModel.getWholeById(user.id, system))?.role).toBe("member");
    expect(await entriesFor(user.id)).toEqual([]);
  });

  it.each(["the command", "staff in /admin"])(
    "waits for a passkey's removal under way, and refuses once it's gone (%s)",
    async (by) => {
      const { user } = await createUser("grant-removing");
      await givePasskeys(user.id);
      const staff = await createUser("grant-removing-by", "admin");
      const { second } = await racing<unknown, unknown>(
        (tx) => tx.delete(passkeySchema).where(eq(passkeySchema.userId, user.id)),
        () =>
          by === "the command"
            ? adminGrantService.grant({ email: user.email, role: "admin" })
            : accountAdminService.setRole(staff.ctx, { userId: user.id, role: "admin", reason: "Test" }),
      );
      expect(isError(second) && second.code).toMatch(/:noPasskey$/);
      expect(ok(await userModel.getWholeById(user.id, system))?.role).toBe("member");
    },
  );

  it("refuses an unknown address and a role that isn't staff", async () => {
    const unknown = await adminGrantService.grant({ email: "nobody-here@example.com", role: "admin" });
    expect(isError(unknown) && unknown.code).toBe("adminGrant:unknownAddress");
    const { user } = await createUser("grant-role");
    const bad = await adminGrantService.grant({ email: user.email, role: "member" });
    expect(isError(bad) && bad.code).toBe("adminGrant:invalidRole");
    expect(ok(await userModel.getWholeById(user.id, system))?.role).toBe("member");
  });
});
