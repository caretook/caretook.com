import type { AuthUserLookup } from "../procedures";

import {
  accessCodeModel,
  accessCodeRedemptionModel,
  accountSchema,
  careGroupInviteService,
  careGroupMemberModel,
  careGroupModel,
  careGroupService,
  careRecipientModel,
  getDb,
  isError,
  legalAcceptanceModel,
  legalAcceptanceService,
  medicationPassModel,
  newError,
  registeredAppService,
  SYSTEM_USER,
  userModel,
  waitlistEntryModel,
  waitlistService,
} from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { acceptAppTerms, createGroup, createUser, fakeAppIssuer, ok } from "../../../data/test/fixtures";
import { createRpcHandler } from "../handler";
import { clientFor, codesOf } from "../testing";
import { LEGAL_VERSIONS } from "@caretook/data/domain";

// Starting care groups through the router: careGroup.create,
// access codes (sign-up and its group in one transaction) and the staff-only
// admin procedures, with the memory sender.

const PASSWORD = "a long enough passphrase";
const system = { authUser: SYSTEM_USER };

const anonymous = clientFor(null);

const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

const mailTo = async (to: string) => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
  return sharedMemorySender().sent.filter((m) => m.to === to);
};

const newAddress = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

const userByEmail = async (email: string) => {
  const user = await userModel.get({ ...system, filter: { email: { type: "eq", value: email } } });
  if (isError(user)) throw new Error(String(user.code));
  return user;
};

/** A group's passes as [name, time], in order: every new group starts with Morning and Evening. */
const passesOf = async (groupId: string) => {
  const res = await medicationPassModel.list({
    ...system,
    filter: { groupId: { type: "eq", value: groupId } },
  });
  if (isError(res)) throw new Error(String(res.code));
  return res.data.map((p) => [p.name, p.time]);
};
const DEFAULT_PASS_LIST = [
  ["Morning", "08:00"],
  ["Evening", "20:00"],
];

const staff = async () => {
  const admin = await createUser("api-staff", "admin");
  return { ...admin, api: clientFor(admin.ctx.authUser) };
};

describe("careGroup.create", () => {
  it("creates the group, its recipient and the creator as owner, with a default name", async () => {
    const me = await createUser("creator");
    const api = clientFor(me.ctx.authUser);
    const { groupId, name } = await api.careGroup.create({
      recipientName: "Lou Example",
      preferredName: "Grandpa Lou",
    });
    expect(name).toBe("Grandpa Lou's care");
    expect(await careGroupMemberModel.getRole(groupId, me.user.id)).toBe("owner");
    const recipient = await careRecipientModel.get({
      ...system,
      filter: { groupId: { type: "eq", value: groupId } },
    });
    expect(recipient).toMatchObject({ name: "Lou Example", preferredName: "Grandpa Lou" });
    expect(await passesOf(groupId)).toEqual(DEFAULT_PASS_LIST);

    const named = await api.careGroup.create({
      recipientName: "Ann Example",
      groupName: "  The Example family ",
    });
    expect(named.name).toBe("The Example family");
    // It's the creator's: their group list has both.
    const mine = await api.careGroup.listMine();
    expect(mine.map((g) => g.id)).toEqual(expect.arrayContaining([groupId, named.groupId]));
  });

  it("refuses an empty recipient name, and anyone signed out", async () => {
    const me = await createUser("creator-bad");
    expect(await codesOf(clientFor(me.ctx.authUser).careGroup.create({ recipientName: "  " }))).toMatch(
      /^BAD_REQUEST/,
    );
    expect(await codesOf(anonymous.careGroup.create({ recipientName: "Edie" }))).toBe("UNAUTHORIZED:");
  });
});

describe("careGroup.create for someone who owes Caretook's terms", () => {
  /** Plain SQL on the test database. */
  const sql = (text: string, values: unknown[]) => getDb().$client.query(text, values);

  const { issuer } = fakeAppIssuer();

  /** A person with one acceptance of a fictional app's terms: made at sign-up, or by signing in to it. */
  const withAppAcceptance = async (label: string, atSignUp: boolean) => {
    const admin = await createUser(`${label}-staff`, "admin");
    const { app } = ok(
      await registeredAppService.create(
        admin.ctx,
        {
          slug: `harbor-notes-${randomUUID().slice(0, 8)}`,
          name: "Harbor Notes",
          homeUrl: "https://harbor.example.com",
          termsUrl: "https://harbor.example.com/terms",
          privacyUrl: "https://harbor.example.com/privacy",
          redirectUris: ["https://harbor.example.com/auth/callback"],
          reason: "Test app",
        },
        issuer,
      ),
    );
    const person = await createUser(label);
    await acceptAppTerms(person.user.id, app.id, atSignUp);
    return { ...person, api: clientFor(person.ctx.authUser) };
  };

  const groupsOf = async (userId: string) =>
    (await sql("SELECT group_id FROM care_group_member WHERE user_id = $1", [userId])).rows as unknown[];

  it("refuses an app-made account until it agrees, and makes no group", async () => {
    const person = await withAppAcceptance("terms-owed-create", true);
    expect(await codesOf(person.api.careGroup.create({ recipientName: "Lou Example" }))).toBe(
      "FORBIDDEN:legal:required",
    );
    expect(await groupsOf(person.user.id)).toEqual([]);

    await person.api.me.acceptTerms({ legal: true });
    const { groupId } = await person.api.careGroup.create({ recipientName: "Lou Example" });
    expect(await careGroupMemberModel.getRole(groupId, person.user.id)).toBe("owner");
  });

  it("lets an older account that only signed in to an app start one", async () => {
    const person = await withAppAcceptance("terms-app-sign-in-create", false);
    const { groupId } = await person.api.careGroup.create({ recipientName: "Ann Example" });
    expect(await careGroupMemberModel.getRole(groupId, person.user.id)).toBe("owner");
  });

  it("is the procedure's rule, not the service's", async () => {
    const person = await withAppAcceptance("terms-owed-service", true);
    const created = ok(
      await careGroupService.create(person.ctx, {
        name: "Example care",
        recipient: { name: "Lou Example", timeZone: "America/Los_Angeles" },
      }),
    );
    expect(created.group).toBeTruthy();
  });
});

describe("access codes", () => {
  const signUp = (code: string, email: string, recipientName = "Rose Example") =>
    anonymous.accessCode.signUp({
      code,
      name: "New Person",
      email,
      password: PASSWORD,
      group: { recipientName, preferredName: "Nana Rose" },
      legal: true,
    });

  const acceptancesOf = (userId: string) =>
    getDb().query.legalAcceptanceSchema.findMany({ where: (t, { eq }) => eq(t.userId, userId) });

  it("refuses a sign-up without the legal box, creating nothing", async () => {
    const { api } = await staff();
    const code = await api.admin.accessCode.create({ label: "No box", expiresInDays: 1, maxUses: 1 });
    const email = newAddress("no-legal");
    const input = {
      code: code.code,
      name: "New Person",
      email,
      password: PASSWORD,
      group: { recipientName: "Rose Example" },
    };
    for (const attempt of [input, { ...input, legal: false }]) {
      // @ts-expect-error the type requires `legal: true`; the server must refuse it too.
      expect(await codesOf(anonymous.accessCode.signUp(attempt))).toMatch(/^BAD_REQUEST/);
    }
    expect(await userByEmail(email)).toBeNull();
    expect((await api.admin.accessCode.get({ id: code.id })).useCount).toBe(0);
  });

  it("records one acceptance naming the versions and the source", async () => {
    const { api } = await staff();
    const code = await api.admin.accessCode.create({ label: "Accepts", expiresInDays: 1 });
    const email = newAddress("accepts");
    await signUp(code.code, email);
    const user = await userByEmail(email);
    expect(await acceptancesOf(user!.id)).toEqual([
      expect.objectContaining({
        source: "access_code",
        termsVersion: LEGAL_VERSIONS.terms,
        privacyVersion: LEGAL_VERSIONS.privacy,
        healthDataPrivacyVersion: LEGAL_VERSIONS.healthDataPrivacy,
        wordingVersion: LEGAL_VERSIONS.wording,
      }),
    ]);
    expect(await legalAcceptanceService.hasCurrent(user!.id)).toBe(true);
  });

  it("answers verified for a waitlist invite's code with the invited address only (B-3103)", async () => {
    const { ctx } = await staff();
    const email = newAddress("waitlisted");
    const entry = ok(await waitlistEntryModel.upsertByEmail({ email }));
    const mail = () => Promise.resolve({ id: randomUUID() });
    const sent = ok(await waitlistService.invite(ctx, { id: entry.id }, { mail }));
    const code = ok(await accessCodeModel.getById(sent.entry.inviteCodeId!, ctx));

    expect(await signUp(code!.code, email.toUpperCase())).toEqual({ email, verified: true });
    expect(await userByEmail(email)).toMatchObject({ emailVerified: true });
  });

  it("writes no acceptance for an address that already has an account, with the same answer", async () => {
    const { api } = await staff();
    const code = await api.admin.accessCode.create({ label: "Existing", expiresInDays: 1 });
    const existing = await createUser("legal-existing");
    expect(await signUp(code.code, existing.user.email)).toEqual({
      email: existing.user.email,
      verified: false,
    });
    expect(await acceptancesOf(existing.user.id)).toEqual([]);
    expect(await legalAcceptanceService.hasCurrent(existing.user.id)).toBe(false);
  });

  it("lets only the person read a row and only the system write one; deleting the account keeps it", async () => {
    const { api, ctx: staffCtx } = await staff();
    const code = await api.admin.accessCode.create({ label: "Rows", expiresInDays: 1 });
    const email = newAddress("rows");
    await signUp(code.code, email);
    const user = await userByEmail(email);
    const [row] = await acceptancesOf(user!.id);
    const person = { authUser: { ...staffCtx.authUser, id: user!.id, role: "member" as const } };
    const other = await createUser("legal-other");

    expect(await legalAcceptanceModel.getById(row!.id, person)).toMatchObject({ id: row!.id });
    expect(await legalAcceptanceModel.getById(row!.id, other.ctx)).toBeNull();
    expect(await legalAcceptanceModel.getById(row!.id, staffCtx)).toBeNull();

    const data = {
      userId: user!.id,
      source: "access_code" as const,
      termsVersion: "x",
      privacyVersion: "x",
      healthDataPrivacyVersion: "x",
      wordingVersion: "x",
    };
    for (const ctx of [person, other.ctx, staffCtx]) {
      expect(isError(await legalAcceptanceModel.create({ ...ctx, data }))).toBe(true);
    }
    expect(await acceptancesOf(user!.id)).toHaveLength(1);

    expect(
      isError(await userModel.remove({ ...system, filter: { id: { type: "eq", value: user!.id } } })),
    ).toBe(false);
    // Evidence outlives the account: the row stays, by bare id.
    expect(await acceptancesOf(user!.id)).toHaveLength(1);
  });

  it("signs up and starts a group as its owner, in one go, and records the redemption", async () => {
    const { api } = await staff();
    const code = await api.admin.accessCode.create({ label: "Clinic flyer", expiresInDays: 30, maxUses: 5 });
    expect(code.code).toMatch(/^CARE-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(
      await anonymous.accessCode.preview({ code: code.code.toLowerCase().replaceAll("-", " ") }),
    ).toEqual({
      state: "usable",
      code: code.code,
    });

    const email = newAddress("coder");
    expect(await signUp(code.code, email)).toEqual({ email, verified: false });
    const user = await userByEmail(email);
    expect(user).toMatchObject({ name: "New Person", emailVerified: false });
    const [membership] = await getDb().query.careGroupMemberSchema.findMany({
      where: (t, { eq }) => eq(t.userId, user!.id),
    });
    const groupId = membership!.groupId;
    expect(await careGroupMemberModel.getRole(groupId, user!.id)).toBe("owner");
    const group = await careGroupModel.getById(groupId, system);
    expect(group).toMatchObject({ name: "Nana Rose's care" });
    expect(await passesOf(groupId)).toEqual(DEFAULT_PASS_LIST);
    const redemptions = await accessCodeRedemptionModel.list({
      ...system,
      filter: { codeId: { type: "eq", value: code.id } },
    });
    if (isError(redemptions)) throw new Error("list");
    expect(redemptions.data).toEqual([expect.objectContaining({ userId: user!.id, groupId })]);
    expect((await api.admin.accessCode.get({ id: code.id })).useCount).toBe(1);

    // The new account can't use its password until the address is confirmed.
    const { getAuth } = await import("@caretook/auth");
    const res = await getAuth().api.signInEmail({ body: { email, password: PASSWORD }, asResponse: true });
    expect(res.status).toBe(403);
  });

  it("refuses expired, revoked and used-up codes, creating nothing", async () => {
    const { api, ctx } = await staff();
    const used = await api.admin.accessCode.create({ label: "One use", expiresInDays: 1, maxUses: 1 });
    await signUp(used.code, newAddress("first"));
    const revoked = await api.admin.accessCode.create({ label: "Revoked", expiresInDays: 1 });
    expect((await api.admin.accessCode.revoke({ id: revoked.id })).state).toBe("revoked");
    const expired = await api.admin.accessCode.create({ label: "Expired", expiresInDays: 1 });
    await accessCodeModel.update({
      ...ctx,
      filter: { id: { type: "eq", value: expired.id } },
      data: { expiresAt: new Date(Date.now() - 1000).toISOString() },
    });

    for (const [code, state] of [
      [used.code, "usedUp"],
      [revoked.code, "revoked"],
      [expired.code, "expired"],
    ] as const) {
      expect(await anonymous.accessCode.preview({ code })).toEqual({ state });
      const email = newAddress(`refused-${state}`);
      expect(await codesOf(signUp(code, email))).toBe("CONFLICT:accessCodeService:unusable");
      expect(await userByEmail(email)).toBeNull();
    }
    expect(await anonymous.accessCode.preview({ code: "CARE-NOPE-NOPE" })).toEqual({ state: "notFound" });
    expect(await anonymous.accessCode.preview({ code: "hello" })).toEqual({ state: "notFound" });
  });

  it("answers an address with an account like a new one, creates nothing and emails its owner", async () => {
    const { api } = await staff();
    const code = await api.admin.accessCode.create({ label: "Taken", expiresInDays: 1 });
    const fresh = newAddress("fresh");
    const existing = await createUser("taken");
    const recipientName = `Existing ${randomUUID().slice(0, 6)}`;

    expect(await signUp(code.code, fresh)).toEqual({ email: fresh, verified: false });
    // Typed differently, it's the same address, and the same answer.
    const typed = existing.user.email.toUpperCase();
    expect(await signUp(code.code, typed, recipientName)).toEqual({
      email: existing.user.email,
      verified: false,
    });

    // Nothing was created: no group or recipient, no membership, no
    // redemption, no new user, and the code counts only the new sign-up.
    const recipients = await careRecipientModel.list({
      ...system,
      filter: { name: { type: "eq", value: recipientName } },
    });
    if (isError(recipients)) throw new Error("list");
    expect(recipients.data).toEqual([]);
    const redemptions = await accessCodeRedemptionModel.list({
      ...system,
      filter: { userId: { type: "eq", value: existing.user.id } },
    });
    if (isError(redemptions)) throw new Error("list");
    expect(redemptions.data).toEqual([]);
    const memberships = await getDb().query.careGroupMemberSchema.findMany({
      where: (t, { eq }) => eq(t.userId, existing.user.id),
    });
    expect(memberships).toEqual([]);
    expect((await userByEmail(existing.user.email))?.id).toBe(existing.user.id);
    expect((await api.admin.accessCode.get({ id: code.id })).useCount).toBe(1);

    // Its owner gets one email (a repeat sends no second), with no code or
    // anything the person typed in it.
    expect(await signUp(code.code, existing.user.email, recipientName)).toEqual({
      email: existing.user.email,
      verified: false,
    });
    const mail = (await mailTo(existing.user.email)).filter((m) => m.name === "accessCodeExistingAccount");
    expect(mail).toHaveLength(1);
    expect(mail[0]!.text).toContain("sign in and choose New care group");
    expect(mail[0]!.text).not.toContain(code.code);
    expect(mail[0]!.text).not.toContain(recipientName);
    const queued = await getDb().query.notificationOutboxSchema.findMany({
      where: (t, { and, eq }) =>
        and(eq(t.recipient, existing.user.email), eq(t.name, "accessCodeExistingAccount")),
    });
    expect(queued).toHaveLength(1);
    // A new address gets no such email.
    expect((await mailTo(fresh)).filter((m) => m.name === "accessCodeExistingAccount")).toEqual([]);
    expect((await api.admin.accessCode.get({ id: code.id })).useCount).toBe(1);
  });

  it("refuses a code that can't be used the same way for an address with an account", async () => {
    const { api } = await staff();
    const revoked = await api.admin.accessCode.create({ label: "Revoked", expiresInDays: 1 });
    await api.admin.accessCode.revoke({ id: revoked.id });
    const existing = await createUser("taken-revoked");
    expect(await codesOf(signUp(revoked.code, existing.user.email))).toBe(
      "CONFLICT:accessCodeService:unusable",
    );
    expect(await codesOf(signUp(revoked.code, newAddress("revoked-new")))).toBe(
      "CONFLICT:accessCodeService:unusable",
    );
    expect(await codesOf(signUp("CARE-ZZZZ-ZZZZ", existing.user.email))).toBe(
      await codesOf(signUp("CARE-ZZZZ-ZZZZ", newAddress("unknown-new"))),
    );
    expect((await mailTo(existing.user.email)).filter((m) => m.name === "accessCodeExistingAccount")).toEqual(
      [],
    );
  });

  describe("a sign-up for nobody signed in", () => {
    const input = (code: string, email: string) => ({
      code,
      name: "New Person",
      email,
      password: PASSWORD,
      group: { recipientName: "Rose Example" },
      legal: true as const,
    });
    const newCode = async () => {
      const { api } = await staff();
      const { id, code } = await api.admin.accessCode.create({
        label: "Nobody",
        expiresInDays: 1,
        maxUses: 1,
      });
      return { code, uses: async () => (await api.admin.accessCode.get({ id })).useCount };
    };
    const rpc = createRpcHandler({ prefix: "/rpc" });
    /** The call as a browser makes it, and how often its session was asked for. */
    const post = async (json: object, lookup: AuthUserLookup) => {
      const asked = vi.fn(lookup);
      const { status } = await rpc(
        new Request("http://localhost/rpc/accessCode/signUp", {
          method: "POST",
          headers: { "content-type": "application/json", "x-csrf-token": "orpc" },
          body: JSON.stringify({ json }),
        }),
        asked,
        { clientIp: `203.0.113.${1 + Math.floor(Math.random() * 250)}` },
      );
      return { status, lookups: asked.mock.calls.length };
    };

    it("is refused under any session, making nothing and using nothing; with none it's made", async () => {
      const { code, uses } = await newCode();
      const email = newAddress("nobody");
      const forNobody = { ...input(code, email), forNobody: true as const };
      const owner = await createUser("nobody-owner");
      await createGroup(owner);
      const before = (await mailTo(owner.user.email)).length;
      for (const { ctx } of [await createUser("nobody-other"), owner]) {
        expect(await codesOf(clientFor(ctx.authUser).accessCode.signUp(forNobody))).toBe("UNAUTHORIZED:");
      }
      // An address that has an account, too: no email says so.
      const taken = { ...forNobody, email: owner.user.email };
      expect(await codesOf(clientFor(owner.ctx.authUser).accessCode.signUp(taken))).toBe("UNAUTHORIZED:");
      expect(await mailTo(owner.user.email)).toHaveLength(before);
      expect(await userByEmail(email)).toBeNull();
      expect(await uses()).toBe(0);

      expect(await anonymous.accessCode.signUp(forNobody)).toEqual({ email, verified: false });
      expect(await userByEmail(email)).not.toBeNull();
      expect(await uses()).toBe(1);
    });

    it("takes only true", async () => {
      const { code, uses } = await newCode();
      const not = { ...input(code, newAddress("not")), forNobody: false as unknown as true };
      expect(await codesOf(anonymous.accessCode.signUp(not))).toMatch(/^BAD_REQUEST/);
      expect(await uses()).toBe(0);
    });

    it("through /rpc, asks the session once, and a lookup that fails makes nothing", async () => {
      const { code, uses } = await newCode();
      const forNobody = { ...input(code, newAddress("rpc")), forNobody: true };
      const other = await createUser("nobody-rpc");
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      onTestFinished(() => logged.mockRestore());
      expect(await post(forNobody, () => Promise.resolve(other.ctx.authUser))).toEqual({
        status: 401,
        lookups: 1,
      });
      expect(
        await post(forNobody, () => Promise.resolve(newError({ code: "baseModel:create:nothingCreated" }))),
      ).toEqual({ status: 500, lookups: 1 });
      expect(await uses()).toBe(0);
      expect(await post(forNobody, () => Promise.resolve(null))).toEqual({ status: 200, lookups: 1 });
      expect(await uses()).toBe(1);
    });

    it("without it, no session is looked up", async () => {
      const { code, uses } = await newCode();
      const other = await createUser("nobody-plain");
      expect(await post(input(code, newAddress("plain")), () => Promise.resolve(other.ctx.authUser))).toEqual(
        { status: 200, lookups: 0 },
      );
      expect(await uses()).toBe(1);
    });

    it("a revoked session's cookie counts as nobody", async () => {
      const { code, uses } = await newCode();
      const { getAuth, getAuthUser } = await import("@caretook/auth");
      const login = await createUser("nobody-revoked");
      await getDb().$client.query(`update "user" set email_verified = true where id = $1`, [login.user.id]);
      await getDb()
        .insert(accountSchema)
        .values({
          userId: login.user.id,
          providerId: "credential",
          accountId: login.user.id,
          password: await (await getAuth().$context).password.hash(PASSWORD),
        });
      const res = await getAuth().api.signInEmail({
        body: { email: login.user.email, password: PASSWORD },
        asResponse: true,
      });
      // The cached copy too, still fresh.
      const set = res.headers.getSetCookie().map((line) => line.split(";")[0]!);
      expect(set.some((pair) => /session_data=./.test(pair))).toBe(true);
      const headers = new Headers({ cookie: set.join("; ") });
      const forNobody = { ...input(code, newAddress("revoked-cookie")), forNobody: true };
      const asCookie: AuthUserLookup = ({ live }) => getAuthUser(headers, { live });

      expect((await post(forNobody, asCookie)).status).toBe(401);
      await getDb().$client.query(`delete from session where user_id = $1`, [login.user.id]);
      expect((await post(forNobody, asCookie)).status).toBe(200);
      expect(await uses()).toBe(1);
    });
  });

  it("refuses a weak password before creating anything", async () => {
    const { api } = await staff();
    const code = await api.admin.accessCode.create({ label: "Weak", expiresInDays: 1 });
    const email = newAddress("weak");
    expect(
      await codesOf(
        anonymous.accessCode.signUp({
          code: code.code,
          name: "W",
          email,
          password: "short",
          group: { recipientName: "X" },
          legal: true,
        }),
      ),
    ).toBe("BAD_REQUEST:ticket:weakPassword");
    expect(await userByEmail(email)).toBeNull();
  });
});

describe("admin.*", () => {
  it("is for staff only: a group owner and a member are refused", async () => {
    const owner = await createUser("not-staff-owner");
    await createGroup(owner);
    const member = await createUser("not-staff");
    for (const who of [owner, member]) {
      const api = clientFor(who.ctx.authUser);
      expect(await codesOf(api.admin.accessCode.list())).toBe("FORBIDDEN:");
      expect(await codesOf(api.admin.accessCode.create({ label: "x", expiresInDays: 1 }))).toBe("FORBIDDEN:");
      expect(
        await codesOf(
          api.admin.careGroup.createWithOwnerInvite({
            groupName: "G",
            recipientName: "R",
            ownerEmail: newAddress("o"),
            attested: true,
          }),
        ),
      ).toBe("FORBIDDEN:");
    }
    expect(await codesOf(anonymous.admin.accessCode.list())).toBe("UNAUTHORIZED:");
  });

  it("lists codes with their uses, newest first", async () => {
    const { api } = await staff();
    const a = await api.admin.accessCode.create({ label: "First", expiresInDays: 10 });
    const b = await api.admin.accessCode.create({ label: "Second", expiresInDays: 10, maxUses: 3 });
    const list = await api.admin.accessCode.list();
    const ids = list.map((c) => c.id);
    expect(ids.indexOf(b.id)).toBeLessThan(ids.indexOf(a.id));
    expect(list.find((c) => c.id === b.id)).toMatchObject({
      label: "Second",
      maxUses: 3,
      useCount: 0,
      state: "usable",
    });
  });

  it("creates a group with an owner invite; the staff member never joins it", async () => {
    const { api, user: staffUser } = await staff();
    const ownerEmail = newAddress("new-owner");
    const { groupId } = await api.admin.careGroup.createWithOwnerInvite({
      groupName: "Example family",
      recipientName: "Edith Example",
      ownerEmail,
      attested: true,
    });
    expect(await careGroupMemberModel.getRole(groupId, staffUser.id)).toBeNull();
    const group = await careGroupModel.getById(groupId, system);
    expect(group).toMatchObject({ name: "Example family", createdBy: staffUser.id });
    expect(await passesOf(groupId)).toEqual(DEFAULT_PASS_LIST);

    const [mail] = await mailTo(ownerEmail);
    expect(mail?.subject).toContain("Edith Example");
    const token = /\/invite\/([A-Za-z0-9_-]+)/.exec(mail?.text ?? "")?.[1];
    if (!token) throw new Error("no invite link");

    // The invitee signs up from the link and joins as owner.
    await anonymous.invite.signUp({
      token,
      name: "New Owner",
      email: ownerEmail,
      password: PASSWORD,
      legal: true,
    });
    const owner = await userByEmail(ownerEmail);
    const joined = await careGroupInviteService.accept(
      { authUser: { id: owner!.id, roleNames: ["member"] } },
      { token, consent: true, legal: true },
    );
    expect(joined).toMatchObject({ groupId, role: "owner" });
  });
});
