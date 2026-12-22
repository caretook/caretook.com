import type { FileAudience, StoredDocumentKind } from "../../domain";

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createWorld, ok } from "../../../test/fixtures";
import { GROUP_ROLE_NAMES, isManagerRole } from "../../constants/roles";
import {
  ENTRY_FILE_KIND,
  FILE_AUDIENCES,
  NOTE_FILE_KIND,
  STORED_DOCUMENT_KINDS,
  fileVisibleTo,
} from "../../domain";
import { providerService, timelineEntryService } from "../../services";
import { getDb } from "../client";
import { recipientDocumentSchema } from "../schema";
import { SYNC_CONFIG_PATH } from "./applyRoles";
import { parseYaml } from "./syncConfig";

// Which recipient_document rows reach each member's device, as PowerSync
// evaluates the real sync-config.yaml: every stream's queries on the table,
// with their `with` parameter queries inlined and the member as
// `auth.user_id()`, run on the test database. Together the streams must
// give each role exactly the files `fileVisibleTo` lets it see, for every
// kind and audience, and never a pending one. Fictional data.

type Stream = { with?: Record<string, string>; query?: string; queries?: string[] };

const streams = () =>
  (parseYaml(readFileSync(SYNC_CONFIG_PATH, "utf8")) as { streams: Record<string, Stream> }).streams;

/** `query` with the member's id for `auth.user_id()` (a fixture's UUID, so safe to inline). */
const asMember = (query: string, userId: string) => {
  if (!/^[0-9a-f-]{36}$/.test(userId)) throw new Error("not a UUID");
  const out = query.replaceAll("auth.user_id()", `'${userId}'`);
  if (out.includes("auth.")) throw new Error(`unexpected auth parameter in ${query}`);
  return out;
};

/** A stream's parameter query `name`, run for `userId`: the group ids it gives. */
const paramGroups = async (stream: string, name: string, userId: string) => {
  const query = streams()[stream]?.with?.[name];
  if (!query) throw new Error(`no ${stream}.${name}`);
  const rows = await getDb().execute<{ group_id: string }>(sql.raw(asMember(query, userId)));
  return rows.rows.map((r) => r.group_id);
};

/** The recipient_document ids every stream together sends `userId`'s device. */
const documentIdsFor = async (userId: string) => {
  const ids = new Set<string>();
  for (const stream of Object.values(streams())) {
    const queries = stream.queries ?? (stream.query ? [stream.query] : []);
    for (const query of queries.filter((q) => /\bFROM recipient_document\b/.test(q))) {
      let inlined = query;
      for (const [name, param] of Object.entries(stream.with ?? {}))
        inlined = inlined.replaceAll(new RegExp(`\\bIN ${name}\\b`, "g"), `IN (${param})`);
      const rows = await getDb().execute<{ id: string }>(
        sql.raw(`SELECT id FROM (${asMember(inlined, userId)}) AS streamed`),
      );
      for (const r of rows.rows) ids.add(r.id);
    }
  }
  return ids;
};

describe("the recipient_document streams", () => {
  const members = ["admin", "caretaker", "viewer", "easy_helper", "easy_viewer"] as const;
  let world: Awaited<ReturnType<typeof createWorld<typeof members>>>;
  const files: { id: string; kind: StoredDocumentKind; audience: FileAudience; ready: boolean }[] = [];

  beforeAll(async () => {
    world = await createWorld({ members });
    const { u, groupId, recipient } = world;
    const entry = ok(
      await timelineEntryService.create(u.owner.ctx, {
        groupId,
        kind: "note",
        title: "Rash on the left arm",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    );
    if (!entry) throw new Error("Fixture failed: note not readable");
    const provider = ok(
      await providerService.create(u.owner.ctx, { groupId, type: "clinician", name: "Dr. Imogen Vale" }),
    );
    if (!provider) throw new Error("Fixture failed: provider not readable");
    for (const kind of STORED_DOCUMENT_KINDS)
      for (const audience of FILE_AUDIENCES)
        for (const ready of [true, false]) {
          const id = randomUUID();
          files.push({ id, kind, audience, ready });
          await getDb()
            .insert(recipientDocumentSchema)
            .values({
              id,
              groupId,
              recipientId: recipient.id,
              kind,
              entryId: kind === ENTRY_FILE_KIND ? entry.id : null,
              providerId: kind === NOTE_FILE_KIND ? provider.id : null,
              name: `${kind} ${audience}`,
              mime: "application/pdf",
              fileBytes: 100,
              fileKey: randomUUID(),
              wrappedKey: "wrapped-file-key",
              state: ready ? "ready" : "pending",
              audience,
              createdBy: u.owner.user.id,
              updatedBy: u.owner.user.id,
            });
        }
  });

  it("give each role exactly the ready files fileVisibleTo lets it see", async () => {
    for (const role of GROUP_ROLE_NAMES) {
      const expected = files
        .filter((f) => f.ready && fileVisibleTo(f, role))
        .map((f) => `${f.kind} ${f.audience}`)
        .sort();
      const got = await documentIdsFor(world.u[role].user.id);
      const streamed = files
        .filter((f) => got.has(f.id))
        .map((f) => `${f.kind} ${f.audience}${f.ready ? "" : " pending"}`)
        .sort();
      expect({ role, streamed }).toEqual({ role, streamed: expected });
    }
  });

  it("send manager_groups to owners and admins only", async () => {
    for (const role of GROUP_ROLE_NAMES) {
      const groups = await paramGroups("care_group_managers", "manager_groups", world.u[role].user.id);
      expect({ role, groups }).toEqual({ role, groups: isManagerRole(role) ? [world.groupId] : [] });
    }
  });
});
