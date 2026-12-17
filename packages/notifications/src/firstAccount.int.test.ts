import {
  accessCodeSchema,
  accessCodeService,
  adminAuditLogSchema,
  databaseEnvironmentSchema,
  firstAccountService,
  getDb,
  isError,
  notificationOutboxSchema as outbox,
  userSchema,
} from "@caretook/data";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { eq, inArray } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createUser, ok } from "../../data/test/fixtures";
import { sendFirstAccountCode } from "./firstAccount";
import { deliverDue, REDACTED_BODY } from "./outbox";
import { createMemorySender } from "./senders";

// The first account's code (B-2622): only while there is no staff, one usable
// at a time, mailed, audited, and never in the output.

const db = () => getDb();
const { FIRST_ACCOUNT_LABEL } = firstAccountService;

let to: string;
const send = (env: NodeJS.ProcessEnv = {}) => sendFirstAccountCode({ FIRST_ACCOUNT_EMAIL: to, ...env });
const codes = () =>
  db().select().from(accessCodeSchema).where(eq(accessCodeSchema.label, FIRST_ACCOUNT_LABEL));
const mails = () => db().select().from(outbox).where(eq(outbox.recipient, to));
const audits = async () =>
  (
    await db()
      .select()
      .from(adminAuditLogSchema)
      .where(inArray(adminAuditLogSchema.action, ["accessCode.create", "accessCode.revoke"]))
  ).filter((row) => row.actorId === null);
const group = { recipientName: "Edith Example", timeZone: "America/Los_Angeles" };
const codeOf = (res: unknown) => (isError(res) ? res.code : "no error");

// Earlier files' staff and codes: this worker's database is shared in turn.
beforeEach(async () => {
  to = `first-${randomUUID().slice(0, 8)}@example.com`;
  await db()
    .update(userSchema)
    .set({ role: "member" })
    .where(inArray(userSchema.role, ["admin", "support"]));
  await db().delete(accessCodeSchema).where(eq(accessCodeSchema.label, FIRST_ACCOUNT_LABEL));
});

describe("sendFirstAccountCode", () => {
  it("makes one single-use code for a day, mails it, records it and returns neither", async () => {
    const before = (await audits()).length;
    const res = ok(await send());
    expect(res).toEqual({ replaced: false });

    const [code, ...others] = await codes();
    if (!code) throw new Error("no code");
    expect(others).toEqual([]);
    expect(code).toMatchObject({ maxUses: 1, useCount: 0, revokedAt: null });
    const hours = (Date.parse(code.expiresAt) - Date.parse(code.createdAt)) / 3_600_000;
    expect(Math.round(hours)).toBe(24);

    const [mail, ...more] = await mails();
    if (!mail) throw new Error("no mail");
    expect(more).toEqual([]);
    expect(mail).toMatchObject({ name: "firstAccountCode", status: "pending" });
    expect(mail.text).toContain(code.code);
    expect(mail.subject).not.toContain(code.code);
    expect(Date.parse(mail.expiresAt ?? "")).toBe(Date.parse(code.expiresAt));

    const entries = await audits();
    expect(entries).toHaveLength(before + 1);
    expect(entries.find((e) => JSON.stringify(e.changes).includes(code.code))).toMatchObject({
      action: "accessCode.create",
      changes: { label: [null, FIRST_ACCOUNT_LABEL], maxUses: [null, 1] },
    });

    // The app sends it, and the outbox doesn't keep the code.
    const sender = createMemorySender();
    await deliverDue({ ids: [mail.id], sender });
    expect(sender.sent).toHaveLength(1);
    const [after] = await mails();
    expect(after).toMatchObject({ status: "sent", text: REDACTED_BODY });
  });

  it("refuses with any staff account, a disabled one too, and makes nothing", async () => {
    for (const role of ["admin", "support"] as const) {
      const { user } = await createUser(`first-${role}`, role);
      await db()
        .update(userSchema)
        .set({ disabledAt: "2026-12-01T12:00:00.000Z" })
        .where(eq(userSchema.id, user.id));
      expect(codeOf(await send())).toBe("firstAccount:staffExists");
      await db().update(userSchema).set({ role: "member" }).where(eq(userSchema.id, user.id));
    }
    expect(await codes()).toEqual([]);
    expect(await mails()).toEqual([]);
  });

  it("replaces an unused code, and records the old one's revoke", async () => {
    ok(await send());
    const [old] = await codes();
    if (!old) throw new Error("no code");
    expect(ok(await send())).toEqual({ replaced: true });

    const all = await codes();
    expect(all).toHaveLength(2);
    expect(all.filter((c) => !c.revokedAt)).toHaveLength(1);
    expect(all.find((c) => c.id === old.id)?.revokedAt).toBeTruthy();
    expect(codeOf(await accessCodeService.refusal(old.code, group))).toBe("accessCodeService:unusable");
    const revokes = (await audits()).filter((e) => e.action === "accessCode.revoke");
    expect(revokes.some((e) => JSON.stringify(e.changes).includes(old.code))).toBe(true);
  });

  it("leaves one usable code when two runs overlap", async () => {
    for (const res of await Promise.all([send(), send()])) ok(res);
    expect((await codes()).filter((c) => !c.revokedAt)).toHaveLength(1);
  });

  it("refuses the demo and missing settings", async () => {
    expect(codeOf(await send({ APP_ENV: "demo", APP_URL: "https://demo.example.test" }))).toBe(
      "firstAccount:demo",
    );
    expect(codeOf(await send({ APP_ENV: "production" }))).toBe("firstAccount:noAppUrl");
    expect(codeOf(await sendFirstAccountCode({}))).toBe("firstAccount:noAddress");
    expect(await codes()).toEqual([]);
  });

  it("refuses a database marked as another environment", async () => {
    const marks = await db().select().from(databaseEnvironmentSchema);
    await db().delete(databaseEnvironmentSchema);
    await db().insert(databaseEnvironmentSchema).values({ name: "production" });
    try {
      const url = { APP_URL: "https://app.example.test" };
      expect(codeOf(await send({ APP_ENV: "staging", ...url }))).toBe("db:environment:mismatch");
      expect(await codes()).toEqual([]);
      expect(await mails()).toEqual([]);
      ok(await send({ APP_ENV: "production", ...url }));
    } finally {
      await db().delete(databaseEnvironmentSchema);
      if (marks.length) await db().insert(databaseEnvironmentSchema).values(marks);
    }
  });

  it("makes no code when its email can't be queued", async () => {
    expect(codeOf(await send({ FIRST_ACCOUNT_EMAIL: "not-an-address" }))).toBe("notify:invalidData");
    expect(await codes()).toEqual([]);
  });
});

describe("pnpm admin:first-account", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const cli = (env: NodeJS.ProcessEnv) => {
    const { status, stdout, stderr } = spawnSync("pnpm", ["--silent", "admin:first-account"], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, ...env },
    });
    return { status, output: stdout + stderr };
  };

  it("prints neither the address nor the code, working or refusing", async () => {
    const worked = cli({ FIRST_ACCOUNT_EMAIL: to });
    expect(worked.output).toContain("✅ First account code");
    expect(worked.status).toBe(0);
    const [code] = await codes();
    if (!code) throw new Error("no code");
    expect(await mails()).toHaveLength(1);

    await createUser("first-cli", "admin");
    const refused = cli({ FIRST_ACCOUNT_EMAIL: to });
    expect(refused.status).not.toBe(0);
    expect(refused.output).toContain("firstAccount:staffExists");
    const invalid = cli({ FIRST_ACCOUNT_EMAIL: "marker-not-an-address" });
    expect(invalid.status).not.toBe(0);

    for (const { output } of [worked, refused, invalid]) {
      expect(output).not.toContain(to);
      expect(output).not.toContain("marker-not");
      expect(output).not.toMatch(/CARE-|\/join\/|https?:/);
    }
  }, 60_000);
});
