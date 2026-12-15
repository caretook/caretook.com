import type { AuthUser } from "@caretook/data";
import type { UserLimits } from "../rateLimit";

import { appSettingSchema, appSettingService, getDb } from "@caretook/data";
import { call } from "@orpc/server";
import { afterEach, describe, expect, it } from "vitest";
import { createUser } from "../../../data/test/fixtures";
import { ensureTwoFactor, limitedManagerProcedure, managerProcedure } from "../procedures";
import { clientFor, codesOf, rejection } from "../testing";

// Two-factor sign-in required from a date staff set: what staff and manager
// procedures refuse, and whom. Every test puts the setting back.

const HOUR = 60 * 60 * 1000;
const REFUSED = "FORBIDDEN:twoFactor:required";

const setRequiredFrom = async (value: string) => {
  await getDb().insert(appSettingSchema).values({ key: "security.twoFactorRequiredFrom", value });
  appSettingService.clearSettingsCache();
};
const fromNow = (ms: number) => new Date(Date.now() + ms).toISOString();

/** The time `ms` from now, written on a clock `hours` from UTC (so its text doesn't sort as its moment does). */
const fromNowAt = (ms: number, hours: number) =>
  fromNow(ms + hours * HOUR).replace(
    "Z",
    `${hours < 0 ? "-" : "+"}${String(Math.abs(hours)).padStart(2, "0")}:00`,
  );

afterEach(async () => {
  await getDb().delete(appSettingSchema);
  appSettingService.clearSettingsCache();
});

const staffCall = (authUser: AuthUser) => codesOf(clientFor(authUser).admin.settings.list());

describe("a staff call", () => {
  it.each(["admin", "support"] as const)("passes %s until the date, then needs two-factor", async (role) => {
    const { authUser } = (await createUser(`tf-${role}`, role)).ctx;
    expect(await staffCall(authUser)).toBe("ok");
    await setRequiredFrom(fromNow(HOUR));
    expect(await staffCall(authUser)).toBe("ok");
    await getDb().delete(appSettingSchema);
    await setRequiredFrom(fromNow(-HOUR));
    expect(await staffCall(authUser)).toBe(REFUSED);
    expect(await staffCall({ ...authUser, twoFactorEnabled: false })).toBe(REFUSED);
    expect(await staffCall({ ...authUser, twoFactorEnabled: true })).toBe("ok");
  });

  it("says how to go on", async () => {
    const { authUser } = (await createUser("tf-words", "admin")).ctx;
    await setRequiredFrom(fromNow(-HOUR));
    const refusal = await rejection(clientFor(authUser).admin.settings.list());
    expect(refusal.status).toBe(403);
    expect(refusal.message).toMatch(/two-factor/);
  });

  it.each([
    ["past", -HOUR, 14, REFUSED],
    ["ahead", HOUR, -11, "ok"],
  ] as const)("reads the date's offset (%s)", async (_label, ms, hours, answer) => {
    const { authUser } = (await createUser("tf-offset", "admin")).ctx;
    await setRequiredFrom(fromNowAt(ms, hours));
    expect(await staffCall(authUser)).toBe(answer);
  });

  it("refuses anyone else plainly, never with the code", async () => {
    const member = (await createUser("tf-member")).ctx.authUser;
    const support = (await createUser("tf-cap", "support")).ctx.authUser;
    await setRequiredFrom(fromNow(-HOUR));
    expect(await staffCall(member)).toBe("FORBIDDEN:");
    expect(await staffCall({ ...member, groupRoles: { g: "owner" } })).toBe("FORBIDDEN:");
    // Staff without the capability too.
    const set = clientFor(support).admin.settings.set({
      key: "signup.accessCodes",
      value: false,
      reason: "x",
    });
    expect(await codesOf(set)).toBe("FORBIDDEN:");
  });
});

describe("manager procedures", () => {
  const kinds = {
    managerProcedure: managerProcedure.handler(() => "done"),
    limitedManagerProcedure: limitedManagerProcedure("inviteEmail").handler(() => "done"),
  };

  describe.each(Object.keys(kinds) as (keyof typeof kinds)[])("%s", (kind) => {
    const run = (authUser: AuthUser, userLimits?: UserLimits) =>
      codesOf(call(kinds[kind], undefined, { context: { authUser, ...(userLimits ? { userLimits } : {}) } }));

    it("refuses owners and admins without two-factor once it's required, and no other role", async () => {
      const { authUser } = (await createUser("tf-manager")).ctx;
      const as = (role: "owner" | "admin" | "caretaker" | "viewer") => ({
        ...authUser,
        groupRoles: { g: role },
      });
      expect(await run(as("owner"))).toBe("ok");
      await setRequiredFrom(fromNow(-HOUR));
      expect(await run(as("owner"))).toBe(REFUSED);
      expect(await run(as("admin"))).toBe(REFUSED);
      expect(await run({ ...as("owner"), twoFactorEnabled: true })).toBe("ok");
      expect(await run(as("caretaker"))).toBe("ok");
      expect(await run(as("viewer"))).toBe("ok");
    });

    it("answers a 429 before it", async () => {
      const { authUser } = (await createUser("tf-limited")).ctx;
      await setRequiredFrom(fromNow(-HOUR));
      const full: UserLimits = { hit: () => Promise.resolve(30) };
      expect(await run({ ...authUser, groupRoles: { g: "owner" } }, full)).toBe(
        "TOO_MANY_REQUESTS:rateLimit:tooMany",
      );
    });
  });
});

describe("ensureTwoFactor asManager", () => {
  it("asks of someone who manages nothing yet what it asks of a manager", async () => {
    const { authUser } = (await createUser("tf-new")).ctx;
    const asManager = (user: AuthUser) => codesOf(ensureTwoFactor(user, { asManager: true }));
    expect(await asManager(authUser)).toBe("ok");
    await setRequiredFrom(fromNow(-HOUR));
    expect(await codesOf(ensureTwoFactor(authUser))).toBe("ok");
    expect(await asManager(authUser)).toBe(REFUSED);
    expect(await asManager({ ...authUser, twoFactorEnabled: true })).toBe("ok");
  });
});
