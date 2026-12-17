import type { ProblemReportSendInput } from "../domain/admin/problemReportRules";

import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createUser, createWorld, ok } from "../../test/fixtures";
import { getDb } from "../db";
import { adminAuditLogSchema, problemReportSchema, userSchema } from "../db/schema";
import { maskEmail } from "../domain/admin/problemReportRules";
import { isError, newError } from "../errors";
import { adminAuditLogModel } from "../models";
import { problemReportService, problemReportStaffService } from ".";

// Problem reports as staff reach them: who may, what the list leaves out,
// the audit entry each opening and change leaves, and the closing date.
// Reports are made up and hold no health detail; pictures are made here.

type Person = Awaited<ReturnType<typeof createUser>>;

let admin: Person;
let support: Person;
beforeAll(async () => {
  admin = await createUser("prs-admin", "admin");
  support = await createUser("prs-support", "support");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const WORDS = "The save button did nothing";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7, 7]).toString("base64");

/** A report `who` sent; its id. */
const sent = async (who: Person, set: Partial<ProblemReportSendInput> = {}) => {
  const input: ProblemReportSendInput = {
    id: randomUUID(),
    attempt: 1,
    message: WORDS,
    details: {
      appVersion: "abc1234",
      screen: "groups/timeline",
      browser: "Firefox",
      os: "Android",
      online: true,
      sync: { state: "ok", waiting: 0 },
      errorCodes: [],
    },
    ...set,
  };
  const mail = () => Promise.resolve({ id: randomUUID() });
  return ok(await problemReportService.send(who.ctx, input, { mail })).id;
};

const rowOf = async (id: string) =>
  (await getDb().select().from(problemReportSchema).where(eq(problemReportSchema.id, id)))[0]!;
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

/** A report's audit entries, oldest first. */
const entriesOf = (id: string) =>
  getDb()
    .select()
    .from(adminAuditLogSchema)
    .where(sql`${adminAuditLogSchema.changes}->'reportId'->>1 = ${id}`)
    .orderBy(adminAuditLogSchema.createdAt);

/** Every staff call on report `id`, by name. */
const calls = {
  list: (who: Person) => problemReportStaffService.list(who.ctx, { status: "new" }),
  open: (who: Person, id: string) => problemReportStaffService.open(who.ctx, id),
  picture: (who: Person, id: string) => problemReportStaffService.picture(who.ctx, id),
  setStatus: (who: Person, id: string) =>
    problemReportStaffService.setStatus(who.ctx, { id, status: "looking" }),
};

describe("who may handle problem reports", () => {
  it("is support and admins", async () => {
    const sender = await createUser("prs-sender");
    for (const staff of [support, admin]) {
      const id = await sent(sender, { picture: JPEG });
      for (const call of Object.values(calls)) expect(codeOf(await call(staff, id))).toBe("ok");
      expect((await rowOf(id)).status).toBe("looking");
    }
  });

  it("is never a member, a group's owner, or a report's own sender", async () => {
    const { u } = await createWorld({ members: ["caretaker"] });
    const id = await sent(u.owner, { picture: JPEG });
    for (const who of [u.caretaker, u.owner])
      for (const call of Object.values(calls)) expect(codeOf(await call(who, id))).toBe("staff:notAllowed");
    expect((await rowOf(id)).status).toBe("new");
    expect(await entriesOf(id)).toEqual([]);
  });
});

describe("problemReportStaffService.list", () => {
  it("pages one status's reports, newest first, with the sender and no words", async () => {
    const sender = await createUser("prs-lister");
    const [older, newer, moved] = [
      await sent(sender),
      await sent(sender, { picture: JPEG }),
      await sent(sender),
    ];
    await getDb()
      .update(problemReportSchema)
      .set({ createdAt: sql`${problemReportSchema.createdAt} - interval '1 minute'` })
      .where(eq(problemReportSchema.id, older));
    ok(await calls.setStatus(support, moved));

    const page = ok(await problemReportStaffService.list(support.ctx, { status: "new" }));
    expect(page).toMatchObject({ page: 1, pageSize: 50 });
    expect(page.data.filter((r) => r.sender.id === sender.user.id)).toEqual(
      [
        { id: newer, hasPicture: true },
        { id: older, hasPicture: false },
      ].map((row) => ({
        ...row,
        sender: { id: sender.user.id, name: sender.user.name, email: maskEmail(sender.user.email) },
        mayEmail: false,
        status: "new",
        createdAt: expect.any(String) as unknown,
        updatedAt: expect.any(String) as unknown,
        closedAt: null,
      })),
    );
    const looking = ok(await problemReportStaffService.list(support.ctx, { status: "looking" }));
    expect(looking.data.map((r) => r.id)).toContain(moved);
  });
});

describe("the sender's address", () => {
  it("reaches staff in full only when they said they may be emailed; masked, a name that gives it away too", async () => {
    const sender = await createUser("prs-address");
    // A demo visitor's name: the address's part before the @.
    const name = sender.user.email.slice(0, sender.user.email.lastIndexOf("@"));
    await getDb().update(userSchema).set({ name }).where(eq(userSchema.id, sender.user.id));
    const yes = await sent(sender, { mayEmail: true });
    const no = await sent(sender, { mayEmail: false });
    // An older app's report, kept on the device before the question.
    const old = await sent(sender);
    expect((await rowOf(old)).mayEmail).toBe(false);

    const page = ok(await problemReportStaffService.list(support.ctx, { status: "new" }));
    const listed = (id: string) => page.data.find((r) => r.id === id)!;
    const full = { id: sender.user.id, name, email: sender.user.email };
    for (const shown of [listed(yes), ok(await problemReportStaffService.open(support.ctx, yes))])
      expect(shown).toMatchObject({ mayEmail: true, sender: full });
    for (const id of [no, old])
      for (const shown of [listed(id), ok(await problemReportStaffService.open(support.ctx, id))]) {
        expect(shown).toMatchObject({ mayEmail: false, sender: { id: sender.user.id } });
        expect(shown.sender.email).toBe(maskEmail(sender.user.email));
        expect(JSON.stringify(shown)).not.toContain(name);
      }
  });
});

describe("opening a report", () => {
  it("records one entry and its picture another, with the report and its sender, and no words", async () => {
    const sender = await createUser("prs-opened");
    const id = await sent(sender, { picture: JPEG });

    const opened = ok(await problemReportStaffService.open(support.ctx, id));
    expect(opened).toMatchObject({
      id,
      message: WORDS,
      hasPicture: true,
      sender: { id: sender.user.id, email: maskEmail(sender.user.email) },
    });
    expect(opened).not.toHaveProperty("pictureSealed");
    const entry = {
      actorId: support.user.id,
      targetUserId: sender.user.id,
      targetGroupId: null,
      reason: null,
      changes: { reportId: [null, id] },
    };
    const view = { ...entry, action: "problemReport.view" };
    expect(await entriesOf(id)).toEqual([expect.objectContaining(view)]);

    // Opens, and is recorded, under the stored id however the asker writes it.
    expect(ok(await problemReportStaffService.picture(support.ctx, id.toUpperCase()))).toEqual({
      picture: JPEG,
    });
    expect(await entriesOf(id)).toEqual([
      expect.objectContaining(view),
      expect.objectContaining({ ...entry, action: "problemReport.viewPicture" }),
    ]);
  });

  it("answers neither the report nor its picture when the entry can't be written", async () => {
    const id = await sent(await createUser("prs-unrecorded"), { picture: JPEG });
    vi.spyOn(adminAuditLogModel, "insert").mockResolvedValue(newError({ code: "adminAuditLogModel:insert" }));
    expect(codeOf(await calls.open(admin, id))).toBe("adminAuditLogModel:insert");
    expect(codeOf(await calls.picture(admin, id))).toBe("adminAuditLogModel:insert");
  });

  it("answers why there is nothing to show, and records no opening", async () => {
    const sender = await createUser("prs-nothing");
    const [plain, pictured] = [await sent(sender), await sent(sender, { picture: JPEG })];
    expect(codeOf(await calls.picture(support, plain))).toBe("problemReportStaffService:noPicture");
    for (const id of [randomUUID(), "not-an-id"])
      for (const call of [calls.open, calls.picture])
        expect(codeOf(await call(support, id))).toBe("problemReportStaffService:notFound");
    // Another key than it was sealed with.
    vi.stubEnv("INVITE_LINK_KEY", "another key entirely");
    expect(codeOf(await calls.picture(support, pictured))).toBe("problemReportService:pictureUnavailable");
    expect([...(await entriesOf(plain)), ...(await entriesOf(pictured))]).toEqual([]);
  });
});

describe("problemReportStaffService.setStatus", () => {
  it("sets the closing date when done and clears it when moved back, recording each change", async () => {
    const sender = await createUser("prs-status");
    const id = await sent(sender);
    const to = async (status: "new" | "looking" | "done") =>
      ok(await problemReportStaffService.setStatus(support.ctx, { id, status }));

    const done = await to("done");
    expect(done).toEqual({ id, status: "done", closedAt: expect.any(String) as unknown });
    expect(await rowOf(id)).toMatchObject({ ...done, updatedBy: support.user.id });
    // Done again: the keep time doesn't start over, and nothing is recorded.
    expect(await to("done")).toEqual(done);
    expect(await to("looking")).toEqual({ id, status: "looking", closedAt: null });
    expect(await rowOf(id)).toMatchObject({ status: "looking", closedAt: null });

    const entry = {
      action: "problemReport.setStatus",
      actorId: support.user.id,
      targetUserId: sender.user.id,
    };
    expect(await entriesOf(id)).toEqual([
      expect.objectContaining({ ...entry, changes: { reportId: [null, id], status: ["new", "done"] } }),
      expect.objectContaining({ ...entry, changes: { reportId: [null, id], status: ["done", "looking"] } }),
    ]);
  });

  it("changes nothing when the entry can't be written", async () => {
    const id = await sent(await createUser("prs-rolled-back"));
    vi.spyOn(adminAuditLogModel, "insert").mockResolvedValue(newError({ code: "adminAuditLogModel:insert" }));
    expect(codeOf(await calls.setStatus(admin, id))).toBe("adminAuditLogModel:insert");
    expect((await rowOf(id)).status).toBe("new");
  });
});
