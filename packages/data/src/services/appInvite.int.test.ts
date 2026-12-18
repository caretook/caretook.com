import type { AppClientIssuer } from "./registeredAppService";
import type { AppInviteEmail, AppInviteMailer } from "./appInviteService";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { createUser, ok, system } from "../../test/fixtures";
import { racing } from "../../test/racing";
import { getDb, withTransaction } from "../db";
import { appInviteDaySchema, appInviteSchema, appSettingSchema, oauthClientSchema } from "../db/schema";
import { isError, newError } from "../errors";
import * as accountDeletionService from "./accountDeletionService";
import * as appInviteService from "./appInviteService";
import * as appSettingService from "./appSettingService";
import * as registeredAppService from "./registeredAppService";
import * as userService from "./userService";

// Invites by email to a Caretook account in an app's name: what the record
// keeps, who may send, the daily limit, the switch and the one accept step.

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

/** A mailer that keeps what it was asked to send. */
const recorder = () => {
  const sent: AppInviteEmail[] = [];
  const mail: AppInviteMailer = (email) => {
    sent.push(email);
    return Promise.resolve({ id: randomUUID() });
  };
  return { sent, mail };
};

const address = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

const userWith = async (email: string) => {
  const user = ok(await userService.create(system, { email, name: "Invitee" }));
  if (!user) throw new Error("user not readable");
  return user;
};

const rowOf = async (id: string) => {
  const [row] = await getDb().select().from(appInviteSchema).where(eq(appInviteSchema.id, id));
  return row;
};

/** Today's count for the app, as the limit reads it. */
const today = sql`(now() AT TIME ZONE 'UTC')::date`;
const countOf = async (appId: string) => {
  const [row] = await getDb()
    .select({ count: appInviteDaySchema.count })
    .from(appInviteDaySchema)
    .where(and(eq(appInviteDaySchema.appId, appId), eq(appInviteDaySchema.day, today)));
  return row?.count ?? 0;
};
const setCount = (appId: string, count: number) =>
  getDb()
    .insert(appInviteDaySchema)
    .values({ appId, day: today, count })
    .onConflictDoUpdate({ target: [appInviteDaySchema.appId, appInviteDaySchema.day], set: { count } });

describe("appInviteService", () => {
  let staff: Awaited<ReturnType<typeof createUser>>;
  let admin: Awaited<ReturnType<typeof createUser>>;
  let outsider: Awaited<ReturnType<typeof createUser>>;

  beforeAll(async () => {
    [staff, admin, outsider] = await Promise.all([
      createUser("invite-staff", "admin"),
      createUser("harbor-admin"),
      createUser("harbor-outsider"),
    ]);
  });

  afterEach(async () => {
    await getDb().delete(appSettingSchema);
    appSettingService.clearSettingsCache();
  });

  /** A new app, with `admin` as its one admin. */
  const newApp = async () => {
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
    ok(await registeredAppService.setAdmins(staff.ctx, app.id, { emails: [admin.user.email], reason: "r" }));
    return app;
  };

  const sendOne = async (slug: string, email = address("invitee"), mail = recorder().mail) =>
    ok(await appInviteService.sendAsAdmin(admin.ctx, { slug, email }, { mail }));

  const switchOff = async () => {
    ok(
      await appSettingService.setSetting(staff.ctx, {
        key: "signup.appInvites",
        value: false,
        reason: "Abuse",
      }),
    );
  };

  it("records a sent invite with the token's hash, never the token, and mails the link", async () => {
    const app = await newApp();
    const { sent, mail } = recorder();
    const email = address("Invitee");
    const made = await sendOne(app.slug, ` ${email.toUpperCase()} `, mail);

    const row = await rowOf(made.invite.id);
    expect(row).toMatchObject({ email: email.toLowerCase(), status: "pending", sentBy: admin.user.id });
    expect(row?.tokenHash).not.toBe(made.token);
    expect(JSON.stringify(row)).not.toContain(made.token);
    expect(JSON.stringify(made.invite)).not.toContain(row?.tokenHash);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ token: made.token, app: { id: app.id }, senderName: "harbor-admin" });
    expect(await countOf(app.id)).toBe(1);
  });

  it("answers someone who isn't the app's admin as it answers an unknown app", async () => {
    const app = await newApp();
    const made = await sendOne(app.slug);
    const asOutsider = [
      await appInviteService.sendAsAdmin(outsider.ctx, { slug: app.slug, email: address("x") }),
      await appInviteService.resendAsAdmin(outsider.ctx, { slug: app.slug, inviteId: made.invite.id }),
      await appInviteService.cancelAsAdmin(outsider.ctx, { slug: app.slug, inviteId: made.invite.id }),
      await appInviteService.listForAdmin(outsider.ctx, { slug: app.slug }),
    ].map(codeOf);
    const unknown = codeOf(await appInviteService.listForAdmin(admin.ctx, { slug: "no-such-app" }));
    expect(unknown).toBe("registeredAppService:notFound");
    expect(asOutsider).toEqual(Array(4).fill(unknown));
    expect((await rowOf(made.invite.id))?.status).toBe("pending");
  });

  it("refuses a second invite to a waiting address and replaces an expired one", async () => {
    const app = await newApp();
    const email = address("twice");
    const first = await sendOne(app.slug, email);
    const again = await appInviteService.sendAsAdmin(admin.ctx, { slug: app.slug, email });
    expect(codeOf(again)).toBe("appInviteService:alreadyInvited");
    expect(await countOf(app.id)).toBe(1);

    await getDb()
      .update(appInviteSchema)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(appInviteSchema.id, first.invite.id));
    const second = await sendOne(app.slug, email);
    expect((await rowOf(first.invite.id))?.status).toBe("revoked");
    expect((await rowOf(second.invite.id))?.status).toBe("pending");
  });

  it("ends the old link on resend and any link on cancel", async () => {
    const app = await newApp();
    const made = await sendOne(app.slug);
    const resent = ok(
      await appInviteService.resendAsAdmin(admin.ctx, { slug: app.slug, inviteId: made.invite.id }),
    );
    expect(await appInviteService.preview(made.token)).toBeNull();
    expect(ok(await appInviteService.preview(resent.token))?.state).toBe("usable");
    expect(await countOf(app.id)).toBe(2);

    ok(await appInviteService.cancelAsAdmin(admin.ctx, { slug: app.slug, inviteId: made.invite.id }));
    expect(codeOf(await appInviteService.ticketFor(resent.token))).toBe("ticket:invalid");
    const listed = ok(await appInviteService.listForAdmin(admin.ctx, { slug: app.slug }));
    expect(listed.invites.map((i) => [i.id, i.state])).toEqual([[made.invite.id, "revoked"]]);
  });

  it("refuses send and resend past the daily limit, and a refused send counts nothing", async () => {
    const app = await newApp();
    const made = await sendOne(app.slug);
    await setCount(app.id, appInviteService.APP_INVITES_PER_DAY);
    const send = await appInviteService.sendAsAdmin(admin.ctx, { slug: app.slug, email: address("late") });
    const resend = await appInviteService.resendAsAdmin(admin.ctx, {
      slug: app.slug,
      inviteId: made.invite.id,
    });
    expect([codeOf(send), codeOf(resend)]).toEqual([
      "appInviteService:dailyLimit",
      "appInviteService:dailyLimit",
    ]);

    // A send whose mail fails leaves no invite and no count.
    await setCount(app.id, 5);
    const email = address("unmailed");
    const failing: AppInviteMailer = () => Promise.resolve(newError({ code: "appInviteService:query" }));
    const refused = await appInviteService.sendAsAdmin(
      admin.ctx,
      { slug: app.slug, email },
      { mail: failing },
    );
    expect(codeOf(refused)).toBe("appInviteService:query");
    expect(await countOf(app.id)).toBe(5);
    const rows = await getDb().select().from(appInviteSchema).where(eq(appInviteSchema.email, email));
    expect(rows).toEqual([]);
  });

  it("lets only one of two sends at once take the day's last invite", async () => {
    const app = await newApp();
    await setCount(app.id, appInviteService.APP_INVITES_PER_DAY - 1);
    const { first, second } = await racing(
      (tx) => appInviteService.send(tx, { appId: app.id, email: address("a"), sentBy: admin.user.id }),
      () =>
        withTransaction((tx) =>
          appInviteService.send(tx, { appId: app.id, email: address("b"), sentBy: admin.user.id }),
        ),
    );
    expect([codeOf(first), codeOf(second)]).toEqual([null, "appInviteService:dailyLimit"]);
    expect(await countOf(app.id)).toBe(appInviteService.APP_INVITES_PER_DAY);
  });

  it("with the switch off refuses send, resend and the ticket, but still lists and cancels", async () => {
    const app = await newApp();
    const made = await sendOne(app.slug);
    await switchOff();
    const refused = [
      await appInviteService.sendAsAdmin(admin.ctx, { slug: app.slug, email: address("off") }),
      await appInviteService.sendAsAdmin(admin.ctx, { slug: app.slug, email: made.invite.email }),
      await appInviteService.resendAsAdmin(admin.ctx, { slug: app.slug, inviteId: made.invite.id }),
      await appInviteService.ticketFor(made.token),
    ].map(codeOf);
    expect(refused).toEqual([
      "settings:signupClosed",
      "settings:signupClosed",
      "settings:signupClosed",
      "ticket:invalid",
    ]);
    expect(ok(await appInviteService.preview(made.token))).toMatchObject({
      state: "unavailable",
      email: null,
    });
    ok(await appInviteService.listForAdmin(admin.ctx, { slug: app.slug }));
    ok(await appInviteService.cancelAsAdmin(admin.ctx, { slug: app.slug, inviteId: made.invite.id }));
  });

  it("makes a turned-off app's invite unusable", async () => {
    const app = await newApp();
    const email = address("paused");
    const made = await sendOne(app.slug, email);
    const invitee = await userWith(email);
    ok(await registeredAppService.disable(staff.ctx, app.id, { reason: "Paused" }, issuer));
    expect(codeOf(await appInviteService.ticketFor(made.token))).toBe("ticket:invalid");
    const accepted = await withTransaction((tx) =>
      appInviteService.accept(tx, { token: made.token, userId: invitee.id }),
    );
    expect(codeOf(accepted)).toBe("appInviteService:unusable");
    expect(ok(await appInviteService.preview(made.token))).toMatchObject({ state: "unavailable", app: null });
  });

  it("accepts only for the invite's address, answers the same person twice alike, and refuses anyone else", async () => {
    const app = await newApp();
    const email = address("Accepter");
    const made = await sendOne(app.slug, email);
    const other = await userWith(address("other"));
    const wrong = await withTransaction((tx) =>
      appInviteService.accept(tx, { token: made.token, userId: other.id }),
    );
    expect(codeOf(wrong)).toBe("appInviteService:wrongEmail");

    const invitee = await userWith(email.toUpperCase());
    const once = ok(
      await withTransaction((tx) => appInviteService.accept(tx, { token: made.token, userId: invitee.id })),
    );
    const answered = (await rowOf(made.invite.id))?.respondedAt;
    const twice = ok(
      await withTransaction((tx) => appInviteService.accept(tx, { token: made.token, userId: invitee.id })),
    );
    expect(twice).toEqual(once);
    expect(await rowOf(made.invite.id)).toMatchObject({
      status: "accepted",
      acceptedBy: invitee.id,
      respondedAt: answered,
    });
  });

  it("marks an invite accepted once when two accepts run at once", async () => {
    const app = await newApp();
    const email = address("racer");
    const made = await sendOne(app.slug, email);
    const invitee = await userWith(email);
    const accept = (tx: Parameters<typeof appInviteService.accept>[0]) =>
      appInviteService.accept(tx, { token: made.token, userId: invitee.id });
    let firstWrote: string | null | undefined;
    const { first, second } = await racing(
      async (tx) => {
        const res = await accept(tx);
        const [mine] = await tx
          .select({ at: appInviteSchema.respondedAt })
          .from(appInviteSchema)
          .where(eq(appInviteSchema.id, made.invite.id));
        firstWrote = mine?.at;
        return res;
      },
      () => withTransaction(accept),
    );
    expect(ok(second)).toEqual(ok(first));
    // Written once, by the first: a second write would leave its own answer time.
    expect(firstWrote).toBeTruthy();
    expect((await rowOf(made.invite.id))?.respondedAt).toBe(firstWrote);
  });

  it("previews a usable invite with its address, sender and app, and an unusable one naming nobody", async () => {
    const app = await newApp();
    const made = await sendOne(app.slug);
    expect(ok(await appInviteService.preview(made.token))).toMatchObject({
      state: "usable",
      email: made.invite.email,
      senderName: "harbor-admin",
      app: { id: app.id, name: "Harbor Notes" },
    });
    ok(await appInviteService.cancelAsAdmin(admin.ctx, { slug: app.slug, inviteId: made.invite.id }));
    expect(ok(await appInviteService.preview(made.token))).toEqual({
      state: "revoked",
      email: null,
      senderName: null,
      app: null,
      group: null,
    });
  });

  it("deletes the invites sent to a deleted account's inbox and blanks it as the sender", async () => {
    const app = await newApp();
    const sender = await createUser("leaving-admin");
    ok(
      await registeredAppService.setAdmins(staff.ctx, app.id, {
        emails: [admin.user.email, sender.user.email],
        reason: "r",
      }),
    );
    const theirs = address("leaving");
    const leaving = await userWith(theirs);
    const toThem = await sendOne(app.slug, theirs.replace("@", "+app@"));
    const fromSender = ok(
      await appInviteService.sendAsAdmin(sender.ctx, { slug: app.slug, email: address("kept") }),
    );

    for (const userId of [leaving.id, sender.user.id])
      ok(
        await withTransaction((tx) => accountDeletionService.deleteAccount(tx, { userId, actorId: userId })),
      );

    expect(await rowOf(toThem.invite.id)).toBeUndefined();
    expect(await rowOf(fromSender.invite.id)).toMatchObject({ sentBy: null, status: "pending" });
  });
});
