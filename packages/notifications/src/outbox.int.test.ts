import {
  careGroupService,
  getDb,
  isError,
  newError,
  notificationOutboxSchema as outbox,
  userService,
  withTransaction,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../data/test/fixtures";
import { withRerunPlan } from "../../data/test/rerunPlan";
import { handleOutboxCron } from "./cron";
import {
  MAX_ATTEMPTS,
  REDACTED_BODY,
  deliverDue,
  notify,
  purgeFailed,
  purgeSent,
  requeueSkipped,
} from "./outbox";
import { createMemorySender } from "./senders";

const run = randomUUID().slice(0, 8);
let seq = 0;
const key = () => `test:${run}:${++seq}`;
const data = { name: "Avery", message: "Hello" };

const queue = async (opts: { to?: string; expiresAt?: string } = {}) => {
  const queued = await notify("testMessage", {
    to: opts.to ?? `ob-${run}@example.com`,
    data,
    idempotencyKey: key(),
    expiresAt: opts.expiresAt,
    deliver: false,
  });
  if (isError(queued)) throw new Error(String(queued.code));
  return queued.id;
};

const fromNow = (ms: number) => new Date(Date.now() + ms).toISOString();

const rowOf = async (id: string) => {
  const [row] = await getDb().select().from(outbox).where(eq(outbox.id, id));
  return row;
};

/** Make rows due now (as if their backoff had passed). */
const makeDue = (ids: string[]) =>
  getDb()
    .update(outbox)
    .set({ nextAttemptAt: sql`now() - interval '1 second'` })
    .where(inArray(outbox.id, ids));

// Other tests' rows mustn't be swept by these: park everything not ours.
afterEach(async () => {
  await getDb()
    .update(outbox)
    .set({ status: "failed" })
    .where(inArray(outbox.status, ["pending", "sending"]));
});

describe("notify", () => {
  it("writes nothing when the caller's transaction rolls back", async () => {
    const idempotencyKey = key();
    const res = await withTransaction(async (tx) => {
      const queued = await notify("testMessage", {
        to: "rollback@example.com",
        data,
        idempotencyKey,
        tx,
      });
      if (isError(queued)) return queued;
      // Visible inside the transaction…
      const [inside] = await tx.select().from(outbox).where(eq(outbox.idempotencyKey, idempotencyKey));
      expect(inside?.status).toBe("pending");
      // The caller's change fails: withTransaction rolls back.
      return newError({ code: "error" });
    });
    expect(res).toMatchObject({ code: "error" });
    // …and gone after the rollback.
    const rows = await getDb().select().from(outbox).where(eq(outbox.idempotencyKey, idempotencyKey));
    expect(rows).toHaveLength(0);
  });

  it("commits with the caller's transaction, rendered", async () => {
    const idempotencyKey = key();
    const res = await withTransaction((tx) =>
      notify("testMessage", { to: "commit@example.com", data, idempotencyKey, tx }),
    );
    if (isError(res)) throw new Error(String(res.code));
    const row = await rowOf(res.id);
    expect(row).toMatchObject({ status: "pending", attempts: 0, recipient: "commit@example.com" });
    expect(row?.subject).toContain("Avery");
    expect(row?.text).toContain("Hello");
    expect(row?.html).toContain("http://localhost:5173/app");
  });

  it("queues one row per idempotency key", async () => {
    const idempotencyKey = key();
    const opts = { to: "once@example.com", data, idempotencyKey, deliver: false };
    const first = await notify("testMessage", opts);
    const second = await notify("testMessage", opts);
    if (isError(first) || isError(second)) throw new Error("notify failed");
    expect(second).toEqual({ id: first.id, created: false });
  });

  it("refuses bad data and a bad address without writing", async () => {
    const idempotencyKey = key();
    expect(
      await notify("testMessage", { to: "x@example.com", data: { name: "" } as never, idempotencyKey }),
    ).toMatchObject({ code: "notify:invalidData" });
    expect(await notify("testMessage", { to: "not-an-email", data, idempotencyKey })).toMatchObject({
      code: "notify:invalidData",
    });
    const rows = await getDb().select().from(outbox).where(eq(outbox.idempotencyKey, idempotencyKey));
    expect(rows).toHaveLength(0);
  });
});

describe("the recipient's language", () => {
  const langOf = (html: string | undefined) => /<html[^>]*\slang="([\w-]+)"/.exec(html ?? "")?.[1];
  const queueTo = async (to: string, language?: "en" | "es") => {
    const queued = await notify("testMessage", { to, data, idempotencyKey: key(), language, deliver: false });
    if (isError(queued)) throw new Error(String(queued.code));
    return rowOf(queued.id);
  };

  it("writes in the saved language of the account with that inbox, else English", async () => {
    const spanish = await createUser("lang-es");
    ok(await userService.updateOwnPreferences(spanish.ctx, { language: "es" }));
    const unset = await createUser("lang-unset");

    const es = await queueTo(spanish.user.email);
    const en = await queueTo(unset.user.email);
    expect(langOf(es?.html)).toBe("es");
    expect(langOf(en?.html)).toBe("en");
    expect(es?.subject).not.toBe(en?.subject);
    // Another spelling of the same inbox is the same account.
    expect(langOf((await queueTo(spanish.user.email.replace("@", "+tag@")))?.html)).toBe("es");
    // An address with no account (an invite to someone new): English.
    expect(langOf((await queueTo(`nobody-${run}@example.com`))?.html)).toBe("en");
  });

  it("writes in the language it's given over the saved one", async () => {
    const spanish = await createUser("lang-given");
    ok(await userService.updateOwnPreferences(spanish.ctx, { language: "es" }));
    expect(langOf((await queueTo(spanish.user.email, "en"))?.html)).toBe("en");
  });
});

describe("deliverDue", () => {
  it("sends due rows, passes the idempotency key, and marks them sent", async () => {
    const id = await queue();
    const sender = createMemorySender();
    const summary = await deliverDue({ sender });
    expect(summary).toMatchObject({ claimed: 1, sent: 1, retried: 0, failed: 0 });
    const row = await rowOf(id);
    expect(row).toMatchObject({ status: "sent", attempts: 1, lastError: null });
    expect(row?.sentAt).not.toBeNull();
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({ to: row?.recipient, idempotencyKey: row?.idempotencyKey });
    expect(sender.sent[0]?.text).toBe(row?.text);
    // Sent rows aren't sent again.
    expect(await deliverDue({ sender })).toMatchObject({ claimed: 0 });
  });

  it("blanks a sensitive message's body once it's sent, and keeps the others'", async () => {
    const secret = await notify("signInEmail", {
      to: `ob-${run}@example.com`,
      data: { token: "obTok", code: "246810" },
      idempotencyKey: key(),
      deliver: false,
    });
    if (isError(secret)) throw new Error(String(secret.code));
    const plain = await queue();
    expect((await rowOf(secret.id))?.text).toContain("246810");

    const sender = createMemorySender();
    await deliverDue({ ids: [secret.id, plain], sender });
    expect(sender.sent.find((m) => m.name === "signInEmail")?.text).toContain("246810");

    const sent = await rowOf(secret.id);
    expect(sent).toMatchObject({ status: "sent", html: REDACTED_BODY, text: REDACTED_BODY });
    expect(sent?.subject).not.toContain("246810");
    expect((await rowOf(plain))?.text).toContain("Hello");
  });

  it("backs off after a failure, retries, and fails after the last attempt", async () => {
    const id = await queue();
    const failing = createMemorySender({ fail: () => true });

    const before = Date.now();
    expect(await deliverDue({ sender: failing })).toMatchObject({ claimed: 1, retried: 1 });
    let row = await rowOf(id);
    expect(row).toMatchObject({ status: "pending", attempts: 1 });
    expect(row?.lastError).toContain("failing on purpose");
    // Not due again for about a minute…
    expect(new Date(row?.nextAttemptAt ?? 0).getTime()).toBeGreaterThan(before + 50_000);
    expect(await deliverDue({ sender: failing })).toMatchObject({ claimed: 0 });

    // …then retried; the second wait is longer.
    await makeDue([id]);
    await deliverDue({ sender: failing });
    row = await rowOf(id);
    expect(row).toMatchObject({ status: "pending", attempts: 2 });
    expect(new Date(row?.nextAttemptAt ?? 0).getTime()).toBeGreaterThan(Date.now() + 110_000);

    // A retry that works marks it sent.
    await makeDue([id]);
    const working = createMemorySender();
    expect(await deliverDue({ sender: working })).toMatchObject({ sent: 1 });
    expect(await rowOf(id)).toMatchObject({ status: "sent", attempts: 3 });
    expect(working.sent).toHaveLength(1);

    // A row that keeps failing is marked failed after MAX_ATTEMPTS.
    const doomed = await queue();
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await makeDue([doomed]);
      await deliverDue({ sender: failing });
    }
    expect(await rowOf(doomed)).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS });
    await makeDue([doomed]);
    expect(await deliverDue({ sender: failing })).toMatchObject({ claimed: 0 });
  });

  it("never sends one row twice across concurrent sweeps", async () => {
    const ids = await Promise.all(Array.from({ length: 12 }, () => queue()));
    const sender = createMemorySender({ delayMs: 20 });
    const sweeps = await Promise.all([
      deliverDue({ sender }),
      deliverDue({ sender }),
      deliverDue({ sender }),
    ]);
    const claimed = sweeps.reduce((n, s) => n + (isError(s) ? 0 : s.claimed), 0);
    expect(claimed).toBe(12);
    const keys = sender.sent.map((m) => m.idempotencyKey);
    expect(keys).toHaveLength(12);
    expect(new Set(keys).size).toBe(12);
    const rows = await getDb().select().from(outbox).where(inArray(outbox.id, ids));
    expect(rows.every((r) => r.status === "sent" && r.attempts === 1)).toBe(true);
  });

  it.each(["every due row", "the ids it was given"])(
    "claims no more than its limit of %s, the first due first, whatever the plan",
    async (which) => {
      // By id, the second is due first, the first last.
      const ids: string[] = [];
      for (let i = 0; i < 6; i++) ids.push(await queue());
      ids.sort();
      for (const [i, id] of ids.entries()) {
        await getDb()
          .update(outbox)
          .set({ nextAttemptAt: fromNow(((i || ids.length) - 10) * 60_000) })
          .where(eq(outbox.id, id));
      }
      // Given ids leave out the row due first.
      const given = which === "every due row" ? undefined : ids.filter((_, i) => i !== 1);
      const taken = given ? [2, 3] : [1, 2];

      const sender = createMemorySender();
      const summary = await withRerunPlan(outbox, () => deliverDue({ limit: 2, ids: given, sender }));
      const rows = await Promise.all(ids.map(rowOf));
      expect(rows.map((row) => [row?.status, row?.attempts])).toEqual(
        ids.map((_, i) => (taken.includes(i) ? ["sent", 1] : ["pending", 0])),
      );
      expect(summary).toMatchObject({ claimed: 2, sent: 2 });
      expect(sender.sent).toHaveLength(2);
    },
  );

  it("takes back a row a crashed sweep left sending", async () => {
    const id = await queue();
    await getDb()
      .update(outbox)
      .set({ status: "sending", attempts: 1, claimedAt: sql`now() - interval '11 minutes'` })
      .where(eq(outbox.id, id));
    const sender = createMemorySender();
    expect(await deliverDue({ sender })).toMatchObject({ claimed: 1, sent: 1 });
    expect(await rowOf(id)).toMatchObject({ status: "sent", attempts: 2 });
  });
});

describe("requeueSkipped", () => {
  it("sends a body rewritten after a tried send under a key of its own, and keeps the row's", async () => {
    const id = await queue();
    // The first try may have reached Resend with its answer lost.
    const tried: string[] = [];
    await deliverDue({ sender: createMemorySender({ fail: (m) => (tried.push(m.idempotencyKey), true) }) });
    const because = "putAside";
    await getDb().update(outbox).set({ status: "skipped", lastError: because }).where(eq(outbox.id, id));
    const data = { name: "Avery", message: "Rewritten" };
    expect(await requeueSkipped("testMessage", { id, because, data, language: "en" })).toBe(true);

    const sender = createMemorySender();
    expect(await deliverDue({ sender })).toMatchObject({ sent: 1 });
    expect(sender.sent[0]?.text).toContain("Rewritten");
    expect(tried).toHaveLength(1);
    expect(sender.sent[0]?.idempotencyKey).not.toBe(tried[0]);
    expect((await rowOf(id))?.idempotencyKey).toBe(tried[0]);
  });

  it("sends the same body, put aside after a tried send, under the key it was tried with", async () => {
    const id = await queue();
    const tried: string[] = [];
    await deliverDue({ sender: createMemorySender({ fail: (m) => (tried.push(m.idempotencyKey), true) }) });
    // Put aside as a withdrawal does: its body emptied.
    const because = "putAside";
    await getDb()
      .update(outbox)
      .set({ status: "skipped", lastError: because, html: "", text: "" })
      .where(eq(outbox.id, id));
    expect(await requeueSkipped("testMessage", { id, because, data, language: "en" })).toBe(true);

    const sender = createMemorySender();
    expect(await deliverDue({ sender })).toMatchObject({ sent: 1 });
    expect(tried).toHaveLength(1);
    expect(sender.sent[0]?.idempotencyKey).toBe(tried[0]);
  });
});

describe("a message's expiry", () => {
  it("stores it, and none when left out", async () => {
    const expiresAt = fromNow(3_600_000);
    const row = await rowOf(await queue({ expiresAt }));
    expect(new Date(row?.expiresAt ?? 0).toISOString()).toBe(expiresAt);
    expect((await rowOf(await queue()))?.expiresAt).toBeNull();
  });

  it("skips a row past its expiry and sends nothing", async () => {
    const id = await queue({ expiresAt: fromNow(-1_000) });
    const sender = createMemorySender();
    expect(await deliverDue({ sender })).toMatchObject({ claimed: 1, sent: 0, skipped: 1, expired: 1 });
    expect(sender.sent).toHaveLength(0);
    const row = await rowOf(id);
    expect(row).toMatchObject({ status: "skipped", lastError: "expired" });
    expect(row?.sentAt).not.toBeNull();
    await makeDue([id]);
    expect(await deliverDue({ sender })).toMatchObject({ claimed: 0 });
  });

  it("skips a row a crashed sweep left sending, once it has expired", async () => {
    const id = await queue({ expiresAt: fromNow(-1_000) });
    await getDb()
      .update(outbox)
      .set({ status: "sending", attempts: 1, claimedAt: sql`now() - interval '11 minutes'` })
      .where(eq(outbox.id, id));
    const sender = createMemorySender();
    expect(await deliverDue({ sender })).toMatchObject({ claimed: 1, expired: 1 });
    expect(sender.sent).toHaveLength(0);
    expect(await rowOf(id)).toMatchObject({ status: "skipped", lastError: "expired" });
  });

  it("sends a row whose expiry is still ahead", async () => {
    const id = await queue({ expiresAt: fromNow(3_600_000) });
    const sender = createMemorySender();
    expect(await deliverDue({ sender })).toMatchObject({ sent: 1, expired: 0 });
    expect(sender.sent).toHaveLength(1);
    expect(await rowOf(id)).toMatchObject({ status: "sent", lastError: null });
  });

  it("skips a failed send whose next try would fall after its expiry", async () => {
    // The first retry waits a minute; this row has thirty seconds left.
    const id = await queue({ expiresAt: fromNow(30_000) });
    const failing = createMemorySender({ fail: () => true });
    expect(await deliverDue({ sender: failing })).toMatchObject({
      claimed: 1,
      retried: 0,
      skipped: 1,
      expired: 1,
    });
    expect(await rowOf(id)).toMatchObject({ status: "skipped", lastError: "expired", attempts: 1 });
    await makeDue([id]);
    expect(await deliverDue({ sender: failing })).toMatchObject({ claimed: 0 });
  });

  it("retries a failed send while the next try is before its expiry", async () => {
    const expiresAt = fromNow(3_600_000);
    const id = await queue({ expiresAt });
    const failing = createMemorySender({ fail: () => true });
    expect(await deliverDue({ sender: failing })).toMatchObject({ retried: 1, expired: 0 });
    const row = await rowOf(id);
    expect(row).toMatchObject({ status: "pending", attempts: 1 });
    expect(new Date(row?.nextAttemptAt ?? 0).getTime()).toBeLessThan(Date.parse(expiresAt));
  });

  it("retries a failed send with no expiry as before", async () => {
    const id = await queue();
    const failing = createMemorySender({ fail: () => true });
    expect(await deliverDue({ sender: failing })).toMatchObject({ retried: 1, skipped: 0, expired: 0 });
    expect(await rowOf(id)).toMatchObject({ status: "pending", attempts: 1 });
  });

  it("is purged like any other skipped row", async () => {
    const old = await queue({ expiresAt: fromNow(-1_000) });
    const recent = await queue({ expiresAt: fromNow(-1_000) });
    await deliverDue({ ids: [old, recent], sender: createMemorySender() });
    await getDb()
      .update(outbox)
      .set({ sentAt: sql`now() - interval '31 days'` })
      .where(eq(outbox.id, old));
    await purgeSent();
    expect(await rowOf(old)).toBeUndefined();
    expect(await rowOf(recent)).toMatchObject({ status: "skipped", lastError: "expired" });
  });
});

describe("mail of a deleted group", () => {
  /** A group, a way to delete it, and one of its reminders waiting to go. */
  const setup = async () => {
    const owner = await createUser("ob-owner");
    const { group } = await createGroup(owner);
    const id = await queue();
    const reminderKey = `reminder:${owner.user.id}:${group.id}:entry:${randomUUID()}:60:x`;
    await getDb().update(outbox).set({ idempotencyKey: reminderKey }).where(eq(outbox.id, id));
    const remove = async () => {
      ok(await careGroupService.remove(owner.ctx, { groupId: group.id, confirmName: group.name }));
    };
    return { id, remove };
  };

  /** Deletes the group while the message is being sent, then sends or fails it. */
  const deletingSender = (remove: () => Promise<void>, fail: boolean) => {
    const inner = createMemorySender({ fail: () => fail });
    const sender: typeof inner = {
      ...inner,
      send: async (message) => {
        await remove();
        return inner.send(message);
      },
    };
    return { sender, inner };
  };

  const stall = (id: string) =>
    getDb()
      .update(outbox)
      .set({ status: "sending", attempts: 1, claimedAt: sql`now() - interval '11 minutes'` })
      .where(eq(outbox.id, id));

  it("never sends again what a crashed sweep left sending", async () => {
    const { id, remove } = await setup();
    await stall(id);
    await remove();
    expect((await rowOf(id))?.status).toBe("sending");

    const sender = createMemorySender();
    expect(await deliverDue({ ids: [id], sender })).toMatchObject({ claimed: 1, sent: 0, expired: 1 });
    expect(sender.sent).toHaveLength(0);
    expect(await rowOf(id)).toMatchObject({ status: "skipped", lastError: "expired" });
  });

  it("never sends again a send that fails after the deletion", async () => {
    const { id, remove } = await setup();
    const { sender } = deletingSender(remove, true);
    // The claim read the row before the deletion, so it goes back to pending…
    expect(await deliverDue({ ids: [id], sender })).toMatchObject({ claimed: 1, retried: 1 });
    expect(await rowOf(id)).toMatchObject({ status: "pending" });

    // …and the next claim reads the expiry the deletion set.
    await makeDue([id]);
    const next = createMemorySender();
    expect(await deliverDue({ ids: [id], sender: next })).toMatchObject({ claimed: 1, sent: 0, expired: 1 });
    expect(next.sent).toHaveLength(0);
    expect(await rowOf(id)).toMatchObject({ status: "skipped", lastError: "expired" });
  });

  it("records a send that succeeds after the deletion, whole, with the provider's id", async () => {
    const { id, remove } = await setup();
    const { sender, inner } = deletingSender(remove, false);
    expect(await deliverDue({ ids: [id], sender })).toMatchObject({ claimed: 1, sent: 1 });
    expect(inner.sent[0]?.text).toContain("Hello");
    const row = await rowOf(id);
    expect(row).toMatchObject({ status: "sent", lastError: null });
    expect(row?.providerMessageId).not.toBeNull();
    expect(row?.sentAt).not.toBeNull();
  });

  it("still sends another group's, and takes back its stale claim", async () => {
    const { remove } = await setup();
    const other = await setup();
    await stall(other.id);
    const before = await rowOf(other.id);
    await remove();
    expect(await rowOf(other.id)).toEqual(before);
    const sender = createMemorySender();
    expect(await deliverDue({ ids: [other.id], sender })).toMatchObject({ claimed: 1, sent: 1 });
    expect(sender.sent[0]?.text).toContain("Hello");
  });
});

describe("purgeSent", () => {
  it("removes sent rows older than 30 days, and keeps newer and unsent ones", async () => {
    const [old, recent, pending] = [await queue(), await queue(), await queue()];
    await deliverDue({ ids: [old, recent], sender: createMemorySender() });
    await getDb()
      .update(outbox)
      .set({ sentAt: sql`now() - interval '31 days'` })
      .where(eq(outbox.id, old));
    await getDb()
      .update(outbox)
      .set({ createdAt: sql`now() - interval '40 days'` })
      .where(eq(outbox.id, pending));

    const purged = await purgeSent();
    expect(purged).toBeGreaterThanOrEqual(1);
    expect(await rowOf(old)).toBeUndefined();
    expect(await rowOf(recent)).toMatchObject({ status: "sent" });
    expect(await rowOf(pending)).toMatchObject({ status: "pending" });
  });
});

describe("purgeSent on rows with no sent_at", () => {
  /** A row of this status, last changed this many days ago, that never got a `sent_at`. */
  const unsent = async (status: (typeof outbox.$inferSelect)["status"], days: number) => {
    const id = await queue();
    const at = sql`now() - make_interval(days => ${days})`;
    await getDb()
      .update(outbox)
      .set({ status, sentAt: null, createdAt: sql`now() - interval '90 days'`, updatedAt: at })
      .where(eq(outbox.id, id));
    return id;
  };

  it("removes an old row by its last change, and keeps a recent one", async () => {
    const old = await Promise.all(
      (["skipped", "sent", "bounced", "complained"] as const).map((status) => unsent(status, 31)),
    );
    const recent = await unsent("skipped", 29);
    await purgeSent({ maxBatches: 1000 });
    for (const id of old) expect(await rowOf(id)).toBeUndefined();
    expect(await rowOf(recent)).toMatchObject({ status: "skipped", sentAt: null });
  });

  it("keeps pending, sending and failed rows of the same age", async () => {
    const statuses = ["pending", "sending", "failed"] as const;
    const ids = await Promise.all(statuses.map((status) => unsent(status, 31)));
    await purgeSent({ maxBatches: 1000 });
    for (const [i, id] of ids.entries()) expect(await rowOf(id)).toMatchObject({ status: statuses[i] });
  });

  it("goes by sent_at when there is one, however old the last change", async () => {
    const id = await unsent("sent", 31);
    await getDb()
      .update(outbox)
      .set({ sentAt: sql`now()`, updatedAt: sql`now() - interval '31 days'` })
      .where(eq(outbox.id, id));
    await purgeSent({ maxBatches: 1000 });
    expect(await rowOf(id)).toMatchObject({ status: "sent" });
  });

  it("takes them in batches, oldest first, before the rows with a sent_at and within the same cap", async () => {
    await purgeSent({ maxBatches: 1000 });
    const [d33, d50, d34, d32] = [
      await unsent("skipped", 33),
      await unsent("skipped", 50),
      await queue(),
      await queue(),
    ];
    for (const [id, days] of [
      [d34, 34],
      [d32, 32],
    ] as const)
      await getDb()
        .update(outbox)
        .set({ status: "sent", sentAt: sql`now() - make_interval(days => ${days})` })
        .where(eq(outbox.id, id));
    for (const next of [d50, d33, d34, d32]) {
      expect(await rowOf(next)).toBeDefined();
      expect(await purgeSent({ batchSize: 1, maxBatches: 1 })).toBe(1);
      expect(await rowOf(next)).toBeUndefined();
    }
  });
});

describe("purgeFailed", () => {
  const aged = async (status: (typeof outbox.$inferSelect)["status"], days: number) => {
    const id = await queue();
    await getDb()
      .update(outbox)
      .set({ status, updatedAt: sql`now() - make_interval(days => ${days})` })
      .where(eq(outbox.id, id));
    return id;
  };

  it("removes a failed row over 30 days old, and keeps a newer failed row and a pending one", async () => {
    const [old, recent, pending] = [
      await aged("failed", 31),
      await aged("failed", 29),
      await aged("pending", 31),
    ];
    expect(await purgeFailed({ maxBatches: 1000 })).toBeGreaterThanOrEqual(1);
    expect(await rowOf(old)).toBeUndefined();
    expect(await rowOf(recent)).toMatchObject({ status: "failed" });
    expect(await rowOf(pending)).toMatchObject({ status: "pending" });
  });

  it("takes them oldest first within the cap", async () => {
    await purgeFailed({ maxBatches: 1000 });
    const [d33, d50] = [await aged("failed", 33), await aged("failed", 50)];
    expect(await purgeFailed({ batchSize: 1, maxBatches: 1 })).toBe(1);
    expect(await rowOf(d50)).toBeUndefined();
    expect(await rowOf(d33)).toBeDefined();
  });
});

describe("purgeSent in batches", () => {
  /** `n` sent rows 31 days old and one sent just now, with no other old row in the table. */
  const oldRows = async (n: number) => {
    await drain();
    const ids = await Promise.all(Array.from({ length: n }, () => queue()));
    const recent = await queue();
    await getDb()
      .update(outbox)
      .set({ status: "sent", sentAt: sql`now() - interval '31 days'` })
      .where(inArray(outbox.id, ids));
    await getDb()
      .update(outbox)
      .set({ status: "sent", sentAt: sql`now()` })
      .where(eq(outbox.id, recent));
    const left = async () =>
      (await getDb().select({ id: outbox.id }).from(outbox).where(inArray(outbox.id, ids))).length;
    return { recent, left };
  };
  const drain = async () => {
    const purged = await purgeSent({ maxBatches: 1000 });
    if (isError(purged)) throw purged;
  };

  it("removes more rows than a batch holds, and keeps newer ones", async () => {
    const { recent, left } = await oldRows(5);
    expect(await purgeSent({ batchSize: 2 })).toBe(5);
    expect(await left()).toBe(0);
    expect(await rowOf(recent)).toMatchObject({ status: "sent" });
  });

  it("stops at the run's cap, and the next run takes the rest", async () => {
    const { recent, left } = await oldRows(6);
    expect(await purgeSent({ batchSize: 2, maxBatches: 2 })).toBe(4);
    expect(await left()).toBe(2);
    expect(await purgeSent({ batchSize: 2, maxBatches: 2 })).toBe(2);
    expect(await left()).toBe(0);
    expect(await rowOf(recent)).toMatchObject({ status: "sent" });
  });
});

describe("/api/cron/outbox", () => {
  const secret = `cron-${run}`;
  const request = (authorization?: string) =>
    new Request("http://localhost/api/cron/outbox", {
      headers: authorization ? { authorization } : {},
    });

  it("refuses a missing or wrong secret without sending", async () => {
    const id = await queue();
    const sender = createMemorySender();
    expect((await handleOutboxCron(request(), { secret, sender })).status).toBe(401);
    expect((await handleOutboxCron(request("Bearer nope"), { secret, sender })).status).toBe(401);
    expect((await handleOutboxCron(request(secret), { secret, sender })).status).toBe(401);
    // No secret configured: everything is refused.
    expect((await handleOutboxCron(request(`Bearer ${secret}`), { secret: "", sender })).status).toBe(503);
    expect(sender.sent).toHaveLength(0);
    expect(await rowOf(id)).toMatchObject({ status: "pending" });
  });

  it("delivers due rows with the right secret", async () => {
    const id = await queue();
    const sender = createMemorySender();
    const res = await handleOutboxCron(request(`Bearer ${secret}`), { secret, sender });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ claimed: 1, sent: 1, failed: 0 });
    expect(await rowOf(id)).toMatchObject({ status: "sent" });
  });
});
