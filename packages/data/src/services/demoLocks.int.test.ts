import type { InviteMailer } from "./careGroupInviteService";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import {
  careGroupInviteSchema,
  connectorGrantSchema,
  googleOauthStateSchema,
  memberCalendarSettingSchema,
  oauthClientSchema,
  recipientDocumentSchema,
} from "../db/schema";
import { isError } from "../errors";
import { fakeGoogleCalendar } from "../google";
import {
  calendarFeedService,
  careGroupInviteService,
  careGroupService,
  connectorGrantService,
  documentService,
  googleConnectionService,
} from ".";

// The demo (`APP_ENV=demo`) refuses invites, Google Calendar, calendar feeds,
// connecting an AI assistant and uploads with `demo:locked`, writing nothing;
// elsewhere each runs as before. Addresses and names are made up.

const REDIRECT = "https://assistant.example.com/oauth/callback";

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const mail: InviteMailer = () => Promise.resolve({ id: randomUUID() });

const newAddress = (label: string) => `${label}-${randomUUID().slice(0, 8)}@example.com`;

/** An owner's group with assistants allowed, a registered assistant client and a fake Google. */
const setup = async () => {
  const { u, group } = await createWorld({ members: [] });
  ok(
    await careGroupService.update(u.owner.ctx, {
      filter: { id: { type: "eq", value: group.id } },
      data: { connectorsEnabled: true },
    }),
  );
  const clientId = `client-${randomUUID()}`;
  await getDb()
    .insert(oauthClientSchema)
    .values({
      clientId,
      name: "Test Assistant",
      redirectUris: [REDIRECT],
      tokenEndpointAuthMethod: "none",
      scopes: ["group:read", "group:write"],
    });
  return { owner: u.owner, groupId: group.id, clientId, google: fakeGoogleCalendar() };
};

/** Every row the locked calls could write for `groupId`. */
const rowsOf = async (groupId: string) => {
  const db = getDb();
  return {
    invites: await db.select().from(careGroupInviteSchema).where(eq(careGroupInviteSchema.groupId, groupId)),
    states: await db.select().from(googleOauthStateSchema).where(eq(googleOauthStateSchema.groupId, groupId)),
    feeds: await db
      .select()
      .from(memberCalendarSettingSchema)
      .where(eq(memberCalendarSettingSchema.groupId, groupId)),
    grants: await db.select().from(connectorGrantSchema).where(eq(connectorGrantSchema.groupId, groupId)),
    documents: await db
      .select()
      .from(recipientDocumentSchema)
      .where(eq(recipientDocumentSchema.groupId, groupId)),
  };
};

const fileInput = (groupId: string) => ({
  id: randomUUID(),
  groupId,
  kind: "other" as const,
  name: "Care plan",
  mime: "application/pdf",
  fileBytes: 100,
  wrappedKey: "wrapped-file-key",
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("on the demo", () => {
  it("refuses each locked call with demo:locked and writes nothing", async () => {
    const s = await setup();
    // Made before the demo: an email invite and a link to resend and copy, a feed to renew, a Connect to finish.
    const emailed = ok(
      await careGroupInviteService.createEmail(
        s.owner.ctx,
        { groupId: s.groupId, email: newAddress("sib"), role: "caretaker", attested: true },
        { mail },
      ),
    );
    const link = ok(
      await careGroupInviteService.createLink(s.owner.ctx, { groupId: s.groupId, role: "viewer" }),
    );
    ok(await calendarFeedService.create(s.owner.ctx, s.groupId));
    const started = ok(await googleConnectionService.start(s.owner.ctx, s.groupId, { client: s.google }));
    const state = new URL(started.url).searchParams.get("state")!;
    const before = await rowsOf(s.groupId);

    vi.stubEnv("APP_ENV", " demo ");
    const calls = {
      createEmail: () =>
        careGroupInviteService.createEmail(
          s.owner.ctx,
          { groupId: s.groupId, email: newAddress("aunt"), role: "caretaker", attested: true },
          { mail },
        ),
      resend: () => careGroupInviteService.resend(s.owner.ctx, emailed.invite.id, { mail }),
      createLink: () =>
        careGroupInviteService.createLink(s.owner.ctx, { groupId: s.groupId, role: "viewer" }),
      copyLink: () => careGroupInviteService.copyLink(s.owner.ctx, link.invite.id),
      start: () => googleConnectionService.start(s.owner.ctx, s.groupId, { client: s.google }),
      complete: () =>
        googleConnectionService.complete(
          s.owner.ctx,
          { code: s.google.grant(), state },
          { client: s.google },
        ),
      create: () => calendarFeedService.create(s.owner.ctx, s.groupId),
      rotate: () => calendarFeedService.rotate(s.owner.ctx, s.groupId),
      grantGroups: () =>
        connectorGrantService.grantGroups(s.owner.ctx, {
          clientId: s.clientId,
          redirectUri: REDIRECT,
          groups: [{ groupId: s.groupId, scope: "read" }],
        }),
      grant: () =>
        connectorGrantService.grant(s.owner.ctx, {
          clientId: s.clientId,
          groupId: s.groupId,
          scope: "read",
          redirectUri: REDIRECT,
        }),
      begin: () => documentService.begin(s.owner.ctx, fileInput(s.groupId)),
    };
    const codes: Record<string, string> = {};
    for (const [name, call] of Object.entries(calls)) codes[name] = codeOf(await call());
    expect(codes).toEqual(Object.fromEntries(Object.keys(calls).map((name) => [name, "demo:locked"])));
    expect(await rowsOf(s.groupId)).toEqual(before);
  });
});

describe.each([
  { env: undefined, documents: "ok" },
  // Staging without the file store's settings refuses uploads, as it always has.
  { env: "staging", documents: "documentService:storageUnavailable" },
])("with APP_ENV $env", ({ env, documents }) => {
  it("runs each locked service as before", async () => {
    vi.stubEnv("APP_ENV", env);
    vi.stubEnv("INVITE_LINK_KEY", "a-fictional-invite-link-key");
    const s = await setup();
    const codes = {
      invite: codeOf(
        await careGroupInviteService.createEmail(
          s.owner.ctx,
          { groupId: s.groupId, email: newAddress("sib"), role: "caretaker", attested: true },
          { mail },
        ),
      ),
      google: codeOf(await googleConnectionService.start(s.owner.ctx, s.groupId, { client: s.google })),
      feed: codeOf(await calendarFeedService.create(s.owner.ctx, s.groupId)),
      assistant: codeOf(
        await connectorGrantService.grant(s.owner.ctx, {
          clientId: s.clientId,
          groupId: s.groupId,
          scope: "read",
          redirectUri: REDIRECT,
        }),
      ),
      documents: codeOf(await documentService.begin(s.owner.ctx, fileInput(s.groupId))),
    };
    expect(codes).toEqual({ invite: "ok", google: "ok", feed: "ok", assistant: "ok", documents });
  });
});
