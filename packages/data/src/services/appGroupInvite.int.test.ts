import type { Tx } from "../db";
import type { AppInviteMailer } from "./appInviteService";
import type { AppClientIssuer } from "./registeredAppService";

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, createWorld, ok, system } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "../db";
import {
  appInviteSchema,
  careGroupConsentSchema,
  careGroupMemberSchema,
  CONSENT_VERSION,
  notificationOutboxSchema,
  oauthClientSchema,
  registeredAppMemberSchema,
} from "../db/schema";
import { isError } from "../errors";
import * as accountDeletionService from "./accountDeletionService";
import * as appGroupService from "./appGroupService";
import * as appInviteService from "./appInviteService";
import * as careGroupMemberService from "./careGroupMemberService";
import * as careGroupService from "./careGroupService";
import * as registeredAppService from "./registeredAppService";

// Invites to a care group from an app: who may send them, what accepting
// gives, what ends them, and that the app admins' own tools never reach them.

const issuer: AppClientIssuer = {
  issue: async ({ name, redirectUris }) => {
    const clientId = `app-${randomUUID()}`;
    await getDb()
      .insert(oauthClientSchema)
      .values({ clientId, name, redirectUris, scopes: ["openid", "profile", "email"] });
    return { clientId, clientSecret: `secret-${randomUUID()}` };
  },
  rotate: () => Promise.resolve({ clientSecret: "unused" }),
  setDisabled: () => Promise.resolve(null),
  update: () => Promise.resolve(null),
};

const codeOf = (res: unknown) => (isError(res) ? res.code : null);
const address = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

/** A mailer that queues a row in the outbox as the API's does, keyed by the invite. */
const mail: AppInviteMailer = async ({ invite }, tx) => {
  const [row] = await tx
    .insert(notificationOutboxSchema)
    .values({
      name: "appInvite",
      recipient: invite.email,
      subject: "An invite",
      html: "<p>Join</p>",
      text: "Join",
      idempotencyKey: `appInvite:${invite.id}:${randomUUID()}`,
      createdBy: SYSTEM_USER.id,
      updatedBy: SYSTEM_USER.id,
    })
    .returning({ id: notificationOutboxSchema.id });
  return { id: row!.id };
};

const inviteRow = async (id: string) =>
  (await getDb().select().from(appInviteSchema).where(eq(appInviteSchema.id, id)))[0];
const mailRow = async (id: string) =>
  (await getDb().select().from(notificationOutboxSchema).where(eq(notificationOutboxSchema.id, id)))[0];
const membershipOf = async (groupId: string, userId: string) =>
  (
    await getDb()
      .select()
      .from(careGroupMemberSchema)
      .where(and(eq(careGroupMemberSchema.groupId, groupId), eq(careGroupMemberSchema.userId, userId)))
  )[0];
const appRoleOf = async (appId: string, groupId: string, userId: string) =>
  (
    await getDb()
      .select({ role: registeredAppMemberSchema.role })
      .from(registeredAppMemberSchema)
      .where(
        and(
          eq(registeredAppMemberSchema.appId, appId),
          eq(registeredAppMemberSchema.groupId, groupId),
          eq(registeredAppMemberSchema.userId, userId),
        ),
      )
  )[0]?.role;

const accept = (token: string, userId: string, consent?: boolean) =>
  withTransaction((tx: Tx) => appInviteService.accept(tx, { token, userId, consent }));

describe("appInviteService: invites to a care group", () => {
  let staff: Awaited<ReturnType<typeof createUser>>;

  beforeAll(async () => {
    staff = await createUser("group-invite-staff", "admin");
  });

  const newApp = async (admins: string[] = []) => {
    const slug = `harbor-notes-${randomUUID().slice(0, 8)}`;
    const { app } = ok(
      await registeredAppService.create(
        staff.ctx,
        {
          slug,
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
    if (admins.length)
      ok(await registeredAppService.setAdmins(staff.ctx, app.id, { emails: admins, reason: "r" }));
    return { appId: app.id, slug };
  };

  /** A world with the app on for its group, turned on by its owner. */
  const worldWithApp = async (appId?: string) => {
    const world = await createWorld({ extras: ["outsider"] as const });
    const id = appId ?? (await newApp()).appId;
    ok(await appGroupService.turnOn(world.u.owner.ctx, { appId: id, groupId: world.groupId }));
    return { ...world, appId: id };
  };
  type World = Awaited<ReturnType<typeof worldWithApp>>;

  const invite = (
    world: World,
    sender: { ctx: typeof staff.ctx },
    email: string,
    role: string,
    opts: { attested?: boolean; appId?: string } = {},
  ) =>
    appInviteService.sendToGroup(
      sender.ctx,
      { appId: opts.appId ?? world.appId, groupId: world.groupId, email, role, attested: opts.attested },
      { mail },
    );

  /** A caretaker of the world's group with `role` in its app. */
  const caretakerWithAppRole = async (world: World, role = "reader") => {
    ok(
      await appGroupService.setRole(world.u.owner.ctx, {
        appId: world.appId,
        groupId: world.groupId,
        userId: world.u.caretaker.user.id,
        role,
      }),
    );
    return world.u.caretaker;
  };

  it("gives an app role on accepting, and no membership", async () => {
    const world = await worldWithApp();
    const person = await createUser("reader");
    const sent = ok(await invite(world, world.u.owner, person.user.email, "reader"));
    const preview = ok(await appInviteService.preview(sent.token));
    expect(preview).toMatchObject({ state: "usable", group: { role: "reader" } });
    expect(preview?.group?.name).toBeTruthy();

    ok(await accept(sent.token, person.user.id));
    expect(await appRoleOf(world.appId, world.groupId, person.user.id)).toBe("reader");
    expect(await membershipOf(world.groupId, person.user.id)).toBeUndefined();
    expect(
      ok(await appGroupService.get(person.ctx, { appId: world.appId, groupId: world.groupId })).role,
    ).toBe("reader");
  });

  it("asks an admin invite for the sender's attestation and the joiner's consent, then makes a membership", async () => {
    const world = await worldWithApp();
    const person = await createUser("new-admin");
    expect(codeOf(await invite(world, world.u.owner, person.user.email, "admin"))).toBe(
      "appInviteService:notAttested",
    );
    const sent = ok(await invite(world, world.u.owner, person.user.email, "admin", { attested: true }));

    expect(codeOf(await accept(sent.token, person.user.id))).toBe("appInviteService:noConsent");
    expect((await inviteRow(sent.invite.id))?.status).toBe("pending");
    expect(await membershipOf(world.groupId, person.user.id)).toBeUndefined();

    ok(await accept(sent.token, person.user.id, true));
    ok(await accept(sent.token, person.user.id, true));
    expect((await membershipOf(world.groupId, person.user.id))?.role).toBe("admin");
    expect(await appRoleOf(world.appId, world.groupId, person.user.id)).toBeUndefined();
    const consents = await getDb()
      .select()
      .from(careGroupConsentSchema)
      .where(
        and(
          eq(careGroupConsentSchema.groupId, world.groupId),
          eq(careGroupConsentSchema.userId, person.user.id),
        ),
      );
    expect(consents).toHaveLength(1);
    expect(consents[0]).toMatchObject({
      consentVersion: CONSENT_VERSION,
      inviteId: null,
      consentAttestedBy: world.u.owner.user.id,
      consentAttestedAt: sent.invite.attestedAt,
      consentAttestedVersion: CONSENT_VERSION,
    });
  });

  it("waits for a sender's role change in flight, then grants nothing once they're lowered", async () => {
    const world = await worldWithApp();
    const person = await createUser("raced");
    const sent = ok(await invite(world, world.u.admin, person.user.email, "reader"));
    const theirs = await membershipOf(world.groupId, world.u.admin.user.id);
    const { second } = await racing(
      (tx) =>
        tx
          .update(careGroupMemberSchema)
          .set({ role: "caretaker" })
          .where(eq(careGroupMemberSchema.id, theirs!.id))
          .returning({ id: careGroupMemberSchema.id }),
      () => accept(sent.token, person.user.id),
    );
    expect(second).toMatchObject({ code: "appInviteService:unusable", meta: { state: "revoked" } });
    expect(await appRoleOf(world.appId, world.groupId, person.user.id)).toBeUndefined();
  });

  it("refuses an admin invite to someone in the group below admin, and lets an admin accept as before", async () => {
    const world = await worldWithApp();
    const [lower, higher] = await Promise.all([createUser("lower"), createUser("higher")]);
    const toLower = ok(await invite(world, world.u.owner, lower.user.email, "admin", { attested: true }));
    const toHigher = ok(await invite(world, world.u.owner, higher.user.email, "admin", { attested: true }));
    for (const [who, role] of [
      [lower, "caretaker"],
      [higher, "admin"],
    ] as const)
      ok(await careGroupMemberService.create(system, { groupId: world.groupId, userId: who.user.id, role }));

    expect(codeOf(await accept(toLower.token, lower.user.id, true))).toBe("appInviteService:alreadyInGroup");
    expect((await inviteRow(toLower.invite.id))?.status).toBe("pending");
    expect((await membershipOf(world.groupId, lower.user.id))?.role).toBe("caretaker");
    const consents = await getDb()
      .select()
      .from(careGroupConsentSchema)
      .where(
        and(
          eq(careGroupConsentSchema.groupId, world.groupId),
          eq(careGroupConsentSchema.userId, lower.user.id),
        ),
      );
    expect(consents).toEqual([]);

    ok(await accept(toHigher.token, higher.user.id, true));
    expect((await inviteRow(toHigher.invite.id))?.status).toBe("accepted");
    expect((await membershipOf(world.groupId, higher.user.id))?.role).toBe("admin");
  });

  it("refuses a lower role, a stranger, and a group the app isn't on for", async () => {
    const world = await worldWithApp();
    const email = address("someone");
    expect(codeOf(await invite(world, world.u.caretaker, email, "reader"))).toBe("appGroupService:notFound");
    expect(codeOf(await invite(world, world.u.outsider, email, "reader"))).toBe("appGroupService:notFound");
    const reader = await caretakerWithAppRole(world);
    expect(codeOf(await invite(world, reader, email, "reader"))).toBe("appGroupService:managersOnly");

    const other = await createWorld();
    const refused = await appInviteService.sendToGroup(other.u.owner.ctx, {
      appId: world.appId,
      groupId: other.groupId,
      email,
      role: "reader",
    });
    expect(codeOf(refused)).toBe("appGroupService:notFound");
    expect(codeOf(await invite(world, world.u.owner, email, "owner"))).toBe("appInviteService:invalid");
  });

  it("refuses someone with the role or a higher one, and a Caretook member as admin", async () => {
    const world = await worldWithApp();
    const reader = await caretakerWithAppRole(world);
    const owner = world.u.owner;
    expect(codeOf(await invite(world, owner, reader.user.email, "reader"))).toBe("appInviteService:hasRole");
    expect(codeOf(await invite(world, owner, world.u.admin.user.email, "reader"))).toBe(
      "appInviteService:hasRole",
    );
    expect(codeOf(await invite(world, owner, reader.user.email, "admin", { attested: true }))).toBe(
      "appInviteService:inCaretook",
    );
    ok(await invite(world, owner, reader.user.email, "writer"));
  });

  it("lets one address wait for two groups and the app itself, once per group", async () => {
    const first = await worldWithApp();
    const second = await worldWithApp(first.appId);
    const email = address("twice");
    ok(await invite(first, first.u.owner, email, "reader"));
    ok(await invite(second, second.u.owner, email, "reader"));
    ok(await withTransaction((tx) => appInviteService.send(tx, { appId: first.appId, email, sentBy: null })));
    expect(codeOf(await invite(first, first.u.admin, email, "writer"))).toBe(
      "appInviteService:alreadyInvited",
    );
  });

  it("ends a sender's waiting group invites when they're lowered, removed or deleted", async () => {
    const world = await worldWithApp();
    const senders = await Promise.all(["lowered", "removed", "deleted"].map((label) => createUser(label)));
    const memberships = [];
    for (const sender of senders)
      memberships.push(
        ok(
          await careGroupMemberService.create(system, {
            groupId: world.groupId,
            userId: sender.user.id,
            role: "admin",
          }),
        )!,
      );
    const sent = [];
    for (const sender of senders) sent.push(ok(await invite(world, sender, address("from"), "reader")));

    ok(
      await careGroupMemberService.updateRole(world.u.owner.ctx, {
        id: memberships[0]!.id,
        role: "caretaker",
      }),
    );
    ok(await careGroupMemberService.remove(world.u.owner.ctx, memberships[1]!.id));
    ok(
      await withTransaction((tx) =>
        accountDeletionService.deleteAccount(tx, { userId: senders[2]!.user.id, actorId: null }),
      ),
    );
    for (const { invite: made, token } of sent) {
      expect((await inviteRow(made.id))?.status).toBe("revoked");
      expect(codeOf(await appInviteService.ticketFor(token))).toBe("ticket:invalid");
    }
  });

  it("is unusable while the app is off for the group; a deleted group takes its invites and their mail", async () => {
    const world = await worldWithApp();
    const person = await createUser("late");
    const sent = ok(await invite(world, world.u.owner, person.user.email, "reader"));
    const target = { appId: world.appId, groupId: world.groupId };
    ok(await appGroupService.turnOff(world.u.owner.ctx, target));
    expect(ok(await appInviteService.preview(sent.token))?.state).toBe("unavailable");
    expect(codeOf(await accept(sent.token, person.user.id))).toBe("appInviteService:unusable");
    ok(await appGroupService.turnOn(world.u.owner.ctx, target));
    expect(ok(await appInviteService.preview(sent.token))?.state).toBe("usable");

    ok(
      await withTransaction((tx) =>
        careGroupService.deleteGroup(tx, { groupId: world.groupId, actorId: null }),
      ),
    );
    expect(await inviteRow(sent.invite.id)).toBeUndefined();
    expect(await appInviteService.preview(sent.token)).toBeNull();
    expect((await mailRow(sent.queued!))?.status).toBe("skipped");
  });

  it("deleting an invited person's account takes their waiting group invite and its mail", async () => {
    const world = await worldWithApp();
    const person = await createUser("invitee");
    const sent = ok(await invite(world, world.u.owner, person.user.email, "reader"));
    ok(
      await withTransaction((tx) =>
        accountDeletionService.deleteAccount(tx, { userId: person.user.id, actorId: person.user.id }),
      ),
    );
    expect(await inviteRow(sent.invite.id)).toBeUndefined();
    expect(await mailRow(sent.queued!)).toMatchObject({ status: "skipped", recipient: "" });
  });

  it("lets an owner or admin cancel a waiting invite whoever sent it; anything else is notFound", async () => {
    const world = await worldWithApp();
    const target = (inviteId: string, appId = world.appId) => ({ appId, groupId: world.groupId, inviteId });
    const cancel = (who: { ctx: typeof staff.ctx }, inviteId: string, appId?: string) =>
      appInviteService.cancelInGroup(who.ctx, target(inviteId, appId));

    const byAdmin = ok(await invite(world, world.u.admin, address("typo"), "reader"));
    expect(codeOf(await cancel(world.u.caretaker, byAdmin.invite.id))).toBe("appGroupService:notFound");
    const reader = await caretakerWithAppRole(world);
    expect(codeOf(await cancel(reader, byAdmin.invite.id))).toBe("appGroupService:managersOnly");
    ok(await cancel(world.u.owner, byAdmin.invite.id));
    expect(codeOf(await appInviteService.ticketFor(byAdmin.token))).toBe("ticket:invalid");
    expect(codeOf(await cancel(world.u.owner, byAdmin.invite.id))).toBe("appInviteService:notFound");

    // An expired one is still waiting, and can be cancelled.
    const expired = ok(await invite(world, world.u.owner, address("old"), "reader"));
    await getDb()
      .update(appInviteSchema)
      .set({ expiresAt: "2020-01-01T00:00:00.000Z" })
      .where(eq(appInviteSchema.id, expired.invite.id));
    ok(await cancel(world.u.admin, expired.invite.id));

    const otherApp = (await newApp()).appId;
    ok(await appGroupService.turnOn(world.u.owner.ctx, { appId: otherApp, groupId: world.groupId }));
    const elsewhere = ok(
      await invite(world, world.u.owner, address("other-app"), "reader", { appId: otherApp }),
    );
    const otherWorld = await worldWithApp(world.appId);
    const otherGroup = ok(await invite(otherWorld, otherWorld.u.owner, address("other-group"), "reader"));
    const appOnly = ok(
      await withTransaction((tx) =>
        appInviteService.send(tx, { appId: world.appId, email: address("app-only"), sentBy: null }),
      ),
    );
    const person = await createUser("joined");
    const accepted = ok(await invite(world, world.u.owner, person.user.email, "reader"));
    ok(await accept(accepted.token, person.user.id));
    for (const id of [elsewhere.invite.id, otherGroup.invite.id, appOnly.invite.id, accepted.invite.id])
      expect(codeOf(await cancel(world.u.owner, id))).toBe("appInviteService:notFound");
    expect((await inviteRow(elsewhere.invite.id))?.status).toBe("pending");
    expect((await inviteRow(otherGroup.invite.id))?.status).toBe("pending");
  });

  it("keeps group invites from the app admins' list, resend and cancel", async () => {
    const appAdmin = await createUser("harbor-admin");
    const { appId, slug } = await newApp([appAdmin.user.email]);
    const world = await worldWithApp(appId);
    const sent = ok(await invite(world, world.u.owner, address("family"), "reader"));
    const listed = ok(await appInviteService.listForAdmin(appAdmin.ctx, { slug }));
    expect(listed.invites.map((row) => row.id)).not.toContain(sent.invite.id);
    const inviteId = sent.invite.id;
    expect(codeOf(await appInviteService.resendAsAdmin(appAdmin.ctx, { slug, inviteId }))).toBe(
      "appInviteService:notFound",
    );
    expect(codeOf(await appInviteService.cancelAsAdmin(appAdmin.ctx, { slug, inviteId }))).toBe(
      "appInviteService:notFound",
    );
    expect((await inviteRow(inviteId))?.status).toBe("pending");
  });
});
