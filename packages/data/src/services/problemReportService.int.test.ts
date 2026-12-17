import type { ProblemReportSendInput } from "../domain/admin/problemReportRules";
import type { ProblemReportMailer } from "./problemReportService";

import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createUser, ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import { problemReportSchema } from "../db/schema";
import { PROBLEM_PICTURE_MAX_BYTES } from "../domain/admin/problemReportRules";
import { isError, newError } from "../errors";
import { linkSubkey } from "../utils/linkToken";
import { openWith } from "../utils/seal";
import { accountDeletionService, exportService, problemReportService } from ".";

// Problem reports as their sender reaches them: sending, sending again, the
// sealed picture, their own in the download, and going with the account.
// Reports are made up and hold no health detail; pictures are made here.

type Person = Awaited<ReturnType<typeof createUser>>;

let ana: Person;
let ben: Person;
beforeAll(async () => {
  ana = await createUser("pr-ana");
  ben = await createUser("pr-ben");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** Base64 of `size` bytes that start as a JPEG does. */
const jpeg = (size = 64) => {
  const bytes = Buffer.alloc(size, 7);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return bytes.toString("base64");
};

const details = {
  appVersion: "abc1234",
  screen: "groups/timeline/new-dose",
  browser: "Samsung Internet",
  os: "Android",
  online: true,
  sync: { state: "failing" as const, waiting: 2 },
  errorCodes: ["timelineEntryService:invalid", "TypeError"],
};
const draft = (set: Partial<ProblemReportSendInput> = {}): ProblemReportSendInput => ({
  id: randomUUID(),
  attempt: 1,
  message: "The button did nothing",
  details,
  ...set,
});

const mailer = () => vi.fn<ProblemReportMailer>(() => Promise.resolve({ id: randomUUID() }));
const send = (who: Person, input: ProblemReportSendInput, mail = mailer()) =>
  problemReportService.send(who.ctx, input, { mail });
const rowOf = async (id: string) =>
  (await getDb().select().from(problemReportSchema).where(eq(problemReportSchema.id, id)))[0];
const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

describe("problemReportService.send", () => {
  it("stores the report and queues one email, in one transaction", async () => {
    const report = draft();
    const outboxId = randomUUID();
    const mail = vi.fn<ProblemReportMailer>(async ({ id }, tx) => {
      const inTx = await tx.select().from(problemReportSchema).where(eq(problemReportSchema.id, id));
      expect(inTx).toHaveLength(1);
      expect(await rowOf(id)).toBeUndefined();
      return { id: outboxId };
    });
    expect(ok(await send(ana, report, mail))).toEqual({ id: report.id, queued: [outboxId] });
    expect(mail).toHaveBeenCalledTimes(1);
    // The email can't hold what the mailer isn't given.
    expect(mail.mock.calls[0]![0]).toEqual({ id: report.id });
    expect(await rowOf(report.id)).toMatchObject({
      userId: ana.user.id,
      message: report.message,
      details,
      pictureSealed: null,
      status: "new",
      closedAt: null,
    });
  });

  it("leaves nothing when the email can't be queued", async () => {
    const report = draft();
    const failing: ProblemReportMailer = () => Promise.resolve(newError({ code: "db:transaction" }));
    expect(codeOf(await problemReportService.send(ana.ctx, report, { mail: failing }))).toBe(
      "db:transaction",
    );
    expect(await rowOf(report.id)).toBeUndefined();
  });

  it("refuses a signed-out caller and the system", async () => {
    const mail = mailer();
    expect(codeOf(await problemReportService.send({ authUser: null }, draft(), { mail }))).toBe(
      "permissions:unauthenticated",
    );
    expect(codeOf(await problemReportService.send(system, draft(), { mail }))).toBe(
      "permissions:unauthorized",
    );
    expect(mail).not.toHaveBeenCalled();
  });

  it.each([
    ["a detail the schema doesn't name", { details: { ...details, address: "/app/groups" } }],
    ["a sync detail it doesn't name", { details: { ...details, sync: { ...details.sync, group: "x" } } }],
    ["an id in the screen", { details: { ...details, screen: `groups/${randomUUID()}` } }],
    ["an error's message", { details: { ...details, errorCodes: ["Cannot read the entry"] } }],
    ["a message of only spaces", { message: "  " }],
  ])("refuses %s", async (_, set) => {
    const report = draft(set);
    const mail = mailer();
    expect(codeOf(await send(ana, report, mail))).toBe("problemReportService:invalid");
    expect(mail).not.toHaveBeenCalled();
    expect(await rowOf(report.id)).toBeUndefined();
  });

  it("stores a message pasted with a NUL, which Postgres refuses", async () => {
    const report = draft({ message: "It\u0000 stopped" });
    ok(await send(ana, report));
    expect((await rowOf(report.id))?.message).toBe("It stopped");
  });
});

describe("a report's picture", () => {
  const open = (sealed: string, id: string) => openWith(linkSubkey("problem-report-picture")!, sealed, id);

  it("is stored sealed, and opens only with its own report's id", async () => {
    const report = draft({ picture: jpeg() });
    // Postgres keeps an id lower-cased, and the picture is sealed for the id as kept.
    ok(await send(ana, { ...report, id: report.id.toUpperCase() }));
    const sealed = (await rowOf(report.id))!.pictureSealed!;
    expect(sealed).not.toContain(report.picture!.slice(0, 20));
    expect(Buffer.from(sealed, "base64url").includes(report.picture!.slice(0, 20))).toBe(false);
    expect(open(sealed, report.id)).toBe(report.picture);
    expect(open(sealed, randomUUID())).toBeNull();
  });

  it("is at most 2 MiB, and a JPEG", async () => {
    const largest = draft({ picture: jpeg(PROBLEM_PICTURE_MAX_BYTES) });
    expect(codeOf(await send(ana, largest))).toBe("ok");
    const refused = [
      [jpeg(PROBLEM_PICTURE_MAX_BYTES + 1), "problemReportService:pictureTooLarge"],
      [Buffer.from("\x89PNG\r\n\x1a\n and more").toString("base64"), "problemReportService:invalid"],
      ["not base64!", "problemReportService:invalid"],
      ["", "problemReportService:invalid"],
    ] as const;
    for (const [picture, code] of refused) {
      const report = draft({ picture });
      expect(codeOf(await send(ana, report))).toBe(code);
      expect(await rowOf(report.id)).toBeUndefined();
    }
  });

  it("is refused without a key, never stored open", async () => {
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("INVITE_LINK_KEY", "");
    const report = draft({ picture: jpeg() });
    expect(codeOf(await send(ana, report))).toBe("problemReportService:pictureUnavailable");
    expect(await rowOf(report.id)).toBeUndefined();
    // The words alone need no key.
    expect(codeOf(await send(ana, { ...report, picture: undefined }))).toBe("ok");
  });
});

describe("a report sent again", () => {
  it("replaces what was stored while new, without its removed picture, and mails once", async () => {
    const mail = mailer();
    const report = draft({ picture: jpeg() });
    ok(await send(ana, report, mail));
    const again = { ...report, attempt: 2, message: "Reworded", picture: undefined };
    expect(ok(await send(ana, again, mail))).toEqual({ id: report.id, queued: [] });
    expect(await rowOf(report.id)).toMatchObject({ message: "Reworded", pictureSealed: null, status: "new" });
    expect(mail).toHaveBeenCalledTimes(1);
  });

  it("changes nothing when it is an earlier try arriving late, and answers as sent", async () => {
    const mail = mailer();
    const report = draft({ attempt: 2 });
    ok(await send(ana, report, mail));
    const before = await rowOf(report.id);
    const late = { ...report, attempt: 1, message: "First words", picture: jpeg() };
    expect(ok(await send(ana, late, mail))).toEqual({ id: report.id, queued: [] });
    expect(await rowOf(report.id)).toEqual(before);
    expect(mail).toHaveBeenCalledTimes(1);
  });

  it("mails once when both tries arrive together", async () => {
    const mail = mailer();
    const report = draft();
    const answers = await Promise.all([send(ana, report, mail), send(ana, report, mail)]);
    expect(answers.map(codeOf)).toEqual(["ok", "ok"]);
    expect(mail).toHaveBeenCalledTimes(1);
  });

  it("changes nothing once staff have moved it on, and answers as sent", async () => {
    const mail = mailer();
    const report = draft();
    ok(await send(ana, report, mail));
    await getDb()
      .update(problemReportSchema)
      .set({ status: "looking" })
      .where(eq(problemReportSchema.id, report.id));
    const before = await rowOf(report.id);
    expect(ok(await send(ana, { ...report, attempt: 2, message: "Reworded" }, mail))).toEqual({
      id: report.id,
      queued: [],
    });
    expect(await rowOf(report.id)).toEqual(before);
    expect(mail).toHaveBeenCalledTimes(1);
  });

  it("is refused under another person's id, and changes nothing", async () => {
    const report = draft();
    ok(await send(ana, report));
    const before = await rowOf(report.id);
    const mail = mailer();
    expect(codeOf(await send(ben, { ...report, attempt: 2, message: "Mine" }, mail))).toBe(
      "problemReportService:invalid",
    );
    expect(await rowOf(report.id)).toEqual(before);
    expect(mail).not.toHaveBeenCalled();
  });
});

describe("a person's own reports", () => {
  it("are in their download, without the picture, and no one else's", async () => {
    const [me, other] = [await createUser("pr-mine"), await createUser("pr-other")];
    const mine = draft({ message: "Mine to keep", picture: jpeg(), mayEmail: true });
    ok(await send(me, mine));
    ok(await send(other, draft({ message: "Someone else's" })));

    const file = ok(await exportService.forAccount(me.ctx));
    expect(file.account.problemReports).toEqual([
      {
        id: mine.id,
        message: "Mine to keep",
        details,
        hasPicture: true,
        mayEmail: true,
        status: "new",
        createdAt: expect.any(String) as unknown,
        updatedAt: expect.any(String) as unknown,
        closedAt: null,
      },
    ]);
  });

  it("go with their account", async () => {
    const [leaving, staying] = [await createUser("pr-leaving"), await createUser("pr-staying")];
    const [gone, kept] = [draft({ picture: jpeg() }), draft()];
    ok(await send(leaving, gone));
    ok(await send(staying, kept));
    ok(await accountDeletionService.remove(leaving.ctx, { confirmEmail: leaving.user.email }));
    expect(await rowOf(gone.id)).toBeUndefined();
    expect(await rowOf(kept.id)).toBeDefined();
  });
});
