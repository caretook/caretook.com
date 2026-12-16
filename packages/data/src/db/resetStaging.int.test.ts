import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { isError } from "../errors";
import { SYSTEM_USER } from "../constants";
import { getDb } from "./client";
import { resetStaging, wipeStaging } from "./resetStaging";
import type { LocalFileStore } from "../files/fileStore";
import { localFileStore, readLocal, writeLocal } from "../files/fileStore";
import { purge } from "../services/documentPurgeService";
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
  recipientDocumentSchema,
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
    await getDb().delete(userSchema).where(eq(userSchema.email, REAL_EMAIL));
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }, 60_000);

  it("refuses anywhere but staging, before anything is deleted", async () => {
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
});
