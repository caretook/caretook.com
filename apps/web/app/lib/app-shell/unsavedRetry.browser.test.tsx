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
  test("sends each op with the metadata and write of the first send, and what's applied leaves the list", async () => {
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

    // Still failing: it stays, flags and all, for the next try.
    sent.length = 0;
    await retryUnsaved(db, ids, call);
    expect(sent).toEqual([first]);
    expect(await loadUnsaved(db)).toHaveLength(4);

    sent.length = 0;
    state.up = true;
    await retryUnsaved(db, ids, call);
    expect(sent).toEqual([first]);
    expect(await loadUnsaved(db)).toEqual([]);
  });

  test("a record with no metadata sends none", async () => {
    await queueWrite();
    const { call, sent, state } = server();
    const ids = await setAside(call);
    // As a record kept before the column.
    await db.powersync.execute("UPDATE unsaved_change SET metadata = NULL");
    sent.length = 0;
    state.up = true;
    await retryUnsaved(db, ids, call);
    expect(sent[0]).toHaveLength(4);
    for (const op of sent[0]!) expect(op).not.toHaveProperty("metadata");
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
