import type { AuthUser } from "@caretook/data";

import { appSettingSchema, appSettingService, getDb } from "@caretook/data";
import { afterEach, describe, expect, it } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { clientFor, codeOf } from "../testing";

// me.twoFactor: what two-factor sign-in asks of the caller, and from when.
// Every test puts the setting back.

const HOUR = 60 * 60 * 1000;

/** Sets the date `ms` from now, on a clock ahead of UTC; gives back the stored text. */
const requireFrom = async (ms: number) => {
  const value = new Date(Date.now() + ms + 9 * HOUR).toISOString().replace("Z", "+09:00");
  await clear();
  await getDb().insert(appSettingSchema).values({ key: "security.twoFactorRequiredFrom", value });
  appSettingService.clearSettingsCache();
  return value;
};

const clear = async () => {
  await getDb().delete(appSettingSchema);
  appSettingService.clearSettingsCache();
};

afterEach(clear);

const asked = (authUser: AuthUser) => clientFor(authUser).me.twoFactor();

/** A new account: Caretook staff (`staff` is its admin role), or a member of one group with that role. */
const account = async (who: "owner" | "admin" | "caretaker" | "staff" | "support") => {
  if (who === "staff") return (await createUser("tf-me-staff", "admin")).ctx.authUser;
  if (who === "support") return (await createUser("tf-me-support", "support")).ctx.authUser;
  const { authUser } = (await createUser(`tf-me-${who}`)).ctx;
  return { ...authUser, groupRoles: { g: who } };
};

describe("me.twoFactor", () => {
  it.each(["owner", "admin", "staff", "support"] as const)(
    "goes from none to grace to required for %s",
    async (who) => {
      const authUser = await account(who);
      expect(await asked(authUser)).toEqual({ requirement: "none", requiredFrom: null });
      const ahead = await requireFrom(HOUR);
      expect(await asked(authUser)).toEqual({ requirement: "grace", requiredFrom: ahead });
      const past = await requireFrom(-HOUR);
      expect(await asked(authUser)).toEqual({ requirement: "required", requiredFrom: past });
    },
  );

  it.each([-HOUR, HOUR])("asks nothing of a caretaker (date %d ms away)", async (ms) => {
    const authUser = await account("caretaker");
    const requiredFrom = await requireFrom(ms);
    expect(await asked(authUser)).toEqual({ requirement: "none", requiredFrom });
  });

  it.each(["owner", "staff"] as const)("asks nothing of %s with two-factor on", async (who) => {
    const authUser = { ...(await account(who)), twoFactorEnabled: true };
    for (const ms of [HOUR, -HOUR]) {
      const requiredFrom = await requireFrom(ms);
      expect(await asked(authUser)).toEqual({ requirement: "none", requiredFrom });
    }
  });

  it("is for the signed in only", async () => {
    expect(await codeOf(clientFor(null).me.twoFactor())).toBe("UNAUTHORIZED");
  });
});
