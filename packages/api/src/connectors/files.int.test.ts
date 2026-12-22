import {
  asLocalFileStore,
  careGroupService,
  documentService,
  fileStore,
  getDb,
  providerService,
  timelineEntryService,
  writeLocal,
} from "@caretook/data";
import {
  ASSISTANT_PICTURE_MAX_BYTES,
  FILE_AAD,
  PREVIEW_AAD,
  seal,
  SEAL_OVERHEAD,
  wrapFileKey,
} from "@caretook/data/domain";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createWorld, ok } from "../../../data/test/fixtures";
import { clientFor } from "../testing";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// list_files and view_file through /mcp, with tokens from the real OAuth
// dance and files sealed and stored as a device would. All data is fictional.

const handler = mcpHandler();

/** Bytes that start as a PNG does; the rest is made up. */
const png = (label: string, size = 0) => {
  const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(label)];
  const bytes = new Uint8Array(Math.max(size, head.length));
  bytes.set(head);
  return bytes;
};

type Added = {
  name: string;
  kind?: "id" | "insurance" | "directive" | "other" | "entry" | "note";
  entryId?: string;
  noteOf?: { subject: "provider" | "medication" | "carePeriod" | "todo"; id: string };
  audience?: "everyone" | "writers" | "admins";
  mime?: string;
  bytes: Uint8Array<ArrayBuffer>;
  preview?: Uint8Array<ArrayBuffer>;
};

const makeWorld = async () => {
  const w = await createWorld();
  for (const key of ["owner", "caretaker", "viewer"] as const) await enablePasswordSignIn(w.u[key].user.id);
  const setGroup = async (data: { connectorsEnabled?: boolean; connectorsFilesEnabled?: boolean }) =>
    ok(
      await careGroupService.update(w.u.owner.ctx, {
        filter: { id: { type: "eq", value: w.groupId } },
        data,
      }),
    );
  await setGroup({ connectorsEnabled: true, connectorsFilesEnabled: true });
  const owner = clientFor(w.u.owner.ctx.authUser);
  const groupKey = new Uint8Array(ok(await documentService.groupKey(w.u.owner.ctx, w.groupId)));
  const put = (url: string, sealed: Uint8Array) =>
    writeLocal(
      asLocalFileStore(fileStore())!.dir,
      new URL(url, "http://x").pathname.split("/").pop()!,
      sealed,
    );

  /** Add a file as the owner's device does: sealed, uploaded, confirmed. */
  const add = async ({ name, kind = "other", bytes, preview, mime = "image/png", ...on }: Added) => {
    const id = randomUUID();
    const fileKey = new Uint8Array(randomBytes(32));
    const sealed = await seal(fileKey, bytes, FILE_AAD(id));
    const small = preview ? await seal(fileKey, preview, PREVIEW_AAD(id)) : null;
    const begun = await owner.documents.begin({
      id,
      groupId: w.groupId,
      kind,
      name,
      mime,
      fileBytes: sealed.byteLength,
      previewBytes: small?.byteLength ?? null,
      wrappedKey: await wrapFileKey(groupKey, fileKey, id),
      audience: kind === "id" || kind === "insurance" ? "writers" : "everyone",
      ...on,
    });
    await put(begun.fileUploadUrl, sealed);
    if (small) await put(begun.previewUploadUrl!, small);
    await owner.documents.confirm({ id });
    return id;
  };

  const note = async (title: string) =>
    ok(
      await timelineEntryService.create(w.u.owner.ctx, {
        groupId: w.groupId,
        kind: "note",
        title,
        occurredAt: "2026-11-20T18:00:00.000Z",
        timeZone: "America/Los_Angeles",
      }),
    )!.id;
  const provider = async (name: string) =>
    ok(await providerService.create(w.u.owner.ctx, { groupId: w.groupId, type: "clinician", name }))!.id;
  const connect = async (who: "owner" | "caretaker" | "viewer") =>
    (
      await connectAssistant({
        email: w.u[who].user.email,
        groupId: w.groupId,
        scope: who === "viewer" ? "read" : "readWrite",
      })
    ).tokens.access_token;
  return { ...w, setGroup, add, note, provider, connect };
};

type Listed = { id: string; name: string; type: string; on: { type: string; id?: string } };
const list = async (token: string, args: Record<string, unknown> = {}) =>
  (await callTool(handler, token, "list_files", args)).structuredContent.files as Listed[];
const view = (token: string, fileId: string) => callTool(handler, token, "view_file", { fileId });
const codeOf = (result: Awaited<ReturnType<typeof view>>) =>
  (result.structuredContent as { error?: { code: string } }).error?.code;
const imagesOf = (result: Awaited<ReturnType<typeof view>>) =>
  result.content.filter((c) => c.type === "image");

let dir: string;
let w: Awaited<ReturnType<typeof makeWorld>>;
let tokens: Record<"owner" | "caretaker" | "viewer", string>;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "connector-files-"));
  vi.stubEnv("FILES_DIR", dir);
  w = await makeWorld();
  tokens = {
    owner: await w.connect("owner"),
    caretaker: await w.connect("caretaker"),
    viewer: await w.connect("viewer"),
  };
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("with files allowed", () => {
  it("lists a note's photo, a provider's and a directive, and shows the picture's own bytes", async () => {
    const noteId = await w.note("Garden walk");
    const providerId = await w.provider("Dr. Imogen Vale");
    const drawn = png("a drawn rose");
    const photo = await w.add({ name: "Rose", kind: "entry", entryId: noteId, bytes: drawn });
    const parking = await w.add({
      name: "Parking entrance",
      kind: "note",
      noteOf: { subject: "provider", id: providerId },
      bytes: png("a drawn door"),
    });
    const directive = await w.add({
      name: "Directive",
      kind: "directive",
      mime: "application/pdf",
      bytes: new Uint8Array(new TextEncoder().encode("%PDF-1.4 made up")),
    });
    for (const who of ["caretaker", "viewer"] as const) {
      const listed = await list(tokens[who]);
      expect(listed.map((f) => f.id)).toEqual(expect.arrayContaining([photo, parking, directive]));
    }
    expect((await list(tokens.caretaker, { onId: providerId })).map((f) => f.id)).toEqual([parking]);
    expect((await list(tokens.caretaker, { onId: noteId }))[0]?.on).toMatchObject({
      type: "entry",
      id: noteId,
    });

    const shown = await view(tokens.viewer, photo);
    expect(shown.content.map((c) => c.type)).toEqual(["text", "image"]);
    expect(imagesOf(shown)[0]).toMatchObject({
      mimeType: "image/png",
      data: Buffer.from(drawn).toString("base64"),
    });
    expect(textOf(shown)).toContain("Rose");

    // A PDF: its name, never its bytes.
    const pdf = await view(tokens.caretaker, directive);
    expect(pdf.isError).toBeFalsy();
    expect(imagesOf(pdf)).toEqual([]);
    expect(textOf(pdf)).toContain("Directive");
  });

  it("says a picture is marked disturbing, and why, in both answers", async () => {
    const id = await w.add({
      name: "Knee",
      kind: "entry",
      entryId: await w.note("Fall in the hall"),
      bytes: png("a drawn knee"),
    });
    await clientFor(w.u.owner.ctx.authUser).documents.update({ id, disturbingReason: "A deep scrape" });
    expect(textOf(await callTool(handler, tokens.caretaker, "list_files"))).toContain("A deep scrape");
    expect(textOf(await view(tokens.caretaker, id))).toContain("A deep scrape");
  });

  it("never lists an ID or insurance file, and answers for it, a hidden one and an unknown one alike, owners too", async () => {
    const card = await w.add({ name: "State ID", kind: "id", bytes: png("a drawn card") });
    const insurance = await w.add({ name: "Insurance card", kind: "insurance", bytes: png("another card") });
    const admins = await w.add({
      name: "For admins",
      kind: "entry",
      entryId: await w.note("Family meeting"),
      audience: "admins",
      bytes: png("a drawn table"),
    });
    const ownersIds = (await list(tokens.owner)).map((f) => f.id);
    expect(ownersIds).toContain(admins);
    for (const id of [card, insurance]) {
      expect(ownersIds).not.toContain(id);
      expect(codeOf(await view(tokens.owner, id))).toBe("documentService:notFound");
    }
    expect((await list(tokens.caretaker)).map((f) => f.id)).not.toContain(admins);
    const unknown = await view(tokens.caretaker, randomUUID());
    for (const id of [admins, card]) expect(await view(tokens.caretaker, id)).toEqual(unknown);
  });

  it("drops the files of a deleted entry and a deleted provider", async () => {
    const noteId = await w.note("Written twice");
    const providerId = await w.provider("Dr. Orla Finch");
    const ids = [
      await w.add({ name: "Gone 1", kind: "entry", entryId: noteId, bytes: png("one") }),
      await w.add({
        name: "Gone 2",
        kind: "note",
        noteOf: { subject: "provider", id: providerId },
        bytes: png("two"),
      }),
    ];
    expect((await list(tokens.owner)).map((f) => f.id)).toEqual(expect.arrayContaining(ids));
    ok(await timelineEntryService.remove(w.u.owner.ctx, noteId));
    ok(await providerService.remove(w.u.owner.ctx, providerId));
    const left = (await list(tokens.owner)).map((f) => f.id);
    for (const id of ids) {
      expect(left).not.toContain(id);
      expect(codeOf(await view(tokens.owner, id))).toBe("documentService:notFound");
    }
  });

  it("sends a picture over the cap as its preview, and nothing that only claims to be a picture", async () => {
    const entryId = await w.note("Big and false");
    const small = png("a small one");
    const big = await w.add({
      name: "Panorama",
      kind: "entry",
      entryId,
      bytes: png("a big one", ASSISTANT_PICTURE_MAX_BYTES + SEAL_OVERHEAD + 1),
      preview: small,
    });
    const shown = await view(tokens.caretaker, big);
    expect(imagesOf(shown)).toMatchObject([{ data: Buffer.from(small).toString("base64") }]);
    expect(shown.structuredContent.shown).toBe("preview");

    const disguised = await w.add({
      name: "Not a picture",
      kind: "entry",
      entryId,
      bytes: new Uint8Array(new TextEncoder().encode("%PDF-1.4 a made-up report")),
    });
    const refused = await view(tokens.caretaker, disguised);
    expect(codeOf(refused)).toBe("connectorTool:pictureUnavailable");
    expect(imagesOf(refused)).toEqual([]);
  });
});

describe("with files not allowed", () => {
  it("names no file and reads none while the switch is off, whatever is asked, then sends them once it is on", async () => {
    const id = await w.add({
      name: "Quilt",
      kind: "entry",
      entryId: await w.note("Quilting"),
      bytes: png("a quilt"),
    });
    await w.setGroup({ connectorsFilesEnabled: false });
    try {
      const answers = [
        await callTool(handler, tokens.owner, "list_files"),
        await view(tokens.owner, id),
        await view(tokens.owner, randomUUID()),
      ];
      for (const answer of answers) {
        expect(codeOf(answer)).toBe("connectorTool:filesOff");
        expect(answer).toEqual(answers[0]);
        expect(JSON.stringify(answer)).not.toContain("Quilt");
      }
    } finally {
      await w.setGroup({ connectorsFilesEnabled: true });
    }
    expect((await list(tokens.owner)).map((f) => f.id)).toContain(id);
  });

  it("asks a member who agreed to the older words to reconnect, and names no file", async () => {
    const token = await w.connect("caretaker");
    await getDb().$client.query(`UPDATE connector_grant SET consent_version = $1 WHERE user_id = $2`, [
      "2026-12-19",
      w.u.caretaker.user.id,
    ]);
    for (const answer of [await callTool(handler, token, "list_files"), await view(token, randomUUID())]) {
      expect(codeOf(answer)).toBe("connectorTool:filesReconnect");
      expect(imagesOf(answer)).toEqual([]);
    }
  });
});
