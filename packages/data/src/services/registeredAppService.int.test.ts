import type { AppClientIssuer } from "./registeredAppService";

import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createUser, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { adminAuditLogSchema, oauthClientSchema, oauthConsentSchema } from "../db/schema";
import { isError, newError } from "../errors";
import * as adminAuditService from "./adminAuditService";
import * as registeredAppService from "./registeredAppService";
import * as retentionService from "./retentionService";

// The real audit log, whose write a test can make fail once.
vi.mock(import("./adminAuditService"), async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, record: vi.fn(real.record) };
});

// Apps that sign people in with their Caretook account: the record staff
// keep, its admins, and the terms people accept. The OAuth client is the
// sign-in server's; a fake issuer stands in for it here, writing the client
// row the app's foreign key needs.

/** When the test's clients and consents are dated: rows are dated from it, never from the wall clock. */
const CREATED = new Date("2026-01-15T12:00:00Z");

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const fakeIssuer = () => {
  const calls = {
    issue: 0,
    rotate: 0,
    setDisabled: [] as boolean[],
    update: [] as Parameters<AppClientIssuer["update"]>[1][],
  };
  const issuer: AppClientIssuer = {
    issue: async ({ name, homeUrl, redirectUris }) => {
      calls.issue++;
      const clientId = `app-${randomUUID()}`;
      await getDb()
        .insert(oauthClientSchema)
        .values({
          clientId,
          name,
          uri: homeUrl,
          redirectUris,
          scopes: ["openid", "profile", "email"],
          createdAt: CREATED,
        });
      return { clientId, clientSecret: `secret-${randomUUID()}` };
    },
    rotate: () => {
      calls.rotate++;
      return Promise.resolve({ clientSecret: `secret-${randomUUID()}` });
    },
    setDisabled: (_clientId, disabled) => {
      calls.setDisabled.push(disabled);
      return Promise.resolve(null);
    },
    update: async (clientId, change) => {
      calls.update.push(change);
      await getDb()
        .update(oauthClientSchema)
        .set({ name: change.name, uri: change.homeUrl, redirectUris: change.redirectUris })
        .where(eq(oauthClientSchema.clientId, clientId));
      return null;
    },
  };
  return { issuer, calls };
};

/** As `fakeIssuer`, but every change writes the client row on its own connection, as the sign-in server does. */
const clientIssuer = () => {
  const { issuer, calls } = fakeIssuer();
  const write = (clientId: string, set: Partial<typeof oauthClientSchema.$inferInsert>) =>
    getDb().update(oauthClientSchema).set(set).where(eq(oauthClientSchema.clientId, clientId));
  return {
    calls,
    issuer: {
      ...issuer,
      rotate: async (clientId) => {
        const clientSecret = `secret-${randomUUID()}`;
        await write(clientId, { clientSecret });
        return { clientSecret };
      },
      setDisabled: async (clientId, disabled) => {
        await write(clientId, { disabled });
        return null;
      },
    } satisfies AppClientIssuer,
  };
};

const clientRow = async (clientId: string) =>
  (
    await getDb()
      .select({
        clientSecret: oauthClientSchema.clientSecret,
        name: oauthClientSchema.name,
        uri: oauthClientSchema.uri,
        disabled: oauthClientSchema.disabled,
        redirectUris: oauthClientSchema.redirectUris,
      })
      .from(oauthClientSchema)
      .where(eq(oauthClientSchema.clientId, clientId))
  )[0];

const appInput = (slug = `harbor-notes-${randomUUID().slice(0, 8)}`) => ({
  slug,
  name: "Harbor Notes",
  homeUrl: "https://harbor.example.com",
  termsUrl: "https://harbor.example.com/terms",
  privacyUrl: "https://harbor.example.com/privacy",
  redirectUris: ["https://harbor.example.com/auth/callback"],
  reason: "Registering a test app",
});

/** The audit entries about `appId`, oldest first. */
const auditOf = (appId: string) =>
  getDb()
    .select({ action: adminAuditLogSchema.action, reason: adminAuditLogSchema.reason })
    .from(adminAuditLogSchema)
    .where(sql`${adminAuditLogSchema.changes} -> 'appId' ->> 1 = ${appId}`)
    .orderBy(adminAuditLogSchema.createdAt);

const consentRows = (clientId: string) =>
  getDb().select().from(oauthConsentSchema).where(eq(oauthConsentSchema.clientId, clientId));

describe("registeredAppService", () => {
  let admin: Awaited<ReturnType<typeof createUser>>;
  let support: Awaited<ReturnType<typeof createUser>>;
  let member: Awaited<ReturnType<typeof createUser>>;

  beforeAll(async () => {
    [admin, support, member] = await Promise.all([
      createUser("app-admin-staff", "admin"),
      createUser("app-support-staff", "support"),
      createUser("app-member"),
    ]);
  });

  const register = async (issuer = fakeIssuer().issuer, input = appInput()) =>
    ok(await registeredAppService.create(admin.ctx, input, issuer));

  it("creates the app, calls the issuer once and returns the secret once", async () => {
    const { issuer, calls } = fakeIssuer();
    const created = await register(issuer);
    expect(calls.issue).toBe(1);
    expect(created.clientSecret).toMatch(/^secret-/);
    expect(created.app).toMatchObject({
      name: "Harbor Notes",
      termsVersion: 1,
      disabledAt: null,
      hasLogo: false,
    });
    const got = ok(await registeredAppService.get(support.ctx, created.app.id));
    expect(got.redirectUris).toEqual(["https://harbor.example.com/auth/callback"]);
    expect(JSON.stringify(got)).not.toContain(created.clientSecret);
    expect(await auditOf(created.app.id)).toEqual([
      { action: "app.create", reason: "Registering a test app" },
    ]);
  });

  it("refuses a bad slug and a taken one before making a client", async () => {
    const { issuer, calls } = fakeIssuer();
    for (const slug of ["Harbor-Notes", "harbor_notes", "-harbor", "harbor--notes", "a".repeat(64)]) {
      const refused = await registeredAppService.create(admin.ctx, appInput(slug), issuer);
      expect(isError(refused) && refused.code).toBe("registeredAppService:invalid");
    }
    const first = await register(issuer);
    const taken = await registeredAppService.create(admin.ctx, appInput(first.app.slug), issuer);
    expect(isError(taken) && taken.code).toBe("registeredAppService:slugTaken");
    expect(calls.issue).toBe(1);
  });

  it("lets support read but not manage, and a member neither", async () => {
    const { app } = await register();
    const { issuer } = fakeIssuer();
    expect(isError(await registeredAppService.list(support.ctx))).toBe(false);
    expect(isError(await registeredAppService.get(support.ctx, app.id))).toBe(false);
    const changes = (ctx: typeof support.ctx) => [
      registeredAppService.create(ctx, appInput(), issuer),
      registeredAppService.update(ctx, app.id, { name: "Changed", reason: "r" }, issuer),
      registeredAppService.setLogo(ctx, app.id, { logo: PNG, type: "image/png", reason: "r" }),
      registeredAppService.disable(ctx, app.id, { reason: "r" }, issuer),
      registeredAppService.enable(ctx, app.id, { reason: "r" }, issuer),
      registeredAppService.setAdmins(ctx, app.id, { emails: [], reason: "r" }),
      registeredAppService.rotateSecret(ctx, app.id, { reason: "r" }, issuer),
    ];
    for (const result of await Promise.all(changes(support.ctx)))
      expect(isError(result) && result.code).toBe("staff:notAllowed");
    for (const result of await Promise.all([
      registeredAppService.list(member.ctx),
      registeredAppService.get(member.ctx, app.id),
      ...changes(member.ctx),
    ]))
      expect(isError(result) && result.code).toBe("staff:notAllowed");
    expect(await auditOf(app.id)).toHaveLength(1);
  });

  it("writes one audit entry with its reason for each change, and none for a repeat", async () => {
    const { issuer, calls } = fakeIssuer();
    const { app } = await register(issuer);
    ok(
      await registeredAppService.update(
        admin.ctx,
        app.id,
        { name: "Harbor Notes 2", reason: "Renamed" },
        issuer,
      ),
    );
    ok(
      await registeredAppService.update(
        admin.ctx,
        app.id,
        { name: "Harbor Notes 2", reason: "Again" },
        issuer,
      ),
    );
    ok(
      await registeredAppService.update(
        admin.ctx,
        app.id,
        { redirectUris: ["https://harbor.example.com/cb"], reason: "New callback" },
        issuer,
      ),
    );
    ok(
      await registeredAppService.setLogo(admin.ctx, app.id, { logo: PNG, type: "image/png", reason: "Logo" }),
    );
    const rotated = ok(
      await registeredAppService.rotateSecret(admin.ctx, app.id, { reason: "Leaked" }, issuer),
    );
    ok(await registeredAppService.disable(admin.ctx, app.id, { reason: "Paused" }, issuer));
    ok(await registeredAppService.disable(admin.ctx, app.id, { reason: "Paused again" }, issuer));
    ok(await registeredAppService.enable(admin.ctx, app.id, { reason: "Back" }, issuer));
    ok(
      await registeredAppService.setAdmins(admin.ctx, app.id, {
        emails: [member.user.email],
        reason: "Admins",
      }),
    );

    expect(rotated.clientSecret).toMatch(/^secret-/);
    expect(calls).toMatchObject({ rotate: 1, setDisabled: [true, false] });
    expect(calls.update).toEqual([
      { name: "Harbor Notes 2" },
      { redirectUris: ["https://harbor.example.com/cb"] },
    ]);
    expect(await auditOf(app.id)).toEqual([
      { action: "app.create", reason: "Registering a test app" },
      { action: "app.update", reason: "Renamed" },
      { action: "app.update", reason: "New callback" },
      { action: "app.setLogo", reason: "Logo" },
      { action: "app.rotateSecret", reason: "Leaked" },
      { action: "app.disable", reason: "Paused" },
      { action: "app.enable", reason: "Back" },
      { action: "app.setAdmins", reason: "Admins" },
    ]);
    const missing = await registeredAppService.disable(admin.ctx, app.id, { reason: "" }, issuer);
    expect(isError(missing) && missing.code).toBe("registeredAppService:invalid");
  });

  it("gives the client the app's new name and home address in one call, and calls nothing for a terms change", async () => {
    const { issuer, calls } = fakeIssuer();
    const { app } = await register(issuer);
    ok(
      await registeredAppService.update(
        admin.ctx,
        app.id,
        { name: "Harbor Log", homeUrl: "https://log.harbor.example.com", reason: "Renamed and moved" },
        issuer,
      ),
    );
    expect(await clientRow(app.clientId)).toMatchObject({
      name: "Harbor Log",
      uri: "https://log.harbor.example.com",
    });
    ok(
      await registeredAppService.update(admin.ctx, app.id, { termsVersion: 2, reason: "New terms" }, issuer),
    );
    expect(calls.update).toEqual([{ name: "Harbor Log", homeUrl: "https://log.harbor.example.com" }]);
  });

  it("leaves the client as it was when the audit write fails after a rotate, a redirect change or turning off", async () => {
    const { issuer } = clientIssuer();
    const { app } = await register(issuer);
    await getDb()
      .update(oauthClientSchema)
      .set({ clientSecret: "hashed-old-secret" })
      .where(eq(oauthClientSchema.clientId, app.clientId));
    const before = await clientRow(app.clientId);
    const changes = [
      () => registeredAppService.rotateSecret(admin.ctx, app.id, { reason: "Leaked" }, issuer),
      () =>
        registeredAppService.update(
          admin.ctx,
          app.id,
          { redirectUris: ["https://harbor.example.com/cb"], reason: "New callback" },
          issuer,
        ),
      () => registeredAppService.disable(admin.ctx, app.id, { reason: "Paused" }, issuer),
    ];
    for (const change of changes) {
      vi.mocked(adminAuditService.record).mockResolvedValueOnce(
        newError({ code: "adminAuditService:invalid" }),
      );
      expect(isError(await change())).toBe(true);
      expect(await clientRow(app.clientId)).toEqual(before);
    }
    expect(ok(await registeredAppService.get(admin.ctx, app.id)).app.disabledAt).toBeNull();
    expect(await auditOf(app.id)).toHaveLength(1);
  });

  it("refuses the whole admin list when one email has no account", async () => {
    const { app } = await register();
    const refused = await registeredAppService.setAdmins(admin.ctx, app.id, {
      emails: [member.user.email, `nobody-${randomUUID()}@example.com`],
      reason: "Admins",
    });
    expect(isError(refused) && refused.code).toBe("registeredAppService:unknownAdmin");
    expect(ok(await registeredAppService.isAdmin(app.id, member.user.id))).toBe(false);

    ok(
      await registeredAppService.setAdmins(admin.ctx, app.id, {
        emails: [member.user.email.toUpperCase()],
        reason: "Admins",
      }),
    );
    expect(ok(await registeredAppService.isAdmin(app.id, member.user.id))).toBe(true);
    expect(ok(await registeredAppService.get(admin.ctx, app.id)).admins.map((a) => a.id)).toEqual([
      member.user.id,
    ]);
  });

  it("refuses an SVG logo, one whose bytes aren't its type, and one over 256 KB", async () => {
    const { app } = await register();
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
    const big = new Uint8Array(256 * 1024 + 1);
    big.set(PNG);
    for (const [logo, type, code] of [
      [svg, "image/svg+xml", "registeredAppService:logoType"],
      [svg, "image/png", "registeredAppService:logoType"],
      [big, "image/png", "registeredAppService:logoSize"],
    ] as const) {
      const refused = await registeredAppService.setLogo(admin.ctx, app.id, { logo, type, reason: "Logo" });
      expect(isError(refused) && refused.code).toBe(code);
    }
    ok(
      await registeredAppService.setLogo(admin.ctx, app.id, { logo: PNG, type: "image/png", reason: "Logo" }),
    );
    const logo = ok(await registeredAppService.logoBySlug(app.slug));
    expect(logo && { type: logo.type, bytes: [...logo.bytes] }).toEqual({
      type: "image/png",
      bytes: [...PNG],
    });
  });

  it("answers publicBySlug with no secret and no admins", async () => {
    const created = await register();
    ok(
      await registeredAppService.setAdmins(admin.ctx, created.app.id, {
        emails: [member.user.email],
        reason: "Admins",
      }),
    );
    const found = ok(await registeredAppService.publicBySlug(created.app.slug));
    expect(found).toEqual({
      id: created.app.id,
      slug: created.app.slug,
      name: "Harbor Notes",
      homeUrl: "https://harbor.example.com",
      hasLogo: false,
      termsUrl: "https://harbor.example.com/terms",
      privacyUrl: "https://harbor.example.com/privacy",
      termsVersion: 1,
      enabled: true,
    });
    expect(ok(await registeredAppService.byClientId(created.app.clientId))?.slug).toBe(created.app.slug);
    expect(ok(await registeredAppService.publicBySlug("no-such-app"))).toBeNull();
  });

  it("asks the terms again after the version rises, and drops only this app's consents", async () => {
    const { issuer } = fakeIssuer();
    const { app } = await register(issuer);
    const other = await register(issuer);
    const consent = (clientId: string) => ({
      clientId,
      userId: member.user.id,
      scopes: ["openid"],
      createdAt: CREATED,
      updatedAt: CREATED,
    });
    await getDb()
      .insert(oauthConsentSchema)
      .values([consent(app.clientId), consent(other.app.clientId)]);

    expect(ok(await registeredAppService.hasCurrentTerms(member.user.id, app.id))).toBe(false);
    ok(await registeredAppService.acceptTerms(member.user.id, app.id));
    expect(ok(await registeredAppService.hasCurrentTerms(member.user.id, app.id))).toBe(true);

    const lowered = await registeredAppService.update(
      admin.ctx,
      app.id,
      { termsVersion: 0, reason: "r" },
      issuer,
    );
    expect(isError(lowered) && lowered.code).toBe("registeredAppService:invalid");
    ok(
      await registeredAppService.update(admin.ctx, app.id, { termsVersion: 2, reason: "New terms" }, issuer),
    );
    const back = await registeredAppService.update(
      admin.ctx,
      app.id,
      { termsVersion: 1, reason: "r" },
      issuer,
    );
    expect(isError(back) && back.code).toBe("registeredAppService:termsVersionLowered");

    expect(ok(await registeredAppService.hasCurrentTerms(member.user.id, app.id))).toBe(false);
    expect(await consentRows(app.clientId)).toHaveLength(0);
    expect(await consentRows(other.app.clientId)).toHaveLength(1);
    ok(await registeredAppService.acceptTerms(member.user.id, app.id));
    expect(ok(await registeredAppService.hasCurrentTerms(member.user.id, app.id))).toBe(true);
  });

  it("refuses to accept a turned-off app's terms", async () => {
    const { issuer } = fakeIssuer();
    const { app } = await register(issuer);
    ok(await registeredAppService.disable(admin.ctx, app.id, { reason: "Paused" }, issuer));
    const refused = await registeredAppService.acceptTerms(member.user.id, app.id);
    expect(isError(refused) && refused.code).toBe("registeredAppService:disabled");
    expect(ok(await registeredAppService.publicBySlug(app.slug))?.enabled).toBe(false);
  });

  it("keeps an old, unused registered app's client in the retention sweep, and still deletes an unused connector client", async () => {
    const { app } = await register();
    const connector = `client-${randomUUID()}`;
    await getDb()
      .insert(oauthClientSchema)
      .values({
        clientId: connector,
        name: "Test Assistant",
        redirectUris: ["https://assistant.example.com/callback"],
        scopes: ["group:read"],
        createdAt: CREATED,
      });
    const later = CREATED.getTime() + (retentionService.UNUSED_CLIENT_DAYS + 1) * 24 * 60 * 60 * 1000;
    ok(await retentionService.purge({ now: later }));
    const left = await getDb()
      .select({ clientId: oauthClientSchema.clientId })
      .from(oauthClientSchema)
      .where(inArray(oauthClientSchema.clientId, [app.clientId, connector]));
    expect(left.map((c) => c.clientId)).toEqual([app.clientId]);
  });
});
