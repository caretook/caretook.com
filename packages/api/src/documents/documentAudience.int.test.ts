import type { Api } from "../testing";

import {
  asLocalFileStore,
  careGroupModel,
  exportService,
  fileStore,
  providerService,
  recipientDocumentModel,
  timelineEntryService,
  writeLocal,
} from "@caretook/data";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorld, ok, system } from "../../../data/test/fixtures";
import { clientFor, codesOf } from "../testing";

// A file's audience through the API: where `begin` starts it, who may pick or
// change which level, and that every read (links, the model's list, the
// export) leaves out a member the audience leaves out.

beforeEach(async () => {
  vi.stubEnv("FILES_DIR", await mkdtemp(join(tmpdir(), "document-audience-int-")));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const storeDir = () => asLocalFileStore(fileStore())!.dir;
const keyOf = (url: string) => new URL(url, "http://x").pathname.split("/").pop()!;
const NOT_ALLOWED = "FORBIDDEN:documentService:audienceNotAllowed";
const NOT_FOUND = "NOT_FOUND:documentService:notFound";

type Audience = "everyone" | "writers" | "admins";

const world = async () => {
  const w = await createWorld({ members: ["admin", "caretaker", "viewer", "easy_helper"] });
  const api = (key: keyof typeof w.u) => clientFor(w.u[key].ctx.authUser);
  const note = async (by: keyof typeof w.u) =>
    ok(
      await timelineEntryService.create(w.u[by].ctx, {
        groupId: w.groupId,
        kind: "note",
        title: "Rash on the left arm",
        occurredAt: "2026-11-17T12:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    )!.id;
  const starts = async (documentAudience: Audience, entryFileAudience: Audience) =>
    ok(
      await careGroupModel.update({
        ...system,
        filter: { id: { type: "eq", value: w.groupId } },
        data: { documentAudience, entryFileAudience },
      }),
    );
  const begin = (
    by: Api,
    {
      kind = "directive",
      entryId,
      providerId,
      audience,
      previewBytes = null,
    }: {
      kind?: "id" | "directive";
      entryId?: string;
      providerId?: string;
      audience?: Audience;
      previewBytes?: number | null;
    },
  ) =>
    by.documents.begin({
      id: randomUUID(),
      groupId: w.groupId,
      kind: entryId ? "entry" : providerId ? "note" : kind,
      entryId,
      noteOf: providerId ? { subject: "provider", id: providerId } : undefined,
      name: "Care plan",
      mime: "image/jpeg",
      fileBytes: 300,
      previewBytes,
      wrappedKey: "wrapped-file-key",
      audience,
    });
  /** Begin, store the declared bytes, and confirm: the ready document. */
  const add = async (by: Api, options: Parameters<typeof begin>[1] = {}) => {
    const started = await begin(by, options);
    await writeLocal(storeDir(), keyOf(started.fileUploadUrl), new Uint8Array(300));
    if (started.previewUploadUrl)
      await writeLocal(
        storeDir(),
        keyOf(started.previewUploadUrl),
        new Uint8Array(started.document.previewBytes!),
      );
    return by.documents.confirm({ id: started.document.id });
  };
  /** The ids of the group's documents `who` lists through the model. */
  const listed = async (who: keyof typeof w.u) =>
    ok(
      await recipientDocumentModel.list({
        ...w.u[who].ctx,
        filter: { groupId: { type: "eq", value: w.groupId } },
      }),
    )
      .data.map((d) => d.id)
      .sort();
  return {
    ...w,
    note,
    starts,
    begin,
    add,
    listed,
    owner: api("owner"),
    admin: api("admin"),
    caretaker: api("caretaker"),
    viewer: api("viewer"),
    helper: api("easy_helper"),
  };
};

describe("begin without an audience", () => {
  it("stores the group's start for a profile document and for an entry's file", async () => {
    const w = await world();
    await w.starts("everyone", "writers");
    expect((await w.add(w.owner)).audience).toBe("everyone");
    expect((await w.add(w.caretaker, { entryId: await w.note("caretaker") })).audience).toBe("writers");
  });

  it("stores the entry files' start for a provider's file, which hides it as on an entry", async () => {
    const w = await world();
    await w.starts("everyone", "admins");
    const provider = ok(
      await providerService.create(w.u.owner.ctx, {
        groupId: w.groupId,
        type: "clinician",
        name: "Dr. Imogen Vale",
      }),
    );
    const file = await w.add(w.owner, { providerId: provider!.id });
    expect(file.audience).toBe("admins");
    expect(await w.listed("admin")).toEqual([file.id]);
    expect(await w.listed("caretaker")).toEqual([]);
    expect(await codesOf(w.caretaker.documents.links({ id: file.id }))).toBe(NOT_FOUND);
    // The nearest a caretaker may give, narrower first.
    expect((await w.add(w.caretaker, { providerId: provider!.id })).audience).toBe("writers");
  });

  it("widens an Easy helper's entry file at a writers start to everyone, and it confirms", async () => {
    const w = await world();
    await w.starts("writers", "writers");
    const file = await w.add(w.helper, { entryId: await w.note("easy_helper") });
    expect(file).toMatchObject({ audience: "everyone", state: "ready" });
  });
});

describe("a picked audience", () => {
  it("refuses a level the actor isn't in, on begin and update, and everyone on an ID", async () => {
    const w = await world();
    expect(await codesOf(w.begin(w.caretaker, { audience: "admins" }))).toBe(NOT_ALLOWED);
    const mine = await w.add(w.caretaker, { audience: "writers" });
    expect(await codesOf(w.caretaker.documents.update({ id: mine.id, audience: "admins" }))).toBe(
      NOT_ALLOWED,
    );

    expect(await codesOf(w.begin(w.owner, { kind: "id", audience: "everyone" }))).toBe(NOT_ALLOWED);
    const card = await w.add(w.owner, { kind: "id", audience: "admins" });
    expect(await codesOf(w.owner.documents.update({ id: card.id, audience: "everyone" }))).toBe(NOT_ALLOWED);
  });
});

describe("reads by audience", () => {
  it("leaves a writers file out of a viewer's list and links, an admins file out of a caretaker's", async () => {
    const w = await world();
    const open = (await w.add(w.owner, { audience: "everyone" })).id;
    const writers = (await w.add(w.owner, { audience: "writers" })).id;
    const admins = (await w.add(w.owner, { audience: "admins" })).id;

    expect(await w.listed("viewer")).toEqual([open]);
    expect(await codesOf(w.viewer.documents.links({ id: open }))).toBe("ok");
    expect(await codesOf(w.viewer.documents.links({ id: writers }))).toBe(NOT_FOUND);

    expect(await w.listed("caretaker")).toEqual([open, writers].sort());
    expect(await codesOf(w.caretaker.documents.links({ id: writers }))).toBe("ok");
    expect(await codesOf(w.caretaker.documents.links({ id: admins }))).toBe(NOT_FOUND);

    expect(await w.listed("owner")).toEqual([open, writers, admins].sort());
    expect(await codesOf(w.owner.documents.links({ id: admins }))).toBe("ok");
  });

  it("leaves a writers file's preview out for a viewer, and gives the one for everyone", async () => {
    const w = await world();
    const open = (await w.add(w.owner, { audience: "everyone", previewBytes: 40 })).id;
    const writers = (await w.add(w.owner, { audience: "writers", previewBytes: 40 })).id;
    const seen = async (by: Api) =>
      (await by.documents.previewLinks({ ids: [open, writers] })).previews.map((p) => p.id).sort();
    expect(await seen(w.viewer)).toEqual([open]);
    expect(await seen(w.caretaker)).toEqual([open, writers].sort());
  });

  it("hides a file from a caretaker once an admin moves it to admins", async () => {
    const w = await world();
    const file = await w.add(w.caretaker, { audience: "writers" });
    expect(await w.admin.documents.update({ id: file.id, audience: "admins" })).toMatchObject({
      audience: "admins",
    });
    expect(await codesOf(w.caretaker.documents.links({ id: file.id }))).toBe(NOT_FOUND);
  });

  it("exports no writers file to a viewer", async () => {
    const w = await world();
    const open = (await w.add(w.owner, { audience: "everyone" })).id;
    await w.add(w.owner, { audience: "writers" });
    const file = ok(await exportService.forAccount(w.u.viewer.ctx));
    const rows = file.groups.find((g) => g.group.id === w.groupId)!.tables.recipientDocumentSchema;
    expect(rows.map((r) => r.id)).toEqual([open]);
  });
});
