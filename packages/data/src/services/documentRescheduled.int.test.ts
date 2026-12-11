import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { recipientDocumentSchema } from "../db/schema";
import { isError } from "../errors";
import { documentService, timelineEntryService } from ".";

// A rescheduled event's files stay as they were (they carried on in the event
// it moved to): the server refuses adding, removing, bringing back and
// renaming them, as the device does (`canChangeEntryText`).

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

describe("files on a rescheduled event", () => {
  it("are refused begin, remove, restore and rename; the event it moved to takes a new one", async () => {
    const { u, group, recipient } = await createWorld({ members: ["caretaker"] });
    const ctx = u.caretaker.ctx;
    const addEvent = async (occurredAt: string) =>
      ok(
        await timelineEntryService.create(ctx, {
          groupId: group.id,
          kind: "event",
          title: "Dr. Lee visit",
          occurredAt,
          timeZone: "America/Los_Angeles",
        }),
      )!;
    const old = await addEvent("2026-11-17T12:00:00.000Z");
    const next = await addEvent("2026-11-24T12:00:00.000Z");
    const file = (name: string) => ({
      id: randomUUID(),
      groupId: group.id,
      recipientId: recipient.id,
      createdBy: u.caretaker.user.id,
      updatedBy: u.caretaker.user.id,
      kind: "entry" as const,
      entryId: old.id,
      name,
      mime: "application/pdf" as const,
      fileBytes: 100,
      fileKey: randomUUID(),
      wrappedKey: "wrapped-file-key",
      state: "ready" as const,
    });
    const kept = file("Referral letter");
    const removed = file("Old lab results");
    await getDb().insert(recipientDocumentSchema).values([kept, removed]);
    ok(await documentService.remove(ctx, removed.id));

    ok(
      await timelineEntryService.update(ctx, old.id, {
        cancelledAt: "2026-11-16T12:00:00.000Z",
        rescheduledTo: next.id,
      }),
    );

    const beginOn = (entryId: string) =>
      documentService.begin(ctx, {
        id: randomUUID(),
        groupId: group.id,
        kind: "entry",
        entryId,
        name: "Visit summary",
        mime: "application/pdf",
        fileBytes: 100,
        wrappedKey: "wrapped-file-key",
      });
    expect(codeOf(await beginOn(old.id))).toBe("documentService:notAllowed");
    expect(codeOf(await documentService.remove(ctx, kept.id))).toBe("documentService:notAllowed");
    expect(codeOf(await documentService.restore(ctx, removed.id))).toBe("documentService:notAllowed");
    expect(codeOf(await documentService.update(ctx, { id: kept.id, name: "Renamed" }))).toBe(
      "documentService:notAllowed",
    );

    expect(codeOf(await beginOn(next.id))).toBe("ok");
  });
});
