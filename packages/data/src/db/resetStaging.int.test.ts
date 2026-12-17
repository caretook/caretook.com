import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { ok } from "../../test/fixtures";
import { isError } from "../errors";
import { SYSTEM_USER } from "../constants";
import { getDb, withTransaction } from "./client";
import { REMOVED_SENDER, resetStaging, wipeStaging } from "./resetStaging";
import { maskEmail } from "../domain/admin/problemReportRules";
import type { LocalFileStore } from "../files/fileStore";
import { localFileStore, readLocal, writeLocal } from "../files/fileStore";
import { copyFor, copyKeys, TEMPLATE_GROUP_IDS } from "../services/demoCopyService";
import { purge } from "../services/documentPurgeService";
import { send } from "../services/problemReportService";
import { open, picture } from "../services/problemReportStaffService";
import { openLinkToken } from "../utils/linkToken";
import {
  accountSchema,
  careGroupInviteSchema,
  careGroupMemberSchema,
  careGroupSchema,
  careRecipientSchema,
  DEFAULT_SYMPTOMS,
  symptomKey,
  symptomTypeId,
  problemReportSchema,
  recipientDocumentSchema,
  sessionSchema,
  storedFileRemovalSchema,
  symptomTypeSchema,
  timelineEntrySchema,
  userSchema,
} from "./schema";
import { seed } from "./seeds";
import { DEV_GROUP_ID } from "./seeds/careGroups";
import { LINK_INVITE_ID, LINK_TOKEN } from "./seeds/invites";

// Reset staging (B-449) against the test database: the wipe keeps real
// sign-ins and nothing else, and the seed that follows makes them owners of
// the seeded groups. Fictional people throughout.

const REAL_EMAIL = "robin.tester@caretook.test";
const STAFF_EMAIL = "sam.staffer@caretook.test";
const audits = { createdBy: SYSTEM_USER.id, updatedBy: SYSTEM_USER.id };

const staging = () => {
  vi.stubEnv("APP_ENV", "staging");
  vi.stubEnv("SEED_USER_PASSWORD", "a-long-fictional-staging-password");
  vi.stubEnv("INVITE_LINK_KEY", "a-fictional-invite-link-key");
};

const emails = async () =>
  (await getDb().select({ email: userSchema.email }).from(userSchema)).map((u) => u.email);

/** A ready document of the seeded group's person, its file (and preview) under the given keys. */
const document = async (
  fileKey: string,
  previewKey: string | null = null,
): Promise<typeof recipientDocumentSchema.$inferInsert> => {
  const [recipient] = await getDb()
    .select({ id: careRecipientSchema.id })
    .from(careRecipientSchema)
    .where(eq(careRecipientSchema.groupId, DEV_GROUP_ID));
  return {
    id: randomUUID(),
    groupId: DEV_GROUP_ID,
    recipientId: recipient!.id,
    kind: "directive",
    name: "Sample pharmacy label",
    mime: previewKey ? "image/jpeg" : "application/pdf",
    fileBytes: 3,
    previewBytes: previewKey ? 3 : null,
    fileKey,
    previewKey,
    wrappedKey: "wrapped-file-key",
    state: "ready",
    ...audits,
  };
};

describe("resetStaging", () => {
  // The local file store, over a folder of this file's own.
  let dir = "";
  let store: LocalFileStore;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "reset-files-"));
    store = localFileStore(dir, { INVITE_LINK_KEY: "a-fictional-invite-link-key" })!;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Leave the worker's database as other files expect it: no seed, no users of ours.
  // Each wipe also deletes what earlier files left in this worker's database
  // (search.int.test.ts's 10,000 entries in one group): ~0.6 s alone with
  // timeline_entry_rescheduled_to_idx, ~5.5 s without it (each deleted entry's
  // rescheduled_to check scanned its whole group), past 60 s under CI load.
  afterAll(async () => {
    staging();
    await wipeStaging(store);
    await getDb()
      .delete(userSchema)
      .where(inArray(userSchema.email, [REAL_EMAIL, STAFF_EMAIL, REMOVED_SENDER.email]));
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }, 60_000);

  it("refuses anywhere but staging or the demo, before anything is deleted", async () => {
    const db = getDb();
    const [stray] = await db
      .insert(userSchema)
      .values({ email: "stray-refusal@example.com", name: "Stray", ...audits })
      .returning();

    for (const appEnv of [undefined, "production"]) {
      vi.stubEnv("APP_ENV", appEnv);
      vi.stubEnv("SEED_USER_PASSWORD", "a-long-fictional-staging-password");
      const res = await resetStaging();
      expect(isError(res) && res.code).toBe("db:reset:notStaging");
    }
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("SEED_USER_PASSWORD", "");
    const res = await resetStaging();
    expect(isError(res) && res.code).toBe("db:seed:password");

    expect(await emails()).toContain(stray!.email);
  });

  it("wipes everything but real sign-ins, reseeds, and makes them owners of the seeded groups", async () => {
    staging();
    const db = getDb();
    const [real] = await db
      .insert(userSchema)
      .values({ email: REAL_EMAIL, name: "Robin Tester", role: "admin", emailVerified: true, ...audits })
      .returning();
    await db.insert(accountSchema).values({
      userId: real!.id,
      providerId: "credential",
      accountId: real!.id,
      password: "fictional-hash",
    });
    const [stray] = await db
      .insert(userSchema)
      .values({ email: "stray-wipe@example.com", name: "Stray", ...audits })
      .returning();
    // A group the real account made, and one a seeded account made: both go.
    const [own, theirs] = await db
      .insert(careGroupSchema)
      .values([
        { name: "Robin's test group", createdBy: real!.id, updatedBy: real!.id },
        { name: "Stray's group", createdBy: stray!.id, updatedBy: stray!.id },
      ])
      .returning();
    await db
      .insert(careGroupMemberSchema)
      .values({ groupId: own!.id, userId: real!.id, role: "owner", ...audits });

    const res = await resetStaging(store);
    expect(isError(res) ? res : null).toBeNull();

    // The real sign-in is intact, staff role and password account included.
    const [kept] = await db.select().from(userSchema).where(eq(userSchema.email, REAL_EMAIL));
    expect(kept).toMatchObject({ id: real!.id, role: "admin" });
    expect(await db.select().from(accountSchema).where(eq(accountSchema.userId, real!.id))).toHaveLength(1);

    // What was there is gone; the seed is back.
    const after = await emails();
    expect(after).not.toContain(stray!.email);
    expect(after).toContain("member@example.com");
    const groups = await db.select({ id: careGroupSchema.id }).from(careGroupSchema);
    const groupIds = groups.map((g) => g.id);
    expect(groupIds).toContain(DEV_GROUP_ID);
    expect(groupIds).not.toContain(own!.id);
    expect(groupIds).not.toContain(theirs!.id);

    // The seeded viewer link is sealed with staging's own key, so its server
    // can copy it (B-830); a seed run again reseals one sealed with another key.
    const sealedLink = async () =>
      (
        await db
          .select({ sealed: careGroupInviteSchema.tokenCiphertext })
          .from(careGroupInviteSchema)
          .where(eq(careGroupInviteSchema.id, LINK_INVITE_ID))
      )[0]?.sealed ?? "";
    expect(openLinkToken(await sealedLink(), LINK_INVITE_ID)).toBe(LINK_TOKEN);
    await db
      .update(careGroupInviteSchema)
      .set({ tokenCiphertext: "sealed-with-another-key" })
      .where(eq(careGroupInviteSchema.id, LINK_INVITE_ID));
    const again = await seed();
    expect(isError(again) ? again : null).toBeNull();
    expect(openLinkToken(await sealedLink(), LINK_INVITE_ID)).toBe(LINK_TOKEN);

    // The seed's last step fills the symptom catalog:
    // All the bells and whistles has every default and the names its entries use.
    const catalog = await db
      .select({ key: symptomTypeSchema.nameKey })
      .from(symptomTypeSchema)
      .where(eq(symptomTypeSchema.groupId, DEV_GROUP_ID));
    const keys = catalog.map((r) => r.key);
    expect(keys).toEqual(
      expect.arrayContaining([...DEFAULT_SYMPTOMS.map(symptomKey), "knee pain", "stiff knee"]),
    );
    expect(new Set(keys).size).toBe(keys.length);
    // And every live seeded symptom points at its name's type.
    const symptoms = await db
      .select({
        groupId: timelineEntrySchema.groupId,
        details: timelineEntrySchema.details,
        deletedAt: timelineEntrySchema.deletedAt,
        symptomTypeId: timelineEntrySchema.symptomTypeId,
      })
      .from(timelineEntrySchema)
      .where(eq(timelineEntrySchema.kind, "symptom"));
    const live = symptoms.filter((e) => !e.deletedAt);
    expect(live.length).toBeGreaterThan(0);
    for (const e of live)
      expect(e.symptomTypeId).toBe(symptomTypeId(e.groupId, (e.details as { name: string }).name));

    // The real account owns every group (all of them are seeded now).
    const memberships = await db
      .select({ groupId: careGroupMemberSchema.groupId, role: careGroupMemberSchema.role })
      .from(careGroupMemberSchema)
      .where(eq(careGroupMemberSchema.userId, real!.id));
    expect(memberships.map((m) => m.groupId).sort()).toEqual([...groupIds].sort());
    expect(new Set(memberships.map((m) => m.role))).toEqual(new Set(["owner"]));
    // The wipe of earlier files' rows (above), then two whole seeds (one scrypt hash and one verify
    // each, B-466): ~2 s alone, so the default 5 s is too tight on a busy machine.
  }, 60_000);

  it("removes the stored objects at once, past a missing or failing one, and a reseeded key outlives the purge", async () => {
    staging();
    const db = getDb();
    expect(isError(await resetStaging(store))).toBe(false);

    const keys = {
      photo: randomUUID(),
      preview: randomUUID(),
      pdf: randomUUID(),
      missing: randomUUID(),
      failing: randomUUID(),
      queued: randomUUID(),
    };
    await db
      .insert(recipientDocumentSchema)
      .values([
        await document(keys.photo, keys.preview),
        await document(keys.pdf),
        await document(keys.missing),
        await document(keys.failing),
      ]);
    // An object a removed document left queued: the wipe empties the queue, so the reset removes it.
    await db.insert(storedFileRemovalSchema).values({ storageKey: keys.queued });
    const stored = [keys.photo, keys.preview, keys.pdf, keys.failing, keys.queued];
    for (const key of stored) await writeLocal(dir, key, new Uint8Array([1, 2, 3]));

    // `missing` was never stored; `failing` won't go: neither stops the reset.
    const failing = {
      ...store,
      remove: (key: string) =>
        key === keys.failing ? Promise.reject(new Error("store unavailable")) : store.remove(key),
    };
    const res = await resetStaging(failing);
    expect(isError(res) ? res : null).toBeNull();
    for (const key of [keys.photo, keys.preview, keys.pdf, keys.queued])
      expect(await readLocal(dir, key)).toBeNull();
    expect(await readLocal(dir, keys.failing)).not.toBeNull();

    // The reseed stores a file again under a fixed key: no later purge removes it.
    await writeLocal(dir, keys.photo, new Uint8Array([4, 5, 6]));
    const purged = await purge({ store, now: Date.parse("2999-01-01T00:00:00Z") });
    expect(isError(purged) ? purged : null).toBeNull();
    expect(await readLocal(dir, keys.photo)).toEqual(new Uint8Array([4, 5, 6]));
  }, 60_000);

  it("leaves no stored object behind for a document confirmed while the reset runs", async () => {
    staging();
    const db = getDb();
    expect(isError(await resetStaging(store))).toBe(false);
    await db.insert(recipientDocumentSchema).values(await document(randomUUID()));

    // A device confirms a document while the reset is removing objects: its
    // row commits on its own, and its object is stored.
    const late = randomUUID();
    let confirmed = false;
    const racing = {
      ...store,
      remove: async (key: string) => {
        if (!confirmed) {
          confirmed = true;
          const inserted = await document(late)
            .then((row) => db.insert(recipientDocumentSchema).values(row))
            .then(
              () => true,
              () => false, // The seeded group is already gone: nothing was confirmed.
            );
          if (inserted) await writeLocal(dir, late, new Uint8Array([1, 2, 3]));
        }
        return store.remove(key);
      },
    };
    const res = await resetStaging(racing);
    expect(isError(res) ? res : null).toBeNull();

    // Its object is stored only while a document still names it.
    const naming = await db
      .select({ id: recipientDocumentSchema.id })
      .from(recipientDocumentSchema)
      .where(eq(recipientDocumentSchema.fileKey, late));
    if (!naming.length) expect(await readLocal(dir, late)).toBeNull();
  }, 60_000);

  it("without a file store, refuses while objects are stored, before anything is deleted, and resets once none are", async () => {
    staging();
    const db = getDb();
    expect(isError(await resetStaging(store))).toBe(false);
    const queued = randomUUID();
    const [row] = await db
      .insert(recipientDocumentSchema)
      .values(await document(randomUUID()))
      .returning({ id: recipientDocumentSchema.id });
    await db.insert(storedFileRemovalSchema).values({ storageKey: queued });

    const refused = await resetStaging(null);
    expect(isError(refused) && refused.code).toBe("db:reset:noFileStore");
    const documents = await db
      .select({ id: recipientDocumentSchema.id })
      .from(recipientDocumentSchema)
      .where(eq(recipientDocumentSchema.id, row!.id));
    expect(documents).toHaveLength(1);
    const queue = await db
      .select()
      .from(storedFileRemovalSchema)
      .where(eq(storedFileRemovalSchema.storageKey, queued));
    expect(queue).toHaveLength(1);

    // Nothing stored, nothing to orphan: the reset runs without a store.
    await db.delete(recipientDocumentSchema);
    await db.delete(storedFileRemovalSchema);
    const res = await resetStaging(null);
    expect(isError(res) ? res : null).toBeNull();
  }, 60_000);

  it("on the demo, keeps only staff and their sessions, and removes visitors with their copies", async () => {
    const db = getDb();
    const demo = () => {
      staging();
      vi.stubEnv("APP_ENV", "demo");
    };
    demo();
    expect(isError(await resetStaging(store))).toBe(false);

    const signIn = async (email: string, role: "admin" | "member") => {
      const [user] = await db
        .insert(userSchema)
        .values({ email, name: email.split("@")[0]!, role, emailVerified: true, ...audits })
        .returning();
      await db.insert(sessionSchema).values({
        userId: user!.id,
        token: randomUUID(),
        expiresAt: new Date("2999-01-01T00:00:00Z"),
      });
      return user!;
    };
    const staffer = await signIn(STAFF_EMAIL, "admin");
    // A visitor signs in with a real-looking address (not `@example.com`) and gets the copies.
    const visitor = await signIn("pat.visitor@caretook.test", "member");
    const keys = ok(await copyKeys());
    const copies = ok(await withTransaction((tx) => copyFor(tx, { userId: visitor.id, keys })));
    const copyIds = Object.values(copies);
    expect(copyIds).toHaveLength(2);

    const res = await resetStaging(store);
    expect(res).toEqual({ env: "demo" });

    const users = await db.select({ id: userSchema.id, email: userSchema.email }).from(userSchema);
    const ids = users.map((u) => u.id);
    expect(ids).toContain(staffer.id);
    expect(ids).not.toContain(visitor.id);
    const sessions = await db
      .select({ userId: sessionSchema.userId })
      .from(sessionSchema)
      .where(inArray(sessionSchema.userId, [staffer.id, visitor.id]));
    expect(sessions.map((s) => s.userId)).toEqual([staffer.id]);

    const groups = (await db.select({ id: careGroupSchema.id }).from(careGroupSchema)).map((g) => g.id);
    for (const id of copyIds) expect(groups).not.toContain(id);
    expect(groups).toEqual(expect.arrayContaining(Object.values(TEMPLATE_GROUP_IDS)));

    // No kept account (every account not `@example.com` is one) joins a template group, as owner or at all.
    const kept = users.filter((u) => !u.email.endsWith("@example.com")).map((u) => u.id);
    const memberships = await db
      .select({ groupId: careGroupMemberSchema.groupId })
      .from(careGroupMemberSchema)
      .where(inArray(careGroupMemberSchema.userId, kept));
    expect(memberships).toEqual([]);
  }, 60_000);

  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7, 7]).toString("base64");
  /** A new account called `email`, its context, and a report with a picture that it sent. */
  const reporter = async (email: string, role: "admin" | "member", mayEmail?: boolean) => {
    const [user] = await getDb()
      .insert(userSchema)
      .values({ email, name: email.split("@")[0]!, role, emailVerified: true, ...audits })
      .returning();
    const ctx = { authUser: { id: user!.id, roleNames: [role] } };
    const { id } = ok(
      await send(
        ctx,
        {
          id: randomUUID(),
          attempt: 1,
          message: "The save button did nothing",
          details: {
            appVersion: "abc1234",
            screen: "groups/timeline",
            browser: "Firefox",
            os: "Android",
            online: true,
            sync: { state: "ok", waiting: 0 },
            errorCodes: [],
          },
          picture: JPEG,
          mayEmail,
        },
        { mail: () => Promise.resolve({ id: randomUUID() }) },
      ),
    );
    return { user: user!, ctx, reportId: id };
  };
  const reportRow = async (id: string) =>
    (await getDb().select().from(problemReportSchema).where(eq(problemReportSchema.id, id)))[0];

  it("on the demo, keeps visitors' problem reports through every reset, without who sent them (B-2599)", async () => {
    staging();
    vi.stubEnv("APP_ENV", "demo");
    const db = getDb();
    await db.delete(userSchema).where(eq(userSchema.email, STAFF_EMAIL));
    const staffer = await reporter(STAFF_EMAIL, "admin");
    const visitors = [
      await reporter("kit.visitor@caretook.test", "member"),
      await reporter("lou.visitor@caretook.test", "member"),
      // Said we may email them: their address stays with the report.
      await reporter("max.visitor@caretook.test", "member", true),
    ];
    const [first, second] = visitors;
    await db
      .update(problemReportSchema)
      .set({ status: "done", closedAt: "2026-12-01T00:00:00Z" })
      .where(eq(problemReportSchema.id, second!.reportId));
    const before = await Promise.all(visitors.map((v) => reportRow(v.reportId)));

    // A second reset keeps what the first did.
    for (let reset = 0; reset < 2; reset++) {
      expect(await resetStaging(store)).toEqual({ env: "demo" });
      const after = await emails();
      for (const [i, visitor] of visitors.entries()) {
        expect(after).not.toContain(visitor.user.email);
        const kept = await reportRow(visitor.reportId);
        // Nothing about the report changes but whose it is, and that names nobody;
        // nothing but the address of one who may be emailed.
        expect(kept).toEqual({
          ...before[i],
          keptEmail: before[i]!.mayEmail ? visitor.user.email : null,
          userId: REMOVED_SENDER.id,
          createdBy: SYSTEM_USER.id,
          updatedBy: SYSTEM_USER.id,
        });
        expect(JSON.stringify(kept)).not.toContain(visitor.user.id);
        if (!kept!.mayEmail) expect(JSON.stringify(kept)).not.toContain(visitor.user.email);
      }
      expect((await reportRow(staffer.reportId))?.userId).toBe(staffer.user.id);
    }

    // Staff still open it, and its picture.
    expect(ok(await open(staffer.ctx, first!.reportId))).toMatchObject({
      message: "The save button did nothing",
      mayEmail: false,
      sender: { ...REMOVED_SENDER, email: maskEmail(REMOVED_SENDER.email) },
    });
    expect(ok(await open(staffer.ctx, visitors[2]!.reportId))).toMatchObject({
      mayEmail: true,
      sender: { id: REMOVED_SENDER.id, email: "max.visitor@caretook.test" },
    });
    expect(await picture(staffer.ctx, first!.reportId)).toEqual({ picture: JPEG });
    // The account they moved to can't sign in.
    expect(await db.select().from(accountSchema).where(eq(accountSchema.userId, REMOVED_SENDER.id))).toEqual(
      [],
    );
  }, 60_000);

  it("on staging, still wipes problem reports, a kept account's too", async () => {
    staging();
    await getDb().delete(userSchema).where(eq(userSchema.email, REAL_EMAIL));
    const real = await reporter(REAL_EMAIL, "member");
    expect(isError(await wipeStaging(store))).toBe(false);
    expect(await emails()).toContain(REAL_EMAIL);
    expect(await reportRow(real.reportId)).toBeUndefined();
  }, 60_000);
});
