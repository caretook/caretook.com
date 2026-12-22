import type { SyncDb } from "~/lib/sync";
import type { UploadCall, UploadInput } from "~/lib/sync/uploader";

import { ENTRY_MEMBER_COPY_METADATA } from "@caretook/data/domain";
import { OWN_DOSE_COPY_METADATA } from "@caretook/data/schema";
import { ORPCError } from "@orpc/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { UploadFailedError, uploadQueued } from "~/lib/sync/uploader";
import { SET_ASIDE_SPAN_MS, SET_ASIDE_TRIES, tryCounter } from "~/lib/sync/uploadTries";
import { openTestDatabase, syncDown } from "../../../test/database";
import { flattenFixtures, fx, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../test/fixtures";
import { unsavedLines } from "./unsavedChanges";
import { loadUnsaved, retryUnsaved } from "./unsavedChanges.sync";

// Try again (B-1278): a write the server couldn't process is set aside by the
// uploader, then resent by `retryUnsaved` with the same ops, each with the
// metadata and the `write` id of its first send.

const AT = "2027-06-09T12:00:00.000000Z";
const id = (n: number) => `0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c41${n.toString().padStart(2, "0")}`;
const [NOTE, LINK, OTHER_LINK, DOSE, MEDICATION] = [id(1), id(2), id(3), id(4), id(5)];

let db: SyncDb;

beforeEach(async () => {
  db = await openTestDatabase(TEST_USER.id);
  await syncDown(
    db,
    flattenFixtures([
      fx.group(),
      fx.recipient(),
      fx.dose({ id: DOSE, medicationId: MEDICATION, createdBy: TEST_USER.id }),
    ]),
  );
});

afterEach(async () => {
  await db.powersync.close();
});

/** A server that can't process anything (as `sync.upload` answers: `failed`, then stop) until `up`. */
const server = () => {
  const sent: UploadInput["ops"][] = [];
  const state = { up: false };
  const call: UploadCall = ({ ops }) => {
    sent.push(ops);
    return Promise.resolve({
      results: state.up
        ? ops.map((op) => ({ id: op.id, status: "applied" as const }))
        : [{ id: ops[0]!.id, status: "failed" as const, code: "sync:failed" }],
    });
  };
  return { call, sent, state };
};

/** One save: a note, two copied people (flagged), and this member's dose undone (flagged on upload). */
const queueWrite = () =>
  db.powersync.writeTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
       VALUES (?, ?, ?, 'note', ?, 'Fictional walk')`,
      [NOTE, TEST_GROUP.id, TEST_RECIPIENT.id, AT],
    );
    for (const link of [LINK, OTHER_LINK])
      await tx.execute(
        `INSERT INTO timeline_entry_member (id, group_id, entry_id, role, user_id, _metadata)
         VALUES (?, ?, ?, 'with', ?, ?)`,
        [link, TEST_GROUP.id, NOTE, TEST_USER.id, ENTRY_MEMBER_COPY_METADATA],
      );
    await tx.execute("UPDATE timeline_entry SET deleted_at = ?, updated_at = ? WHERE id = ?", [AT, AT, DOSE]);
  });

/** Upload until the write is set aside. */
const setAside = async (call: UploadCall) => {
  let value: string | null = null;
  const tries = tryCounter({ read: () => value, write: (v) => void (value = v) });
  let clock = Date.UTC(2027, 5, 9, 12);
  for (let i = 1; i < SET_ASIDE_TRIES; i++) {
    await expect(uploadQueued(db.powersync, call, { tries, now: () => clock })).rejects.toBeInstanceOf(
      UploadFailedError,
    );
    clock += SET_ASIDE_SPAN_MS;
  }
  await uploadQueued(db.powersync, call, { tries, now: () => clock });
  return (await loadUnsaved(db)).map((r) => r.id);
};

describe("Try again on a set-aside write", () => {
  test("sends each op with the metadata, write and key of the first send, and what's applied leaves the list", async () => {
    await queueWrite();
    const { call, sent, state } = server();
    const ids = await setAside(call);
    expect(ids).toHaveLength(4);
    const first = sent[0]!;
    expect(first.map((op) => [op.id, op.metadata])).toEqual([
      [NOTE, undefined],
      [LINK, ENTRY_MEMBER_COPY_METADATA],
      [OTHER_LINK, ENTRY_MEMBER_COPY_METADATA],
      [DOSE, OWN_DOSE_COPY_METADATA],
    ]);
    const writes = new Set(first.map((op) => op.write));
    expect([...writes]).toEqual([expect.any(Number)]);
    expect(new Set(first.map((op) => op.key)).size).toBe(4);

    sent.length = 0;
    state.up = true;
    await retryUnsaved(db, ids, call);
    expect(sent).toEqual([first]);
    expect(await loadUnsaved(db)).toEqual([]);
  });

  test("a record with no metadata and no key sends neither", async () => {
    await queueWrite();
    const { call, sent, state } = server();
    const ids = await setAside(call);
    // As a record kept before the columns.
    await db.powersync.execute("UPDATE unsaved_change SET metadata = NULL, upload_key = NULL");
    sent.length = 0;
    state.up = true;
    await retryUnsaved(db, ids, call);
    expect(sent[0]).toHaveLength(4);
    for (const op of sent[0]!) {
      expect(op).not.toHaveProperty("metadata");
      expect(op).not.toHaveProperty("key");
    }
    expect(await loadUnsaved(db)).toEqual([]);
  });

  test("a write set aside in a resend, one write at a time, keeps its flags too", async () => {
    await queueWrite();
    await db.powersync.execute("UPDATE care_group SET name = 'Fictional group' WHERE id = ?", [
      TEST_GROUP.id,
    ]);
    const { call, sent, state } = server();
    // The batch is malformed as a whole; alone, the save fails and the rename applies.
    const ids = await setAside(({ ops }) => {
      if (ops.length > 4) return Promise.reject(new ORPCError("BAD_REQUEST"));
      if (ops.length === 1) return Promise.resolve({ results: [{ id: ops[0]!.id, status: "applied" }] });
      return call({ ops });
    });
    const first = sent[0]!;
    expect(first.map((op) => op.id)).toEqual([NOTE, LINK, OTHER_LINK, DOSE]);
    expect(first.map((op) => op.metadata)).toEqual([
      undefined,
      ENTRY_MEMBER_COPY_METADATA,
      ENTRY_MEMBER_COPY_METADATA,
      OWN_DOSE_COPY_METADATA,
    ]);
    sent.length = 0;
    state.up = true;
    await retryUnsaved(db, ids, call);
    expect(sent).toEqual([first]);
  });
});

describe("Try again that fails again", () => {
  const ROW = id(6);
  const LINE = `medication:${ROW}`;
  type Answer = "applied" | "rejected" | "failed";
  type Kept = { row?: string; at: string; write?: number | null; seq?: number; line?: string };

  /** A set-aside record, as the uploader keeps one; its dose names it. */
  const keep = (dose: string, { row = ROW, at, write = null, seq = 0, line = LINE }: Kept) =>
    db.powersync.execute(
      `INSERT INTO unsaved_change (id, recorded_at, table_name, row_id, op, data, code, outcome, line_key, write_id, write_seq)
       VALUES (uuid(), ?, 'medication', ?, 'PATCH', ?, 'sync:failed', 'set_aside', ?, ?, ?)`,
      [at, row, JSON.stringify({ dose }), line, write, seq],
    );

  /** A server answering each write by its dose, stopping at the first `failed`, as `sync.upload` does. */
  const answering = (answers: Record<string, Answer>, meanwhile?: () => Promise<unknown>) => {
    const sent: unknown[][] = [];
    const call: UploadCall = async ({ ops }) => {
      sent.push(ops.map((op) => op.data?.dose));
      await meanwhile?.();
      const results: Awaited<ReturnType<UploadCall>>["results"] = [];
      for (const op of ops) {
        const status = answers[String(op.data?.dose)] ?? "applied";
        if (status === "failed") return { results: [...results, { id: op.id, status, code: "sync:failed" }] };
        results.push(
          status === "applied"
            ? { id: op.id, status }
            : { id: op.id, status, code: "medicationService:notFound" },
        );
      }
      return { results };
    };
    return { call, sent };
  };

  /** Try a line again by every record it lists, as the page does. */
  const tryAgain = async (call: UploadCall) =>
    retryUnsaved(
      db,
      (await loadUnsaved(db)).map((r) => r.id),
      call,
    );

  /** The second Try again's ops, by dose. */
  const sentNext = async () => {
    const { call, sent } = answering({});
    await tryAgain(call);
    return sent;
  };

  const OLD = "2027-06-09T09:00:00.000Z";
  const NEWER = "2027-06-09T10:00:00.000Z";
  const NEWEST = "2027-06-09T11:00:00.000Z";

  test("a two-op write keeps its order on the next Try again, at the try's time", async () => {
    await db.powersync.writeTransaction(async (tx) => {
      await tx.execute(
        `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, occurred_at, title)
         VALUES (?, ?, ?, 'note', ?, 'Fictional walk')`,
        [NOTE, TEST_GROUP.id, TEST_RECIPIENT.id, AT],
      );
      await tx.execute("UPDATE timeline_entry SET deleted_at = ?, updated_at = ? WHERE id = ?", [
        AT,
        AT,
        DOSE,
      ]);
    });
    const { call, sent, state } = server();
    const ids = await setAside(call);
    const first = sent[0]!;
    expect(first.map((op) => [op.op, op.id])).toEqual([
      ["PUT", NOTE],
      ["PATCH", DOSE],
    ]);
    await db.powersync.execute("UPDATE unsaved_change SET recorded_at = ?", [OLD]);

    sent.length = 0;
    await retryUnsaved(db, ids, call);
    const kept = await loadUnsaved(db);
    state.up = true;
    await retryUnsaved(db, ids, call);
    expect(sent).toEqual([first, first]);
    const times = new Set(kept.map((r) => r.recordedAt));
    expect([...times]).toEqual([expect.not.stringMatching(/^2027-06-09T09:00/)]);
    expect(unsavedLines(kept)).toMatchObject([
      { table: "timeline_entry", op: "PUT", label: "Fictional walk", count: 2, outcome: "set_aside" },
    ]);
    expect(await loadUnsaved(db)).toEqual([]);
  });

  test("an older write stays before the newer ones of its line, and what was applied leaves", async () => {
    await keep("1 mg", { at: OLD, write: 1 });
    await keep("2 mg", { at: NEWER, write: 2 });
    await keep("3 mg", { at: NEWEST, write: 3 });
    const { call, sent } = answering({ "2 mg": "failed" });
    await tryAgain(call);
    await tryAgain(call);
    expect(sent).toEqual([
      ["1 mg", "2 mg", "3 mg"],
      ["2 mg", "3 mg"],
    ]);
    expect(await sentNext()).toEqual([["2 mg", "3 mg"]]);
  });

  test("a write set aside on the line while the request is out stays after it", async () => {
    await keep("1 mg", { at: OLD, write: 1 });
    const { call } = answering({ "1 mg": "failed" }, () => keep("2 mg", { at: NEWER, write: 2 }));
    await tryAgain(call);
    expect(await sentNext()).toEqual([["1 mg", "2 mg"]]);
  });

  test("another line's records keep their time", async () => {
    await keep("1 mg", { at: OLD, write: 1 });
    const [tried] = await loadUnsaved(db);
    await keep("9 mg", { row: id(7), line: `medication:${id(7)}`, at: OLD, write: 9 });
    await retryUnsaved(db, [tried!.id], answering({ "1 mg": "failed" }).call);
    const other = (await loadUnsaved(db)).find((r) => r.rowId === id(7));
    expect(other?.recordedAt).toBe(OLD);
  });

  test("a refusal before the failure stays listed with its reason, and only the rest goes again", async () => {
    await keep("1 mg", { at: OLD, write: 1 });
    await keep("2 mg", { at: NEWER, write: 2 });
    await keep("3 mg", { at: NEWEST, write: 3 });
    await tryAgain(answering({ "1 mg": "rejected", "2 mg": "failed" }).call);
    expect(unsavedLines(await loadUnsaved(db))).toMatchObject([{ outcome: "set_aside", count: 3 }]);
    expect(await sentNext()).toEqual([["2 mg", "3 mg"]]);
    const left = unsavedLines(await loadUnsaved(db));
    expect(left).toMatchObject([{ code: "medicationService:notFound", outcome: "refused", count: 1 }]);
    expect(await sentNext()).toEqual([]);
  });

  test("a failure stops the line: a later request's newer writes wait", async () => {
    const doses = Array.from({ length: 101 }, (_, i) => `${i} mg`);
    const start = Date.parse(OLD);
    for (const [i, dose] of doses.entries())
      await keep(dose, { at: new Date(start + i).toISOString(), write: i });
    const { call, sent } = answering({ "0 mg": "failed" });
    await tryAgain(call);
    expect(sent).toEqual([doses.slice(0, 100)]);
    expect(await sentNext()).toEqual([doses.slice(0, 100), doses.slice(100)]);
  });

  test("a write whose records already sort apart goes in its op order", async () => {
    // As an earlier version left it: only the first record moved to the try's time.
    await keep("1 mg", { row: id(8), line: "write:7", at: NEWER, write: 7, seq: 0 });
    await keep("2 mg", { row: id(9), line: "write:7", at: OLD, write: 7, seq: 1 });
    expect(await sentNext()).toEqual([["1 mg", "2 mg"]]);
  });
});
