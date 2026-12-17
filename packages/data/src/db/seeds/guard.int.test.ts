import { randomUUID } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { seed } from ".";
import { clear } from "../clear";
import { getDb } from "../client";
import { migrate } from "../migrate";
import {
  accessCodeSchema,
  accountSchema,
  careGroupInviteSchema,
  careGroupSchema,
  databaseEnvironmentSchema,
  userSchema,
} from "../schema";
import * as accounts from "./accounts";
import * as users from "./users";
import { DEV_GROUP_ID } from "./careGroups";
import { BASICS_GROUP_ID } from "./basicsGroup";
import { SUPPORT_EMAIL } from "./staff";
import { ONBOARDING_EMAIL } from "./onboardingUser";
import { isError } from "../../errors";
import { SYSTEM_USER } from "../../constants";
import { DEV_SEED_PASSWORD } from "./guard";

// The seed guard, through seed() itself against the test
// database: each refusal returns before anything is written.

const strayAudits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

const seededAdmin = () => getDb().select().from(userSchema).where(eq(userSchema.email, "admin@example.com"));

describe("seed", () => {
  // Other files in this worker seed the same accounts and groups and leave them (B-2391), so this
  // one starts from an empty, migrated database, as the global setup makes it: a refusal that wrote
  // anything shows. setup.ts has already refused any but this worker's own test database.
  beforeAll(async () => {
    for (const step of [clear, migrate]) {
      const res = await step();
      if (isError(res)) throw res;
    }
  }, 60_000);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses APP_ENV=production", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("SEED_USER_PASSWORD", "a-long-fictional-staging-password");
    const res = await seed();
    expect(isError(res) && res.code).toBe("db:seed:production");
    expect(await seededAdmin()).toEqual([]);
  });

  it("refuses staging with the dev password, or none", async () => {
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("SEED_USER_PASSWORD", DEV_SEED_PASSWORD);
    let res = await seed();
    expect(isError(res) && res.code).toBe("db:seed:password");

    vi.stubEnv("SEED_USER_PASSWORD", "");
    res = await seed();
    expect(isError(res) && res.code).toBe("db:seed:password");
    expect(await seededAdmin()).toEqual([]);
  });

  it("refuses staging without INVITE_LINK_KEY (B-830)", async () => {
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("SEED_USER_PASSWORD", "a-long-fictional-staging-password");
    vi.stubEnv("INVITE_LINK_KEY", "");
    const res = await seed();
    expect(isError(res) && res.code).toBe("db:seed:linkKey");
    expect(await seededAdmin()).toEqual([]);
  });

  describe("under APP_ENV=demo", () => {
    const SECRET = "a-long-fictional-demo-password";
    const mark = async (name: string) => {
      await getDb().delete(databaseEnvironmentSchema);
      await getDb().insert(databaseEnvironmentSchema).values({ name });
    };
    const demoEnv = () => {
      vi.stubEnv("APP_ENV", "demo");
      vi.stubEnv("SEED_USER_PASSWORD", SECRET);
      vi.stubEnv("INVITE_LINK_KEY", "a-fictional-invite-link-key");
    };

    afterEach(() => getDb().delete(databaseEnvironmentSchema));

    it("refuses a staging marker, no password and no link key", async () => {
      demoEnv();
      await mark("staging");
      let res = await seed();
      expect(isError(res) && res.code).toBe("db:seed:marker");

      await mark("demo");
      vi.stubEnv("SEED_USER_PASSWORD", "");
      res = await seed();
      expect(isError(res) && res.code).toBe("db:seed:password");

      vi.stubEnv("SEED_USER_PASSWORD", SECRET);
      vi.stubEnv("INVITE_LINK_KEY", "");
      res = await seed();
      expect(isError(res) && res.code).toBe("db:seed:linkKey");
      expect(await seededAdmin()).toEqual([]);
    });

    it("seeds the demo part only and rotates the dev password away", async () => {
      // Each check compares before and after the demo seed, so it holds whatever the database had.
      const db = getDb();
      const notInDemo = async () => ({
        staffAndOnboarding: await db
          .select({ id: userSchema.id })
          .from(userSchema)
          .where(inArray(userSchema.email, [SUPPORT_EMAIL, ONBOARDING_EMAIL])),
        invites: await db.select({ id: careGroupInviteSchema.id }).from(careGroupInviteSchema),
        accessCodes: await db.select({ id: accessCodeSchema.id }).from(accessCodeSchema),
        connectorsEnabled: (
          await db
            .select({ on: careGroupSchema.connectorsEnabled })
            .from(careGroupSchema)
            .where(eq(careGroupSchema.id, DEV_GROUP_ID))
        )[0]?.on,
      });
      const before = await notInDemo();

      // Accounts the dev seed left behind, with the dev password.
      vi.stubEnv("SEED_USER_PASSWORD", DEV_SEED_PASSWORD);
      await users.seed();
      await accounts.seed();
      // A seeded-domain account whose password Better Auth can't read, as other test files leave
      // ("not-a-hash"): the rotation gives it the new hash rather than failing the seed.
      const [stray] = await db
        .insert(userSchema)
        .values({ email: `stray-${randomUUID().slice(0, 8)}@example.com`, name: "Stray", ...strayAudits })
        .returning({ id: userSchema.id });
      await db.insert(accountSchema).values({
        userId: stray!.id,
        providerId: "credential",
        accountId: stray!.id,
        password: "not-a-hash",
      });
      demoEnv();
      await mark("demo");

      const res = await seed();
      // The error itself on failure, not just "true": its code and cause name the failing step.
      expect(isError(res) ? res : null).toBeNull();

      const groups = await db
        .select({ id: careGroupSchema.id })
        .from(careGroupSchema)
        .where(inArray(careGroupSchema.id, [DEV_GROUP_ID, BASICS_GROUP_ID]));
      expect(groups.map((g) => g.id).sort()).toEqual([DEV_GROUP_ID, BASICS_GROUP_ID].sort());

      const after = await notInDemo();
      expect(after.staffAndOnboarding).toEqual(before.staffAndOnboarding);
      expect(after.invites.map((i) => i.id).sort()).toEqual(before.invites.map((i) => i.id).sort());
      expect(after.accessCodes.map((c) => c.id).sort()).toEqual(before.accessCodes.map((c) => c.id).sort());
      // With no template group before, connectors stay off.
      expect(after.connectorsEnabled).toBe(before.connectorsEnabled ?? false);

      const stored = await db
        .select({ password: accountSchema.password })
        .from(accountSchema)
        .innerJoin(userSchema, eq(userSchema.id, accountSchema.userId))
        .where(
          and(
            eq(accountSchema.providerId, "credential"),
            inArray(
              userSchema.email,
              users.USERS.map((u) => u.email),
            ),
          ),
        );
      expect(stored).toHaveLength(users.USERS.length);
      for (const { password } of stored) {
        expect(await verifyPassword({ hash: password!, password: DEV_SEED_PASSWORD })).toBe(false);
        expect(await verifyPassword({ hash: password!, password: SECRET })).toBe(true);
      }
      const [strayAccount] = await db
        .select({ password: accountSchema.password })
        .from(accountSchema)
        .where(eq(accountSchema.userId, stray!.id));
      expect(await verifyPassword({ hash: strayAccount!.password!, password: SECRET })).toBe(true);
      await db.delete(accountSchema).where(eq(accountSchema.userId, stray!.id));
      await db.delete(userSchema).where(eq(userSchema.id, stray!.id));
    }, 60_000);
  });
});
