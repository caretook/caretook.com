import type { Tx } from "../db";
import type { InviteEmail, InviteMailer } from "./careGroupInviteService";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createUser, createWorld, ok, system } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { getDb } from "../db";
import {
  adminAuditLogSchema,
  appSettingSchema,
  careGroupInviteSchema,
  careGroupJoinRequestSchema,
  careGroupMemberSchema,
  careGroupSchema,
  CONSENT_VERSION,
  legalAcceptanceSchema,
  userSchema,
} from "../db/schema";
import { isError, newError } from "../errors";
import { careGroupConsentModel, careGroupInviteModel, careGroupMemberModel } from "../models";
import {
  appSettingService,
  careGroupConsentService,
  careGroupInviteService,
  careGroupMemberService,
  contactMemberService,
  groupAdminService,
  legalAcceptanceService,
  providerService,
  staffGroupService,
  userService,
} from ".";

// Email invites. Each test builds its own group and users.

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const setup = async () => {
  const { u, groupId } = await createWorld({
    names: { owner: "inv-owner", admin: "inv-admin", caretaker: "inv-caretaker", viewer: "inv-viewer" },
  });
  return { ...u, groupId };
};

/** A mailer that records what it was asked to send. */
const recordingMailer = () => {
  const sent: InviteEmail[] = [];
  const mail: InviteMailer = (email) => {
    sent.push(email);
    return Promise.resolve({ id: randomUUID() });
  };
  return { sent, mail };
};

const newAddress = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

const invite = async (
  actor: { ctx: Parameters<typeof careGroupInviteService.createEmail>[0] },
  groupId: string,
  email: string,
  role: "owner" | "admin" | "caretaker" | "viewer" = "caretaker",
) => ok(await careGroupInviteService.createEmail(actor.ctx, { groupId, email, role, attested: true }));

/** A user with this exact email (the invite's address). */
const userWith = async (email: string) => {
  const user = ok(await userService.create(system, { email, name: "Invitee" }));
  if (!user) throw new Error("user not readable");
  return { user, ctx: { authUser: { id: user.id, roleNames: user.roleNames } } };
};

const roleOf = (groupId: string, userId: string) => careGroupMemberModel.getRole(groupId, userId);

/** The id of `who`'s membership in the setup's group. */
const membershipId = async (s: { groupId: string }, who: { user: { id: string } }) => {
  const row = ok(
    await careGroupMemberModel.get({
      ...system,
      filter: { groupId: { type: "eq", value: s.groupId }, userId: { type: "eq", value: who.user.id } },
    }),
  );
  if (!row) throw new Error("not a member");
  return row.id;
};

describe("creating an email invite", () => {
  it("records the attestation, sends the email in the transaction, and never returns the hash", async () => {
    const s = await setup();
    const { sent, mail } = recordingMailer();
    const email = newAddress("sib");
    const res = ok(
      await careGroupInviteService.createEmail(
        s.admin.ctx,
        { groupId: s.groupId, email: email.toUpperCase(), role: "viewer", attested: true },
        { mail },
      ),
    );
    expect(res.invite).toMatchObject({
      kind: "email",
      email,
      role: "viewer",
      consentAttestedBy: s.admin.user.id,
      consentVersion: CONSENT_VERSION,
    });
    expect(res.invite.consentAttestedAt).toBeTruthy();
    expect(res.invite).not.toHaveProperty("tokenHash");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ token: res.token, groupName: "Edith Example", inviterName: "inv-admin" });
  });

  it("keeps the invitee's language for its email, a resend's too; none is null", async () => {
    const s = await setup();
    const { sent, mail } = recordingMailer();
    const data = { groupId: s.groupId, role: "viewer" as const, attested: true };
    const spanish = ok(
      await careGroupInviteService.createEmail(
        s.owner.ctx,
        { ...data, email: newAddress("es"), language: "es" },
        { mail },
      ),
    );
    ok(await careGroupInviteService.resend(s.owner.ctx, spanish.invite.id, { mail }));
    expect(sent.map((e) => e.invite.language)).toEqual(["es", "es"]);
    const plain = ok(
      await careGroupInviteService.createEmail(s.owner.ctx, { ...data, email: newAddress("en") }),
    );
    expect(plain.invite.language).toBeNull();
  });

  it("refuses without the attestation", async () => {
    const s = await setup();
    expect(
      codeOf(
        await careGroupInviteService.createEmail(s.owner.ctx, {
          groupId: s.groupId,
          email: newAddress("x"),
          role: "viewer",
          attested: false,
        }),
      ),
    ).toBe("careGroupInviteService:notAttested");
  });

  it("rolls the invite back when its email can't be queued", async () => {
    const s = await setup();
    const email = newAddress("rollback");
    const res = await careGroupInviteService.createEmail(
      s.owner.ctx,
      { groupId: s.groupId, email, role: "viewer", attested: true },
      { mail: () => Promise.resolve(newError({ code: "notify:enqueue" })) },
    );
    expect(codeOf(res)).toBe("notify:enqueue");
    const rows = await getDb()
      .select()
      .from(careGroupInviteSchema)
      .where(eq(careGroupInviteSchema.email, email));
    expect(rows).toHaveLength(0);
  });

  it("lets only owners invite owners, and refuses caretakers and viewers", async () => {
    const s = await setup();
    const attempt = (who: typeof s.owner, role: "owner" | "viewer") =>
      careGroupInviteService.createEmail(who.ctx, {
        groupId: s.groupId,
        email: newAddress("o"),
        role,
        attested: true,
      });
    expect(codeOf(await attempt(s.admin, "owner"))).toBe("careGroupInviteService:ownerOnly");
    expect(codeOf(await attempt(s.owner, "owner"))).toBe("ok");
    expect(codeOf(await attempt(s.caretaker, "viewer"))).toBe("permissions:unauthorized");
    expect(codeOf(await attempt(s.viewer, "viewer"))).toBe("permissions:unauthorized");
  });

  it("refuses a current member and a second waiting invite", async () => {
    const s = await setup();
    expect(
      codeOf(
        await careGroupInviteService.createEmail(s.owner.ctx, {
          groupId: s.groupId,
          email: s.viewer.user.email,
          role: "caretaker",
          attested: true,
        }),
      ),
    ).toBe("careGroupInviteService:alreadyMember");
    const email = newAddress("twice");
    await invite(s.owner, s.groupId, email);
    expect(
      codeOf(
        await careGroupInviteService.createEmail(s.owner.ctx, {
          groupId: s.groupId,
          email,
          role: "viewer",
          attested: true,
        }),
      ),
    ).toBe("careGroupInviteService:alreadyInvited");
  });

  it("refuses one sent while another starts waiting, an undone decline or an invite, and writes nothing", async () => {
    const s = await setup();
    const send = (email: string, tx?: Tx) =>
      careGroupInviteService.createEmail(
        { ...s.owner.ctx, tx },
        { groupId: s.groupId, email, role: "viewer", attested: true },
      );
    const rowsFor = (email: string) =>
      getDb()
        .select({ id: careGroupInviteSchema.id, status: careGroupInviteSchema.status })
        .from(careGroupInviteSchema)
        .where(eq(careGroupInviteSchema.email, email));

    const undone = newAddress("race-undo");
    const made = await invite(s.admin, s.groupId, undone);
    ok(await careGroupInviteService.decline(made.token));
    // The write `undoDecline` makes, held open so the new invite's insert waits on it.
    const fromUndo = await racing(
      (tx) =>
        tx
          .update(careGroupInviteSchema)
          .set({ status: "pending", respondedAt: null })
          .where(eq(careGroupInviteSchema.id, made.invite.id)),
      () => send(undone),
    );
    expect(codeOf(fromUndo.second)).toBe("careGroupInviteService:alreadyInvited");
    expect(await rowsFor(undone)).toEqual([{ id: made.invite.id, status: "pending" }]);

    const twice = newAddress("race-twice");
    const fromInvite = await racing(
      (tx) => send(twice, tx),
      () => send(twice),
    );
    expect(codeOf(fromInvite.second)).toBe("careGroupInviteService:alreadyInvited");
    expect(await rowsFor(twice)).toEqual([{ id: ok(fromInvite.first).invite.id, status: "pending" }]);
  });
});

describe("accepting", () => {
  it("joins with the role, records consent, verifies the email and marks the invite accepted", async () => {
    const s = await setup();
    const email = newAddress("joiner");
    const { token, invite: sent } = await invite(s.owner, s.groupId, email, "caretaker");
    const joiner = await userWith(email);

    expect(
      ok(await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true })),
    ).toMatchObject({
      groupId: s.groupId,
      role: "caretaker",
    });
    expect(await roleOf(s.groupId, joiner.user.id)).toBe("caretaker");

    const membership = ok(
      await careGroupMemberService.get(system, {
        filter: { groupId: { type: "eq", value: s.groupId }, userId: { type: "eq", value: joiner.user.id } },
      }),
    );
    expect(membership?.invitedBy).toBe(s.owner.user.id);

    const consents = ok(
      await careGroupConsentModel.list({
        ...system,
        filter: { userId: { type: "eq", value: joiner.user.id } },
      }),
    ).data;
    expect(consents).toHaveLength(1);
    expect(consents[0]).toMatchObject({
      groupId: s.groupId,
      kind: "joiner",
      consentVersion: CONSENT_VERSION,
      inviteId: sent.id,
    });

    const [user] = await getDb().select().from(userSchema).where(eq(userSchema.id, joiner.user.id));
    expect(user?.emailVerified).toBe(true);
    expect(ok(await careGroupInviteModel.getById(sent.id, system))).toMatchObject({
      status: "accepted",
      acceptedBy: joiner.user.id,
    });

    // Consent rows: the member and the group's managers read them; others don't.
    expect(ok(await careGroupConsentService.list(joiner.ctx)).count).toBe(1);
    expect(
      ok(
        await careGroupConsentService.list(s.admin.ctx, {
          filter: { groupId: { type: "eq", value: s.groupId } },
        }),
      ).count,
    ).toBe(1);
    expect(
      ok(
        await careGroupConsentService.list(s.caretaker.ctx, {
          filter: { groupId: { type: "eq", value: s.groupId } },
        }),
      ).count,
    ).toBe(0);
  });

  it("is idempotent", async () => {
    const s = await setup();
    const email = newAddress("again");
    const { token } = await invite(s.owner, s.groupId, email, "viewer");
    const joiner = await userWith(email);
    ok(await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true }));
    expect(
      ok(await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true })),
    ).toMatchObject({
      groupId: s.groupId,
      role: "viewer",
    });
    const consents = ok(
      await careGroupConsentModel.list({
        ...system,
        filter: { userId: { type: "eq", value: joiner.user.id } },
      }),
    );
    expect(consents.count).toBe(1);
  });

  it("refuses another address, a missing consent, and someone else after it's accepted", async () => {
    const s = await setup();
    const email = newAddress("right");
    const { token } = await invite(s.owner, s.groupId, email);
    const stranger = await userWith(newAddress("wrong"));
    expect(
      codeOf(await careGroupInviteService.accept(stranger.ctx, { token, consent: true, legal: true })),
    ).toBe("careGroupInviteService:wrongEmail");
    expect(await roleOf(s.groupId, stranger.user.id)).toBeNull();

    const joiner = await userWith(email);
    expect(codeOf(await careGroupInviteService.accept(joiner.ctx, { token, consent: false }))).toBe(
      "careGroupInviteService:noConsent",
    );
    expect(
      codeOf(await careGroupInviteService.accept(s.viewer.ctx, { token, consent: true, legal: true })),
    ).toBe("careGroupInviteService:wrongEmail");
    expect(
      codeOf(await careGroupInviteService.accept({ authUser: null }, { token, consent: true, legal: true })),
    ).toBe("permissions:unauthenticated");
  });

  it("accepts the address whatever its case or spaces", async () => {
    const s = await setup();
    const email = newAddress("case");
    const { token } = await invite(s.owner, s.groupId, `  ${email.toUpperCase()} `);
    const joiner = await userWith(email);
    expect(
      codeOf(await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true })),
    ).toBe("ok");
  });

  it("refuses expired, revoked and declined invites", async () => {
    const s = await setup();
    const expired = await invite(s.owner, s.groupId, newAddress("exp"));
    await getDb()
      .update(careGroupInviteSchema)
      .set({ expiresAt: new Date(Date.now() - 1000).toISOString() })
      .where(eq(careGroupInviteSchema.id, expired.invite.id));
    const expiredUser = await userWith(expired.invite.email!);
    expect(
      codeOf(
        await careGroupInviteService.accept(expiredUser.ctx, {
          token: expired.token,
          consent: true,
          legal: true,
        }),
      ),
    ).toBe("careGroupInviteService:unusable");

    const revoked = await invite(s.owner, s.groupId, newAddress("rev"));
    ok(await careGroupInviteService.revoke(s.admin.ctx, revoked.invite.id));
    const revokedUser = await userWith(revoked.invite.email!);
    expect(
      codeOf(
        await careGroupInviteService.accept(revokedUser.ctx, {
          token: revoked.token,
          consent: true,
          legal: true,
        }),
      ),
    ).toBe("careGroupInviteService:unusable");

    const declined = await invite(s.owner, s.groupId, newAddress("dec"));
    ok(await careGroupInviteService.decline(declined.token));
    const declinedUser = await userWith(declined.invite.email!);
    expect(
      codeOf(
        await careGroupInviteService.accept(declinedUser.ctx, {
          token: declined.token,
          consent: true,
          legal: true,
        }),
      ),
    ).toBe("careGroupInviteService:unusable");
    expect(await roleOf(s.groupId, declinedUser.user.id)).toBeNull();
  });

  it("lets an owner invite make an owner", async () => {
    const s = await setup();
    const email = newAddress("newowner");
    const { token } = await invite(s.owner, s.groupId, email, "owner");
    const joiner = await userWith(email);
    ok(await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true }));
    expect(await roleOf(s.groupId, joiner.user.id)).toBe("owner");
  });
});

describe("declining, resending, revoking and previewing", () => {
  it("declines once, by the link's holder", async () => {
    const s = await setup();
    const { token, invite: sent } = await invite(s.owner, s.groupId, newAddress("no"));
    expect(ok(await careGroupInviteService.decline(token))).toEqual({ groupId: s.groupId });
    expect(ok(await careGroupInviteModel.getById(sent.id, system))?.status).toBe("declined");
    expect(codeOf(await careGroupInviteService.decline("not-a-real-token-at-all"))).toBe(
      "careGroupInviteService:notFound",
    );
  });

  it("resend rotates the token: the old link stops working and the new one works", async () => {
    const s = await setup();
    const email = newAddress("resend");
    const first = await invite(s.owner, s.groupId, email);
    const { sent, mail } = recordingMailer();
    const again = ok(await careGroupInviteService.resend(s.admin.ctx, first.invite.id, { mail }));
    expect(again.token).not.toBe(first.token);
    expect(sent.map((m) => m.token)).toEqual([again.token]);
    expect(await careGroupInviteService.preview(first.token)).toBeNull();

    const joiner = await userWith(email);
    expect(
      codeOf(
        await careGroupInviteService.accept(joiner.ctx, { token: first.token, consent: true, legal: true }),
      ),
    ).toBe("careGroupInviteService:notFound");
    expect(
      codeOf(
        await careGroupInviteService.accept(joiner.ctx, { token: again.token, consent: true, legal: true }),
      ),
    ).toBe("ok");
  });

  it("resend is for managers, and owner invites for owners", async () => {
    const s = await setup();
    const owners = await invite(s.owner, s.groupId, newAddress("o"), "owner");
    expect(codeOf(await careGroupInviteService.resend(s.admin.ctx, owners.invite.id))).toBe(
      "careGroupInviteService:ownerOnly",
    );
    const plain = await invite(s.owner, s.groupId, newAddress("p"));
    expect(codeOf(await careGroupInviteService.resend(s.caretaker.ctx, plain.invite.id))).toBe(
      "careGroupInviteService:notFound",
    );
  });

  it("revoke stops the link at once", async () => {
    const s = await setup();
    const { token, invite: sent } = await invite(s.owner, s.groupId, newAddress("stop"));
    ok(await careGroupInviteService.revoke(s.owner.ctx, sent.id));
    expect(ok(await careGroupInviteService.preview(token))).toMatchObject({
      state: "revoked",
      groupName: null,
      invite: null,
    });
  });

  it("previews a usable invite with names, and an unusable one with its state only", async () => {
    const s = await setup();
    const { token } = await invite(s.owner, s.groupId, newAddress("peek"), "viewer");
    expect(ok(await careGroupInviteService.preview(token))).toMatchObject({
      state: "usable",
      groupName: "Edith Example",
      inviterName: "inv-owner",
      invite: { role: "viewer" },
    });
    ok(await careGroupInviteService.decline(token));
    expect(ok(await careGroupInviteService.preview(token))).toMatchObject({
      state: "declined",
      groupName: null,
    });
  });

  it("a ticket is only a usable email invite", async () => {
    const s = await setup();
    const { token, invite: sent } = await invite(s.owner, s.groupId, newAddress("ticket"));
    expect(ok(await careGroupInviteService.ticketFor(token))).toMatchObject({ id: sent.id });
    ok(await careGroupInviteService.revoke(s.owner.ctx, sent.id));
    expect(codeOf(await careGroupInviteService.ticketFor(token))).toBe("ticket:invalid");
    expect(codeOf(await careGroupInviteService.ticketFor("made-up-token-made-up"))).toBe("ticket:invalid");
  });
});

describe("taking a decline back", () => {
  const { undoDecline } = careGroupInviteService;
  const unusable = (state: string) => ({ code: "careGroupInviteService:unusable", meta: { state } });

  const rowOf = async (id: string) => {
    const [row] = await getDb().select().from(careGroupInviteSchema).where(eq(careGroupInviteSchema.id, id));
    if (!row) throw new Error("no invite");
    return row;
  };

  /** An admin's invite, declined. */
  const declined = async (label: string) => {
    const s = await setup();
    const email = newAddress(label);
    const made = await invite(s.admin, s.groupId, email);
    ok(await careGroupInviteService.decline(made.token));
    return { s, email, token: made.token, id: made.invite.id };
  };

  /** The undo is refused with `answer`, and the invite's row is as it was. */
  const refuses = async ({ token, id }: { token: string; id: string }, answer: object) => {
    const before = await rowOf(id);
    expect(await undoDecline(token)).toMatchObject(answer);
    expect(await rowOf(id)).toEqual(before);
  };

  it("leaves it waiting as it was sent, a second time too, and it can be accepted", async () => {
    const s = await setup();
    const email = newAddress("undo");
    const { token, invite: sent } = await invite(s.admin, s.groupId, email, "viewer");
    const asSent = await rowOf(sent.id);
    ok(await careGroupInviteService.decline(token));

    expect(ok(await undoDecline(token))).toEqual({ groupId: s.groupId });
    const undone = await rowOf(sent.id);
    expect(undone).toEqual({ ...asSent, updatedAt: undone.updatedAt, updatedBy: undone.updatedBy });
    expect(ok(await undoDecline(token))).toEqual({ groupId: s.groupId });
    expect(await rowOf(sent.id)).toEqual(undone);

    const joiner = await userWith(email);
    ok(await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true }));
    expect(await roleOf(s.groupId, joiner.user.id)).toBe("viewer");
  });

  it("refuses one that ran out", async () => {
    const d = await declined("undo-old");
    await getDb()
      .update(careGroupInviteSchema)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(careGroupInviteSchema.id, d.id));
    await refuses(d, unusable("expired"));
  });

  it("refuses one whose maker was removed, or no longer manages the group", async () => {
    const removed = await declined("undo-removed");
    ok(
      await careGroupMemberService.remove(
        removed.s.owner.ctx,
        await membershipId(removed.s, removed.s.admin),
      ),
    );
    await refuses(removed, unusable("revoked"));

    const demoted = await declined("undo-demoted");
    ok(
      await careGroupMemberService.updateRole(demoted.s.owner.ctx, {
        id: await membershipId(demoted.s, demoted.s.admin),
        role: "caretaker",
      }),
    );
    await refuses(demoted, unusable("revoked"));
  });

  it("refuses one the group has invited the address again since, withdrawn or not", async () => {
    const d = await declined("undo-newer");
    const newer = await invite(d.s.owner, d.s.groupId, d.email, "viewer");
    await refuses(d, unusable("revoked"));
    ok(await careGroupInviteService.revoke(d.s.owner.ctx, newer.invite.id));
    await refuses(d, unusable("revoked"));
  });

  it("takes no notice of a later invite to another address, or from another group", async () => {
    const d = await declined("undo-others");
    await invite(d.s.admin, d.s.groupId, newAddress("undo-else"));
    const other = await setup();
    await invite(other.owner, other.groupId, d.email);
    ok(await undoDecline(d.token));
    expect((await rowOf(d.id)).status).toBe("pending");
  });

  it("refuses while a new invite to the address is being sent, which is then the only one waiting", async () => {
    const d = await declined("undo-race");
    const { first, second } = await racing(
      (tx) =>
        careGroupInviteService.createEmail(
          { ...d.s.owner.ctx, tx },
          { groupId: d.s.groupId, email: d.email, role: "viewer", attested: true },
        ),
      () => undoDecline(d.token),
    );
    expect(second).toMatchObject(unusable("revoked"));
    const waiting = await getDb()
      .select({ id: careGroupInviteSchema.id })
      .from(careGroupInviteSchema)
      .where(and(eq(careGroupInviteSchema.email, d.email), eq(careGroupInviteSchema.status, "pending")));
    expect(waiting).toEqual([{ id: ok(first).invite.id }]);
  });

  it("refuses an accepted or withdrawn invite, a link and an unknown token", async () => {
    const s = await setup();
    const taken = await invite(s.owner, s.groupId, newAddress("undo-taken"));
    const joiner = await userWith(taken.invite.email!);
    ok(await careGroupInviteService.accept(joiner.ctx, { token: taken.token, consent: true, legal: true }));
    await refuses({ token: taken.token, id: taken.invite.id }, unusable("accepted"));

    const withdrawn = await invite(s.owner, s.groupId, newAddress("undo-withdrawn"));
    ok(await careGroupInviteService.revoke(s.owner.ctx, withdrawn.invite.id));
    await refuses({ token: withdrawn.token, id: withdrawn.invite.id }, unusable("revoked"));

    const link = ok(
      await careGroupInviteService.createLink(s.owner.ctx, { groupId: s.groupId, role: "viewer" }),
    );
    await refuses({ token: link.token, id: link.invite.id }, { code: "careGroupInviteService:wrongKind" });
    expect(codeOf(await undoDecline("not-a-real-token-at-all"))).toBe("careGroupInviteService:notFound");
  });
});

describe("asking again with a link (B-638)", () => {
  it("returns a waiting request to an account with no current legal acceptance, unasked", async () => {
    const s = await setup();
    const { token, invite: made } = ok(
      await careGroupInviteService.createLink(s.owner.ctx, { groupId: s.groupId, role: "viewer" }),
    );
    const asker = await createUser("inv-asker");
    const first = ok(await careGroupInviteService.accept(asker.ctx, { token, consent: true, legal: true }));
    if (first.status !== "requested") throw new Error("expected a join request");

    // The legal texts move on: the acceptance recorded with the request is no longer current.
    await getDb()
      .update(legalAcceptanceSchema)
      .set({ termsVersion: "2000-01-01" })
      .where(eq(legalAcceptanceSchema.userId, asker.user.id));
    expect(ok(await legalAcceptanceService.hasCurrent(asker.user.id))).toBe(false);

    const again = await careGroupInviteService.accept(asker.ctx, { token, consent: true });
    expect(codeOf(again)).toBe("ok");
    expect(ok(again)).toMatchObject({
      status: "requested",
      groupId: s.groupId,
      role: "viewer",
      requestId: first.requestId,
    });

    const requests = await getDb()
      .select()
      .from(careGroupJoinRequestSchema)
      .where(eq(careGroupJoinRequestSchema.userId, asker.user.id));
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ status: "pending", inviteId: made.id });
    const acceptances = await getDb()
      .select()
      .from(legalAcceptanceSchema)
      .where(eq(legalAcceptanceSchema.userId, asker.user.id));
    expect(acceptances).toHaveLength(1);
    expect(ok(await careGroupInviteModel.getById(made.id, system))).toMatchObject({ useCount: 1 });
  });
});

describe("while signup.emailInvites is off (B-106)", () => {
  /** Run `body` with email invites switched off, then put the settings back. */
  const withEmailInvitesOff = async (
    body: (staff: Awaited<ReturnType<typeof createUser>>) => Promise<void>,
  ) => {
    const staff = await createUser("inv-staff", "admin");
    ok(
      await appSettingService.setSetting(staff.ctx, {
        key: "signup.emailInvites",
        value: false,
        reason: "Abuse",
      }),
    );
    try {
      await body(staff);
    } finally {
      await getDb().delete(appSettingSchema);
      appSettingService.clearSettingsCache();
    }
  };

  /** Previewing, the sign-up ticket and accepting, as the invited address. */
  const useInvite = async (token: string, email: string) => {
    const preview = await careGroupInviteService.preview(token);
    const ticket = codeOf(await careGroupInviteService.ticketFor(token));
    const invitee = await userWith(email);
    const accepted = await careGroupInviteService.accept(invitee.ctx, { token, consent: true, legal: true });
    return { preview, ticket, accepted, invitee };
  };

  it("lets a staff owner invite to a group be previewed and accepted", async () => {
    const s = await setup();
    // Staff invite an owner only into an ownerless group: the owner goes first.
    ok(
      await careGroupMemberModel.remove({
        ...system,
        filter: { groupId: { type: "eq", value: s.groupId }, userId: { type: "eq", value: s.owner.user.id } },
      }),
    );
    await withEmailInvitesOff(async (staff) => {
      const { sent, mail } = recordingMailer();
      const email = newAddress("staff-owner");
      ok(
        await groupAdminService.inviteOwner(
          staff.ctx,
          { groupId: s.groupId, email, reason: "Owner left" },
          { mail },
        ),
      );
      const token = sent[0]?.token ?? "";

      const used = await useInvite(token, email);
      expect(used.preview).toMatchObject({ state: "usable", invite: { role: "owner" } });
      expect(used.ticket).toBe("ok");
      expect(used.accepted).toMatchObject({ status: "joined", groupId: s.groupId, role: "owner" });
      expect(await roleOf(s.groupId, used.invitee.user.id)).toBe("owner");
    });
  });

  it("lets the owner invite of a staff-made group be previewed and accepted", async () => {
    await withEmailInvitesOff(async (staff) => {
      const { sent, mail } = recordingMailer();
      const email = newAddress("staff-new");
      const made = ok(
        await staffGroupService.createWithOwnerInvite(
          staff.ctx,
          { groupName: "Switch-off group", recipientName: "Lou Example", ownerEmail: email, attested: true },
          { mail },
        ),
      );
      const token = sent[0]?.token ?? "";

      const used = await useInvite(token, email);
      expect(used.preview).toMatchObject({ state: "usable" });
      expect(used.ticket).toBe("ok");
      expect(used.accepted).toMatchObject({ status: "joined", groupId: made.groupId, role: "owner" });
    });
  });

  it("still refuses a member's email invite, an owner's owner invite included, at preview and accept", async () => {
    const s = await setup();
    const viewerEmail = newAddress("member-viewer");
    const ownerEmail = newAddress("member-owner");
    const viewerInvite = await invite(s.owner, s.groupId, viewerEmail, "viewer");
    const ownerInvite = await invite(s.owner, s.groupId, ownerEmail, "owner");
    await withEmailInvitesOff(async () => {
      for (const [made, email] of [
        [viewerInvite, viewerEmail],
        [ownerInvite, ownerEmail],
      ] as const) {
        const used = await useInvite(made.token, email);
        expect(used.preview).toMatchObject({ state: "unavailable", invite: null });
        expect(used.ticket).toBe("settings:signupClosed");
        expect(codeOf(used.accepted)).toBe("settings:signupClosed");
        expect(await roleOf(s.groupId, used.invitee.user.id)).toBeNull();
      }
    });
  });
});

// A manager's power ends with their role (B-327):
// leaving, removal and demotion revoke the invites and links they made, and
// accepting rechecks the maker's current role (staff's owner invites exempt).
describe("when the inviter's role ends", () => {
  const revokedAnswer = { code: "careGroupInviteService:unusable", meta: { state: "revoked" } };

  /** Accepting `token` as a new account with `email` (a link: any new account). */
  const acceptAs = async (token: string, email: string) => {
    const joiner = await userWith(email);
    const res = await careGroupInviteService.accept(joiner.ctx, { token, consent: true, legal: true });
    return { res, joiner };
  };

  const stateOf = async (id: string) => ok(await careGroupInviteModel.getById(id, system))?.status;

  it("stops a removed owner coming back through their own owner invite", async () => {
    const s = await setup();
    ok(
      await careGroupMemberService.updateRole(s.owner.ctx, {
        id: await membershipId(s, s.admin),
        role: "owner",
      }),
    );
    const alt = newAddress("own-alt");
    const made = await invite(s.admin, s.groupId, alt, "owner");
    ok(await careGroupMemberService.remove(s.owner.ctx, await membershipId(s, s.admin)));
    expect(await stateOf(made.invite.id)).toBe("revoked");

    const { res, joiner } = await acceptAs(made.token, alt);
    expect(res).toMatchObject(revokedAnswer);
    expect(await roleOf(s.groupId, joiner.user.id)).toBeNull();
  });

  it("stops a demoted admin's link and email invites, and leaves other managers' alone", async () => {
    const s = await setup();
    const link = ok(
      await careGroupInviteService.createLink(s.admin.ctx, { groupId: s.groupId, role: "viewer" }),
    );
    const email = await invite(s.admin, s.groupId, newAddress("adm-email"));
    const ownersLink = ok(
      await careGroupInviteService.createLink(s.owner.ctx, { groupId: s.groupId, role: "viewer" }),
    );
    ok(
      await careGroupMemberService.updateRole(s.owner.ctx, {
        id: await membershipId(s, s.admin),
        role: "caretaker",
      }),
    );
    expect(await stateOf(link.invite.id)).toBe("revoked");
    expect(await stateOf(email.invite.id)).toBe("revoked");
    expect(await stateOf(ownersLink.invite.id)).toBe("pending");

    const asker = await createUser("inv-link-asker");
    expect(
      await careGroupInviteService.accept(asker.ctx, { token: link.token, consent: true, legal: true }),
    ).toMatchObject(revokedAnswer);
    expect(ok(await careGroupInviteService.preview(link.token))).toMatchObject({ state: "revoked" });
  });

  it("takes only owner invites from an owner who becomes an admin", async () => {
    const s = await setup();
    ok(
      await careGroupMemberService.updateRole(s.owner.ctx, {
        id: await membershipId(s, s.admin),
        role: "owner",
      }),
    );
    const ownerInvite = await invite(s.admin, s.groupId, newAddress("own-inv"), "owner");
    const viewerInvite = await invite(s.admin, s.groupId, newAddress("view-inv"), "viewer");
    ok(
      await careGroupMemberService.updateRole(s.owner.ctx, {
        id: await membershipId(s, s.admin),
        role: "admin",
      }),
    );
    expect(await stateOf(ownerInvite.invite.id)).toBe("revoked");
    expect(await stateOf(viewerInvite.invite.id)).toBe("pending");
    expect(codeOf((await acceptAs(viewerInvite.token, viewerInvite.invite.email!)).res)).toBe("ok");
  });

  it("refuses an invite whose maker left without the service, as a revoked one", async () => {
    const s = await setup();
    const address = newAddress("orphan");
    const made = await invite(s.admin, s.groupId, address);
    const link = ok(
      await careGroupInviteService.createLink(s.admin.ctx, { groupId: s.groupId, role: "viewer" }),
    );
    // As one waiting today: the membership gone, the invites still pending.
    await getDb()
      .delete(careGroupMemberSchema)
      .where(eq(careGroupMemberSchema.id, await membershipId(s, s.admin)));
    expect(await stateOf(made.invite.id)).toBe("pending");

    expect(ok(await careGroupInviteService.preview(made.token))).toMatchObject({
      state: "revoked",
      invite: null,
    });
    expect(codeOf(await careGroupInviteService.ticketFor(made.token))).toBe("ticket:invalid");
    const { res, joiner } = await acceptAs(made.token, address);
    expect(res).toMatchObject(revokedAnswer);
    expect(await roleOf(s.groupId, joiner.user.id)).toBeNull();

    const asker = await createUser("inv-orphan-asker");
    expect(
      await careGroupInviteService.accept(asker.ctx, { token: link.token, consent: true, legal: true }),
    ).toMatchObject(revokedAnswer);
  });

  it("refuses an owner invite whose maker is now an admin, set without the service", async () => {
    const s = await setup();
    ok(
      await careGroupMemberService.updateRole(s.owner.ctx, {
        id: await membershipId(s, s.admin),
        role: "owner",
      }),
    );
    const address = newAddress("demoted-owner");
    const made = await invite(s.admin, s.groupId, address, "owner");
    await getDb()
      .update(careGroupMemberSchema)
      .set({ role: "admin" })
      .where(eq(careGroupMemberSchema.id, await membershipId(s, s.admin)));
    expect((await acceptAs(made.token, address)).res).toMatchObject(revokedAnswer);
  });

  it("still lets a staff owner invite be accepted: the system made it", async () => {
    const staff = await createUser("inv-staff-owner", "admin");
    const { sent, mail } = recordingMailer();
    const email = newAddress("staff-made");
    const made = ok(
      await staffGroupService.createWithOwnerInvite(
        staff.ctx,
        { groupName: "Staff-made group", recipientName: "Lou Example", ownerEmail: email, attested: true },
        { mail },
      ),
    );
    const { res, joiner } = await acceptAs(sent[0]?.token ?? "", email);
    expect(ok(res)).toMatchObject({ status: "joined", groupId: made.groupId, role: "owner" });
    expect(await roleOf(made.groupId, joiner.user.id)).toBe("owner");
  });
});

// Staff never see care data, so a staff owner invite is never a staff account's: refused when it's sent, and again
// when it's accepted, for someone made staff (or whose account was made) since.
describe("a staff owner invite and staff accounts", () => {
  const STAFF_OWNER = "careGroupInviteService:staffOwner";

  const ownerless = async () => {
    const s = await setup();
    ok(
      await careGroupMemberModel.remove({
        ...system,
        filter: { groupId: { type: "eq", value: s.groupId }, userId: { type: "eq", value: s.owner.user.id } },
      }),
    );
    return s;
  };

  const invitesOf = (groupId: string) =>
    getDb()
      .select()
      .from(careGroupInviteSchema)
      .where(eq(careGroupInviteSchema.groupId, groupId))
      .orderBy(careGroupInviteSchema.id);

  const auditOf = (groupId: string) =>
    getDb().select().from(adminAuditLogSchema).where(eq(adminAuditLogSchema.targetGroupId, groupId));

  const makeStaff = (userId: string, role: "admin" | "support") =>
    getDb().update(userSchema).set({ role }).where(eq(userSchema.id, userId));

  const inviteOwnerOf = async (groupId: string, email: string) => {
    const admin = await createUser("so-admin", "admin");
    const { sent, mail } = recordingMailer();
    const res = await groupAdminService.inviteOwner(
      admin.ctx,
      { groupId, email, reason: "Owner left" },
      { mail },
    );
    return { res, sent, token: sent[0]?.token ?? "" };
  };

  const accept = (ctx: Parameters<typeof careGroupInviteService.accept>[0], token: string) =>
    careGroupInviteService.accept(ctx, { token, consent: true, legal: true });

  /** A staff owner invite to a member account, in an ownerless group. */
  const invitedMember = async () => {
    const s = await ownerless();
    const invitee = await createUser("so-invitee");
    const { res, token } = await inviteOwnerOf(s.groupId, invitee.user.email);
    return { ...s, invitee, token, inviteId: ok(res).inviteId };
  };

  it.each(["admin", "support"] as const)(
    "never makes an owner of the acting admin, nor of another %s account",
    async (role) => {
      const s = await ownerless();
      const admin = await createUser("so-acting", "admin");
      const other = await createUser("so-other", role);
      for (const who of [admin, other]) {
        const { sent, mail } = recordingMailer();
        const res = await groupAdminService.inviteOwner(
          admin.ctx,
          { groupId: s.groupId, email: who.user.email, reason: "Owner left" },
          { mail },
        );
        if (sent[0]) await accept(who.ctx, sent[0].token);
        expect(await roleOf(s.groupId, who.user.id)).toBeNull();
        expect(res).toMatchObject({
          code: STAFF_OWNER,
          meta: { issues: [{ path: "email", message: "Staff accounts can't be invited as owners" }] },
        });
        expect(sent).toEqual([]);
      }
      expect(await invitesOf(s.groupId)).toEqual([]);
      expect(await auditOf(s.groupId)).toEqual([]);
    },
  );

  it("refuses a disabled staff account, and an address typed another way for the same inbox", async () => {
    const s = await ownerless();
    const disabled = await createUser("so-disabled", "support");
    await getDb()
      .update(userSchema)
      .set({ disabledAt: new Date().toISOString() })
      .where(eq(userSchema.id, disabled.user.id));
    const { email } = disabled.user;
    for (const typed of [email, `  ${email.toUpperCase()} `, email.replace("@", "+family@")]) {
      const { res, sent } = await inviteOwnerOf(s.groupId, typed);
      expect(codeOf(res)).toBe(STAFF_OWNER);
      expect(sent).toEqual([]);
    }
    expect(await invitesOf(s.groupId)).toEqual([]);
  });

  it("leaves an expired invite to the address as it was when a new one is refused", async () => {
    const s = await invitedMember();
    const expiresAt = new Date(Date.now() - 60_000).toISOString();
    await getDb()
      .update(careGroupInviteSchema)
      .set({ expiresAt })
      .where(eq(careGroupInviteSchema.id, s.inviteId));
    await makeStaff(s.invitee.user.id, "support");
    const before = await invitesOf(s.groupId);
    expect(codeOf((await inviteOwnerOf(s.groupId, s.invitee.user.email)).res)).toBe(STAFF_OWNER);
    expect(await invitesOf(s.groupId)).toEqual(before);
  });

  it("refuses a staff-made group whose owner would be a staff account, making no group", async () => {
    const support = await createUser("so-support", "support");
    const admin = await createUser("so-admin", "admin");
    for (const who of [support, admin]) {
      const { sent, mail } = recordingMailer();
      const res = await staffGroupService.createWithOwnerInvite(
        support.ctx,
        { groupName: "Own group", recipientName: "Lou Example", ownerEmail: who.user.email, attested: true },
        { mail },
      );
      expect(codeOf(res)).toBe(STAFF_OWNER);
      expect(res).toMatchObject({ meta: { issues: [{ path: "ownerEmail" }] } });
      expect(sent).toEqual([]);
    }
    const groups = await getDb()
      .select()
      .from(careGroupSchema)
      .where(eq(careGroupSchema.createdBy, support.user.id));
    expect(groups).toEqual([]);
    const recorded = await getDb()
      .select()
      .from(adminAuditLogSchema)
      .where(eq(adminAuditLogSchema.actorId, support.user.id));
    expect(recorded).toEqual([]);
  });

  it("still invites an ordinary account, which joins as the owner", async () => {
    const s = await invitedMember();
    expect(await accept(s.invitee.ctx, s.token)).toMatchObject({ status: "joined", role: "owner" });
    expect(await roleOf(s.groupId, s.invitee.user.id)).toBe("owner");
  });

  it.each(["admin", "support"] as const)(
    "refuses someone made %s since it was sent, leaving the invite as it was",
    async (role) => {
      const s = await invitedMember();
      await makeStaff(s.invitee.user.id, role);
      const before = await invitesOf(s.groupId);
      // The session may still say member: the account's row decides.
      expect(codeOf(await accept(s.invitee.ctx, s.token))).toBe(STAFF_OWNER);
      expect(await roleOf(s.groupId, s.invitee.user.id)).toBeNull();
      expect(await invitesOf(s.groupId)).toEqual(before);
      const agreed = await getDb()
        .select()
        .from(legalAcceptanceSchema)
        .where(eq(legalAcceptanceSchema.userId, s.invitee.user.id));
      expect(agreed).toEqual([]);

      // Their staff role taken away, it works again.
      await getDb().update(userSchema).set({ role: "member" }).where(eq(userSchema.id, s.invitee.user.id));
      expect(await accept(s.invitee.ctx, s.token)).toMatchObject({ status: "joined", role: "owner" });
    },
  );

  it("refuses the owner invite of a staff-made group to someone made staff since", async () => {
    const support = await createUser("so-support", "support");
    const invitee = await createUser("so-new-owner");
    const { sent, mail } = recordingMailer();
    const made = ok(
      await staffGroupService.createWithOwnerInvite(
        support.ctx,
        {
          groupName: "Staff-made group",
          recipientName: "Lou Example",
          ownerEmail: invitee.user.email,
          attested: true,
        },
        { mail },
      ),
    );
    await makeStaff(invitee.user.id, "support");
    expect(codeOf(await accept(invitee.ctx, sent[0]?.token ?? ""))).toBe(STAFF_OWNER);
    expect(await roleOf(made.groupId, invitee.user.id)).toBeNull();
  });

  it("refuses an account made from its ticket and made staff before it accepted", async () => {
    const s = await ownerless();
    const email = newAddress("so-ticket");
    const { token } = await inviteOwnerOf(s.groupId, email);
    expect(codeOf(await careGroupInviteService.ticketFor(token))).toBe("ok");
    const { user, ctx } = await userWith(email);
    await makeStaff(user.id, "support");
    expect(codeOf(await accept(ctx, token))).toBe(STAFF_OWNER);
    expect(await roleOf(s.groupId, user.id)).toBeNull();
  });

  it("refuses it sent again by the group's next owner too", async () => {
    const s = await invitedMember();
    ok(
      await careGroupMemberService.updateRole(system, {
        id: await membershipId(s, s.admin),
        role: "owner",
      }),
    );
    await makeStaff(s.invitee.user.id, "support");
    const again = ok(await careGroupInviteService.resend(s.admin.ctx, s.inviteId));
    expect(codeOf(await accept(s.invitee.ctx, again.token))).toBe(STAFF_OWNER);
    expect(await roleOf(s.groupId, s.invitee.user.id)).toBeNull();
  });

  it("answers someone already in the group as before, though they're staff now", async () => {
    const accepted = await invitedMember();
    const first = ok(await accept(accepted.invitee.ctx, accepted.token));
    await makeStaff(accepted.invitee.user.id, "support");
    expect(await accept(accepted.invitee.ctx, accepted.token)).toEqual(first);

    // Joined as a viewer some other way: accepting gives no new role.
    const s = await invitedMember();
    ok(
      await careGroupMemberService.create(system, {
        groupId: s.groupId,
        userId: s.invitee.user.id,
        role: "viewer",
      }),
    );
    await makeStaff(s.invitee.user.id, "support");
    expect(await accept(s.invitee.ctx, s.token)).toMatchObject({ status: "joined", role: "viewer" });
    expect(await roleOf(s.groupId, s.invitee.user.id)).toBe("viewer");
  });

  it("leaves a member's own owner invite to a staff account alone", async () => {
    const s = await setup();
    const friend = await createUser("so-friend", "support");
    const made = await invite(s.owner, s.groupId, friend.user.email, "owner");
    expect(await accept(friend.ctx, made.token)).toMatchObject({ status: "joined", role: "owner" });
  });
});

describe("an email invite made for a saved person", () => {
  const forContact = async () => {
    const s = await setup();
    const save = async (type: "friend" | "practice" = "friend") =>
      ok(await providerService.create(system, { groupId: s.groupId, type, name: "Dee W." }))!.id;
    const send = (contactId: string, email = newAddress("dee")) =>
      careGroupInviteService.createEmail(s.admin.ctx, {
        groupId: s.groupId,
        email,
        role: "viewer",
        attested: true,
        contactId,
      });
    const accept = async (sent: { token: string; invite: { email: string | null } }) => {
      const joiner = await userWith(sent.invite.email!);
      ok(await careGroupInviteService.accept(joiner.ctx, { token: sent.token, consent: true, legal: true }));
      return joiner.user.id;
    };
    const memberOf = async (contactId: string) =>
      ok(await providerService.getById(s.admin.ctx, contactId))?.memberUserId;
    const waiting = async (contactId: string) =>
      ok(await careGroupInviteService.waitingForContact(s.admin.ctx, { groupId: s.groupId, contactId }))?.id;
    return { ...s, save, send, accept, memberOf, waiting };
  };

  it("links them as they accept, and is refused for a place and for a member", async () => {
    const s = await forContact();
    const dee = await s.save();
    const sent = ok(await s.send(dee));
    expect(await s.waiting(dee)).toBe(sent.invite.id);
    const joiner = await s.accept(sent);
    expect(await s.memberOf(dee)).toBe(joiner);
    expect(await s.waiting(dee)).toBeUndefined();

    expect(codeOf(await s.send(dee))).toBe("contactMemberService:alreadyMember");
    expect(codeOf(await s.send(await s.save("practice")))).toBe("contactMemberService:notInvitable");
    expect(codeOf(await s.send(randomUUID()))).toBe("contactMemberService:contactNotFound");
  });

  it("still lets them join when the contact was deleted or linked meanwhile", async () => {
    const s = await forContact();
    const [gone, taken] = [await s.save(), await s.save()];
    const first = ok(await s.send(gone));
    const second = ok(await s.send(taken));
    ok(await providerService.remove(s.owner.ctx, gone));
    ok(
      await contactMemberService.link(s.owner.ctx, {
        groupId: s.groupId,
        contactId: taken,
        userId: s.viewer.user.id,
      }),
    );
    expect(await roleOf(s.groupId, await s.accept(first))).toBe("viewer");
    expect(await roleOf(s.groupId, await s.accept(second))).toBe("viewer");
    expect(await s.memberOf(taken)).toBe(s.viewer.user.id);
  });

  it("is replaced by the next one, link or email, which a declined one can't come back over", async () => {
    const s = await forContact();
    const dee = await s.save();
    const first = ok(await s.send(dee));
    // The same address again: the waiting one is theirs, so it's replaced, not refused.
    const second = ok(await s.send(dee, first.invite.email!));
    expect(ok(await careGroupInviteService.preview(first.token))?.state).toBe("revoked");
    ok(await careGroupInviteService.decline(second.token));
    const link = ok(
      await careGroupInviteService.createLink(s.admin.ctx, {
        groupId: s.groupId,
        role: "viewer",
        contactId: dee,
      }),
    );
    expect(codeOf(await careGroupInviteService.undoDecline(second.token))).toBe(
      "careGroupInviteService:unusable",
    );
    expect(await s.waiting(dee)).toBe(link.invite.id);
    ok(await s.send(dee));
    expect(ok(await careGroupInviteService.preview(link.token))?.state).toBe("revoked");
  });
});
