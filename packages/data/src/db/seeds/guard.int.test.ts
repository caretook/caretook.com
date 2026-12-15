import { verifyPassword } from "better-auth/crypto";
import { eq, like } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seed } from ".";
import { getDb } from "../client";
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
import { DEV_SEED_PASSWORD } from "./guard";

// The seed guard, through seed() itself against the test
// database: each refusal returns before anything is written.

const seededAdmin = () => getDb().select().from(userSchema).where(eq(userSchema.email, "admin@example.com"));

describe("seed", () => {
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
      // Accounts the dev seed left behind, with the dev password.
      vi.stubEnv("SEED_USER_PASSWORD", DEV_SEED_PASSWORD);
      await users.seed();
      await accounts.seed();
      demoEnv();
      await mark("demo");

      const res = await seed();
      expect(isError(res)).toBe(false);

      const groups = await getDb().select({ id: careGroupSchema.id }).from(careGroupSchema);
      expect(groups.map((g) => g.id)).toEqual(expect.arrayContaining([DEV_GROUP_ID, BASICS_GROUP_ID]));
      for (const email of [SUPPORT_EMAIL, ONBOARDING_EMAIL]) {
        expect(await getDb().select().from(userSchema).where(eq(userSchema.email, email))).toEqual([]);
      }
      expect(await getDb().select().from(careGroupInviteSchema)).toEqual([]);
      expect(await getDb().select().from(accessCodeSchema)).toEqual([]);
      const [bells] = await getDb()
        .select()
        .from(careGroupSchema)
        .where(eq(careGroupSchema.id, DEV_GROUP_ID));
      expect(bells?.connectorsEnabled).toBe(false);

      const stored = await getDb()
        .select({ password: accountSchema.password })
        .from(accountSchema)
        .innerJoin(userSchema, eq(userSchema.id, accountSchema.userId))
        .where(like(userSchema.email, "%@example.com"));
      expect(stored.length).toBeGreaterThan(0);
      for (const { password } of stored) {
        expect(await verifyPassword({ hash: password!, password: DEV_SEED_PASSWORD })).toBe(false);
        expect(await verifyPassword({ hash: password!, password: SECRET })).toBe(true);
      }
    });
  });
});
