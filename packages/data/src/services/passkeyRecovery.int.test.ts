import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectAssistant, createUser, givePasskeys, liveGrants, ok } from "../../test/fixtures";
import { getDb } from "../db";
import {
  adminAuditLogSchema,
  databaseEnvironmentSchema,
  oauthClientSchema,
  oauthRefreshTokenSchema,
  passkeySchema,
  registeredAppSchema,
  sessionSchema,
  userSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { accountAdminService, passkeyRecoveryService } from ".";

// `pnpm admin:remove-passkeys`: takes a lost passkey off a staff account as
// the system. packages/auth's passkey.int.test.ts signs in afterwards.

type Account = Awaited<ReturnType<typeof createUser>>;
type Mailer = NonNullable<Parameters<typeof passkeyRecoveryService.removePasskeys>[1]["mail"]>;

const codeOf = (value: unknown) => (isError(value) ? value.code : "ok");
const mail = vi.fn<Mailer>(() => Promise.resolve({ id: randomUUID() }));
beforeEach(() => void mail.mockClear());

const remove = (
  email: string,
  { reason = "Lost phone", appEnv }: { reason?: string; appEnv?: string } = {},
) => passkeyRecoveryService.removePasskeys({ email, reason, appEnv }, { mail });

/** A session of the account, signed in with a passkey or another way. */
const addSession = (userId: string, signedInWithPasskey = false) =>
  getDb()
    .insert(sessionSchema)
    .values({
      userId,
      token: randomUUID(),
      expiresAt: new Date("2099-01-01T00:00:00Z"),
      signedInWithPasskey,
    });

/** Two passkeys, a session and a connected assistant. */
const furnish = async (account: Account) => {
  const userId = account.user.id;
  await givePasskeys(userId, 2);
  await addSession(userId);
  await connectAssistant(account);
  return account;
};

/** The account signed in to a registered app: whether that still works. */
const appSignIn = async (userId: string) => {
  const slug = `app-${randomUUID()}`;
  const site = "https://harbor.example.com";
  await getDb()
    .insert(oauthClientSchema)
    .values({ clientId: slug, name: "Harbor Notes", redirectUris: [`${site}/callback`], scopes: ["openid"] });
  await getDb()
    .insert(registeredAppSchema)
    .values({
      clientId: slug,
      slug,
      name: "Harbor Notes",
      homeUrl: site,
      termsUrl: `${site}/terms`,
      privacyUrl: `${site}/privacy`,
      createdBy: userId,
      updatedBy: userId,
    });
  await getDb()
    .insert(oauthRefreshTokenSchema)
    .values({
      token: randomUUID(),
      clientId: slug,
      userId,
      expiresAt: new Date("2099-01-01T00:00:00Z"),
      createdAt: new Date("2026-01-15T12:00:00Z"),
      scopes: ["openid"],
    });
  return {
    live: async () => {
      const mine = eq(oauthRefreshTokenSchema.clientId, slug);
      const [token] = await getDb().select().from(oauthRefreshTokenSchema).where(mine);
      return token?.revoked === null;
    },
  };
};

/** What the account still has, and its audit entries. */
const left = async ({ user }: Account) => ({
  passkeys: await getDb().$count(passkeySchema, eq(passkeySchema.userId, user.id)),
  sessions: await getDb().$count(sessionSchema, eq(sessionSchema.userId, user.id)),
  assistants: (await liveGrants(user.id)).length,
  entries: await getDb()
    .select()
    .from(adminAuditLogSchema)
    .where(eq(adminAuditLogSchema.targetUserId, user.id)),
});
const ALL = { passkeys: 2, sessions: 1, assistants: 1, entries: [] };

describe("passkeyRecoveryService.removePasskeys", () => {
  it.each(["admin", "support"] as const)(
    "takes a %s's passkeys, sessions and assistants, records it and tells them, and nobody else's",
    async (role) => {
      const account = await furnish(await createUser("recover", role));
      const other = await furnish(await createUser("recover-other", role));
      const res = ok(await remove(` ${account.user.email.toUpperCase()} `, { reason: " Lost phone " }));
      expect(res).toEqual({
        passkeys: 2,
        sessions: 1,
        assistants: 1,
        mailed: true,
        userId: account.user.id,
      });

      const after = await left(account);
      expect(after).toMatchObject({ passkeys: 0, sessions: 0, assistants: 0 });
      expect(after.entries).toHaveLength(1);
      expect(after.entries[0]).toMatchObject({
        actorId: null,
        action: "user.passkeysRemoved",
        reason: "Lost phone",
        changes: { passkeys: [2, 0], sessions: [1, 0], assistants: [1, 0] },
      });
      expect(mail.mock.calls.map(([user]) => user.id)).toEqual([account.user.id]);
      expect(await left(other)).toEqual(ALL);
    },
  );

  it("sends a disabled account no email", async () => {
    const admin = await createUser("recover-by", "admin");
    const account = await furnish(await createUser("recover-disabled", "support"));
    ok(await accountAdminService.disable(admin.ctx, { userId: account.user.id, reason: "On leave" }));
    expect(ok(await remove(account.user.email))).toMatchObject({ passkeys: 2, mailed: false });
    expect(mail).not.toHaveBeenCalled();
  });

  it("refuses anyone else, and changes nothing", async () => {
    const member = await furnish(await createUser("recover-member"));
    const bare = await createUser("recover-bare", "admin");
    const admin = await furnish(await createUser("recover-guard", "admin"));
    expect(codeOf(await remove("nobody-here@example.com"))).toBe("passkeyRecovery:unknownAddress");
    expect(codeOf(await remove(member.user.email))).toBe("passkeyRecovery:notStaff");
    expect(codeOf(await remove(bare.user.email))).toBe("passkeyRecovery:noPasskey");
    expect(codeOf(await remove(admin.user.email, { reason: "  " }))).toBe("passkeyRecovery:noReason");
    expect(mail).not.toHaveBeenCalled();
    expect(await left(member)).toEqual(ALL);
    expect(await left(admin)).toEqual(ALL);
    expect((await left(bare)).entries).toEqual([]);
  });

  it("refuses a database marked as another environment", async () => {
    const admin = await furnish(await createUser("recover-env", "admin"));
    const db = getDb();
    const before = await db.select().from(databaseEnvironmentSchema);
    await db.delete(databaseEnvironmentSchema);
    await db.insert(databaseEnvironmentSchema).values({ name: "staging" });
    try {
      expect(codeOf(await remove(admin.user.email, { appEnv: "production" }))).toBe(
        "db:environment:mismatch",
      );
    } finally {
      await db.delete(databaseEnvironmentSchema);
      if (before.length) await db.insert(databaseEnvironmentSchema).values(before);
    }
    expect(await left(admin)).toEqual(ALL);
  });

  it("undoes it all when the email can't be queued", async () => {
    const admin = await furnish(await createUser("recover-undo", "admin"));
    mail.mockResolvedValueOnce(newError({ code: "accountAdmin:query" }));
    expect(codeOf(await remove(admin.user.email))).toBe("accountAdmin:query");
    expect(await left(admin)).toEqual(ALL);
  });

  it("goes ahead for a session signed in with a passkey when no passkey is left", async () => {
    const admin = await createUser("recover-rerun", "admin");
    await addSession(admin.user.id);
    expect(codeOf(await remove(admin.user.email))).toBe("passkeyRecovery:noPasskey");
    await addSession(admin.user.id, true);
    expect(ok(await remove(admin.user.email))).toMatchObject({ passkeys: 0, sessions: 2, mailed: true });
    expect(await left(admin)).toMatchObject({ passkeys: 0, sessions: 0 });
  });
});

describe("passkeyRecoveryService.removePasskeys, run again", () => {
  it("goes ahead for an assistant alone, whose session is gone", async () => {
    const admin = await createUser("recover-assistant", "admin");
    await connectAssistant(admin);
    expect(ok(await remove(admin.user.email))).toMatchObject({ passkeys: 0, sessions: 0, assistants: 1 });
    expect(await left(admin)).toMatchObject({ assistants: 0 });
    expect(codeOf(await remove(admin.user.email))).toBe("passkeyRecovery:noPasskey");
  });
});

describe("passkeyRecoveryService.removeLatePasskeys", () => {
  const again = (userId: string) =>
    passkeyRecoveryService.removeLatePasskeys({ userId, reason: "Lost phone", appEnv: undefined });

  it.each([
    { late: "a passkey", passkeys: 1, sessions: 0, assistants: 0 },
    { late: "a session signed in with one", passkeys: 0, sessions: 1, assistants: 0 },
    { late: "an assistant whose session is gone", passkeys: 0, sessions: 0, assistants: 1 },
  ])("takes off $late, records it, and keeps an emailed link's session", async ({ late: _, ...added }) => {
    const admin = await furnish(await createUser("recover-late", "admin"));
    const other = await furnish(await createUser("recover-late-other", "admin"));
    ok(await remove(admin.user.email));
    const { id } = admin.user;
    if (added.passkeys) await givePasskeys(id);
    if (added.sessions) await addSession(id, true);
    if (added.assistants) await connectAssistant(admin);
    await addSession(id);

    expect(ok(await again(id))).toEqual(added);
    const after = await left(admin);
    expect(after).toMatchObject({ passkeys: 0, sessions: 1, assistants: 0 });
    const { passkeys, sessions, assistants } = added;
    const changes = { passkeys: [passkeys, 0], sessions: [sessions, 0], assistants: [assistants, 0] };
    const entry = { actorId: null, action: "user.passkeysRemoved", reason: "Lost phone", changes };
    expect(after.entries).toHaveLength(2);
    expect(after.entries).toContainEqual(expect.objectContaining(entry));
    expect(await left(other)).toEqual(ALL);

    // The next look finds nothing, and records nothing.
    expect(ok(await again(id))).toEqual({ passkeys: 0, sessions: 0, assistants: 0 });
    const last = await left(admin);
    expect(last.sessions).toBe(1);
    expect(last.entries).toHaveLength(2);
  });

  it("leaves alone an account that isn't staff any more (B-4824)", async () => {
    const admin = await furnish(await createUser("recover-demoted", "admin"));
    const { id } = admin.user;
    ok(await remove(admin.user.email));
    await getDb().update(userSchema).set({ role: "member" }).where(eq(userSchema.id, id));
    await givePasskeys(id);
    await addSession(id, true);
    await connectAssistant(admin);
    expect(ok(await again(id))).toEqual({ passkeys: 0, sessions: 0, assistants: 0 });
    const after = await left(admin);
    expect(after).toMatchObject({ passkeys: 1, sessions: 1, assistants: 1 });
    expect(after.entries).toHaveLength(1);
  });

  it("ends a sign-in to a registered app only when it finds something (B-4825)", async () => {
    const admin = await furnish(await createUser("recover-app", "admin"));
    const { id } = admin.user;
    ok(await remove(admin.user.email));
    const signIn = await appSignIn(id);
    ok(await again(id));
    expect(await signIn.live()).toBe(true);
    await givePasskeys(id);
    expect(ok(await again(id))).toMatchObject({ passkeys: 1 });
    expect(await signIn.live()).toBe(false);
  });
});
