import { problemReportService } from "@caretook/data";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createUser, ok } from "../../../data/test/fixtures";
import { clientFor, codeOf } from "../testing";

// admin.problemReports.*: staff only, the list without words, the answers as
// the pages get them (dates as ISO text), and an id that isn't a report. The
// service's own rules (audit entries, closing date) are in its tests. Reports
// are made up and hold no health detail.

/** ISO 8601, not Postgres's own text for a time. */
const ISO = /^\d{4}-\d{2}-\d{2}T.*Z$/;
const WORDS = "The save button did nothing";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7, 7]).toString("base64");

let staff: ReturnType<typeof clientFor>;
let reportId: string;

beforeAll(async () => {
  staff = clientFor((await createUser("pra-staff", "support")).ctx.authUser);
  const sender = await createUser("pra-sender");
  reportId = randomUUID();
  const sent = await problemReportService.send(
    sender.ctx,
    {
      id: reportId,
      attempt: 1,
      message: WORDS,
      details: {
        appVersion: "abc1234",
        screen: "groups/timeline",
        browser: null,
        os: null,
        online: true,
        sync: { state: "ok", waiting: 0 },
        errorCodes: [],
      },
      picture: JPEG,
    },
    { mail: () => Promise.resolve({ id: randomUUID() }) },
  );
  ok(sent);
});

describe("admin.problemReports", () => {
  it("refuses anyone but staff", async () => {
    const member = await createUser("pra-member");
    expect(await codeOf(clientFor(null).admin.problemReports.list({ status: "new" }))).toBe("UNAUTHORIZED");
    const asMember = clientFor(member.ctx.authUser).admin.problemReports;
    expect(await codeOf(asMember.list({ status: "new" }))).toBe("FORBIDDEN");
    expect(await codeOf(asMember.open({ id: reportId }))).toBe("FORBIDDEN");
    expect(await codeOf(asMember.picture({ id: reportId }))).toBe("FORBIDDEN");
    expect(await codeOf(asMember.setStatus({ id: reportId, status: "done" }))).toBe("FORBIDDEN");
  });

  it("lists a report with its sender and picture flag but not its words", async () => {
    const { reports } = await staff.admin.problemReports.list({ status: "new" });
    const found = reports.find((r) => r.id === reportId);
    expect(found).toMatchObject({ hasPicture: true, status: "new", closedAt: null });
    expect(found?.createdAt).toMatch(ISO);
    expect(JSON.stringify(found)).not.toContain(WORDS);
  });

  it("opens a report with its words and its picture on request, and an unknown id is not found", async () => {
    const opened = await staff.admin.problemReports.open({ id: reportId });
    expect(opened).toMatchObject({ message: WORDS, hasPicture: true });
    expect(await staff.admin.problemReports.picture({ id: reportId })).toEqual({ picture: JPEG });
    expect(await codeOf(staff.admin.problemReports.open({ id: "not-an-id" }))).toBe("BAD_REQUEST");
    expect(await codeOf(staff.admin.problemReports.open({ id: randomUUID() }))).toBe("NOT_FOUND");
  });

  it("moves a report to done and back, the closing date following", async () => {
    const done = await staff.admin.problemReports.setStatus({ id: reportId, status: "done" });
    expect(done.status).toBe("done");
    expect(done.closedAt).toMatch(ISO);
    expect((await staff.admin.problemReports.list({ status: "done" })).reports.map((r) => r.id)).toContain(
      reportId,
    );
    expect(await staff.admin.problemReports.setStatus({ id: reportId, status: "looking" })).toMatchObject({
      status: "looking",
      closedAt: null,
    });
  });
});
