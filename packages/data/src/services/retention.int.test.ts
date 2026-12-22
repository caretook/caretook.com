import type { ProblemReportStatus } from "../domain/admin/problemReportRules";

import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createGroup, createUser } from "../../test/fixtures";
import { getDb } from "../db";
import {
  CONNECTOR_CONSENT_VERSION,
  connectorGrantSchema,
  oauthAccessTokenSchema,
  oauthClientSchema,
  oauthConsentSchema,
  oauthRefreshTokenSchema,
  problemReportSchema,
  sessionSchema,
  uploadReceiptSchema,
} from "../db/schema";
import { isError } from "../errors";
import * as retentionService from "./retentionService";

// The retention purge, run by the outbox cron's sweep: expired sessions and
// OAuth tokens, OAuth clients nobody uses, problem reports closed long ago and
// old upload receipts.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SCOPES = ["group:read"];
/** The purge's "now" in every test: rows are dated from it, never from the wall clock. */
const NOW = new Date("2026-01-15T12:00:00Z").getTime();
const at = (offsetMs: number) => new Date(NOW + offsetMs);

const purge = async (opts: Parameters<typeof retentionService.purge>[0] = {}) => {
  const purged = await retentionService.purge(opts);
  if (isError(purged)) throw purged;
  return purged;
};

/** A registered client, `createdAt` as dynamic registration set it (none: an older registration). */
const newClient = async (createdAt: Date | null) => {
  const clientId = `client-${randomUUID()}`;
  await getDb()
    .insert(oauthClientSchema)
    .values({
      clientId,
      name: "Test Assistant",
      redirectUris: ["https://assistant.example.com/callback"],
      scopes: SCOPES,
      createdAt,
    });
  return clientId;
};

const newSession = async (userId: string, expiresAt: Date) => {
  const [row] = await getDb()
    .insert(sessionSchema)
    .values({ userId, token: randomUUID(), expiresAt, ipAddress: "192.0.2.1", userAgent: "Test Browser" })
    .returning({ id: sessionSchema.id });
  return row!.id;
};

const newAccessToken = async (userId: string, clientId: string, expiresAt: Date) => {
  const [row] = await getDb()
    .insert(oauthAccessTokenSchema)
    .values({ token: randomUUID(), clientId, userId, expiresAt, createdAt: at(-2 * DAY), scopes: SCOPES })
    .returning({ id: oauthAccessTokenSchema.id });
  return row!.id;
};

const newRefreshToken = async (
  userId: string,
  clientId: string,
  expiresAt: Date,
  rotationReplayExpiresAt: Date | null = null,
) => {
  const [row] = await getDb()
    .insert(oauthRefreshTokenSchema)
    .values({
      token: randomUUID(),
      clientId,
      userId,
      expiresAt,
      rotationReplayExpiresAt,
      createdAt: at(-2 * DAY),
      scopes: SCOPES,
    })
    .returning({ id: oauthRefreshTokenSchema.id });
  return row!.id;
};

/** Which of `ids` are still there, sorted. */
const idsOf = (rows: { id: string }[]) => rows.map((r) => r.id).sort();
const sessionsLeft = async (ids: string[]) =>
  idsOf(
    await getDb().select({ id: sessionSchema.id }).from(sessionSchema).where(inArray(sessionSchema.id, ids)),
  );
const accessLeft = async (ids: string[]) =>
  idsOf(
    await getDb()
      .select({ id: oauthAccessTokenSchema.id })
      .from(oauthAccessTokenSchema)
      .where(inArray(oauthAccessTokenSchema.id, ids)),
  );
const refreshLeft = async (ids: string[]) =>
  idsOf(
    await getDb()
      .select({ id: oauthRefreshTokenSchema.id })
      .from(oauthRefreshTokenSchema)
      .where(inArray(oauthRefreshTokenSchema.id, ids)),
  );

describe("retentionService.purge", () => {
  it("deletes expired sessions and tokens, and keeps live ones", async () => {
    const { user } = await createUser("retention");
    const clientId = await newClient(null);
    const past = at(-HOUR);
    const future = at(HOUR);

    const sessions = { expired: await newSession(user.id, past), live: await newSession(user.id, future) };
    const access = {
      expired: await newAccessToken(user.id, clientId, past),
      live: await newAccessToken(user.id, clientId, future),
    };
    const refresh = {
      expired: await newRefreshToken(user.id, clientId, past),
      replayEnded: await newRefreshToken(user.id, clientId, past, past),
      replayOpen: await newRefreshToken(user.id, clientId, past, future),
      live: await newRefreshToken(user.id, clientId, future),
    };

    await purge({ now: NOW });

    expect(await sessionsLeft(Object.values(sessions))).toEqual([sessions.live]);
    expect(await accessLeft(Object.values(access))).toEqual([access.live]);
    expect(await refreshLeft(Object.values(refresh))).toEqual([refresh.replayOpen, refresh.live].sort());
  });

  it("deletes an old client nobody uses, and keeps one in use, a young one and an undated one", async () => {
    const { user, ctx } = await createUser("retention-owner");
    const { group } = await createGroup({ ctx });
    const old = at(-31 * DAY);
    const past = at(-HOUR);
    const future = at(HOUR);

    const unused = await newClient(old);
    const lastTokenExpired = await newClient(old);
    await newAccessToken(user.id, lastTokenExpired, past);
    const young = await newClient(at(-29 * DAY));
    const undated = await newClient(null);
    const liveAccess = await newClient(old);
    await newAccessToken(user.id, liveAccess, future);
    const liveRefresh = await newClient(old);
    await newRefreshToken(user.id, liveRefresh, future);
    const consented = await newClient(old);
    await getDb()
      .insert(oauthConsentSchema)
      .values({ clientId: consented, userId: user.id, scopes: SCOPES, createdAt: old, updatedAt: old });
    // A revoked grant still counts: deleting the client would cascade to it.
    const granted = await newClient(old);
    await getDb().insert(connectorGrantSchema).values({
      userId: user.id,
      groupId: group.id,
      oauthClientId: granted,
      clientName: "Test Assistant",
      redirectHost: "assistant.example.com",
      scope: "read",
      consentVersion: CONNECTOR_CONSENT_VERSION,
      consentedAt: old.toISOString(),
      revokedAt: past.toISOString(),
      createdBy: user.id,
      updatedBy: user.id,
    });

    const all = [unused, lastTokenExpired, young, undated, liveAccess, liveRefresh, consented, granted];
    await purge({ now: NOW });

    const left = await getDb()
      .select({ clientId: oauthClientSchema.clientId })
      .from(oauthClientSchema)
      .where(inArray(oauthClientSchema.clientId, all));
    expect(left.map((c) => c.clientId).sort()).toEqual(
      [young, undated, liveAccess, liveRefresh, consented, granted].sort(),
    );
  });

  it("deletes a problem report closed 91 days ago, and keeps one closed 89 days ago and an open one of any age", async () => {
    const { user } = await createUser("retention-report");
    // All as old as each other, so only the closing date tells them apart.
    const newReport = async (status: ProblemReportStatus, closedAt: Date | null = null) => {
      const [row] = await getDb()
        .insert(problemReportSchema)
        .values({
          userId: user.id,
          message: "The button did nothing",
          details: {
            appVersion: "abc1234",
            screen: "groups/timeline",
            browser: null,
            os: null,
            online: true,
            sync: { state: "ok", waiting: 0 },
            errorCodes: [],
          },
          status,
          closedAt: closedAt?.toISOString() ?? null,
          createdAt: at(-400 * DAY).toISOString(),
          updatedAt: at(-400 * DAY).toISOString(),
          createdBy: user.id,
          updatedBy: user.id,
        })
        .returning({ id: problemReportSchema.id });
      return row!.id;
    };
    await newReport("done", at(-91 * DAY));
    const kept = [await newReport("done", at(-89 * DAY)), await newReport("new"), await newReport("looking")];

    expect((await purge({ now: NOW })).problemReports).toBe(1);

    const left = await getDb()
      .select({ id: problemReportSchema.id })
      .from(problemReportSchema)
      .where(eq(problemReportSchema.userId, user.id));
    expect(idsOf(left)).toEqual(kept.sort());
  });

  it("deletes an upload receipt of 31 days, and keeps one of 29", async () => {
    const { user } = await createUser("retention-receipt");
    const receipt = (key: string, receivedAt: Date) => ({
      userId: user.id,
      key,
      fingerprint: "made-up",
      receivedAt: receivedAt.toISOString(),
    });
    await getDb()
      .insert(uploadReceiptSchema)
      .values([receipt("old", at(-31 * DAY)), receipt("young", at(-29 * DAY))]);

    expect((await purge({ now: NOW })).uploadReceipts).toBe(1);

    const left = await getDb()
      .select({ key: uploadReceiptSchema.key })
      .from(uploadReceiptSchema)
      .where(eq(uploadReceiptSchema.userId, user.id));
    expect(left).toEqual([{ key: "young" }]);
  });

  it("stops at the run's cap, oldest first, and the next run takes the rest", async () => {
    await purge({ now: NOW, maxBatches: 1000 });
    const { user } = await createUser("retention-cap");
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await newSession(user.id, at(-(5 - i) * HOUR)));

    const limits = { now: NOW, batchSize: 2, maxBatches: 2 };
    expect((await purge(limits)).sessions).toBe(4);
    expect(await sessionsLeft(ids)).toEqual([ids[4]]);
    expect((await purge(limits)).sessions).toBe(1);
    expect(await sessionsLeft(ids)).toEqual([]);
  });
});
