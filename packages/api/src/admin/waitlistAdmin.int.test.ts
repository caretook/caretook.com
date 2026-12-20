import { emailSuppressionService, getDb, isError, waitlistEntryModel, waitlistService } from "@caretook/data";
import { MIN_FORM_MS } from "@caretook/data/domain";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser } from "../../../data/test/fixtures";
import { clientFor, codeOf } from "../testing";

// admin.waitlist.*: staff only, filtered, newest first,
// and the export holds exactly the filtered rows; an invite makes a one-use
// code, mails it, records it and replaces an unused earlier one.

const tag = `wl${randomUUID().slice(0, 8)}`;

/** An entry joined at `createdAt`, tagged by its campaign so these tests see only their own rows. */
const join = async (
  label: string,
  createdAt: string,
  fields: { caringFor?: "parent" | "spouse"; page?: string; utmSource?: string } = {},
) => {
  const entry = await waitlistEntryModel.upsertByEmail({
    email: `${tag}-${label}@example.com`,
    firstName: label,
    caringFor: fields.caringFor ?? null,
    heardFrom: `Heard, "${label}"\non a walk`,
    source: { page: fields.page ?? "/", utmSource: fields.utmSource, utmCampaign: tag },
  });
  if (isError(entry)) throw new Error(String(entry.code));
  await getDb().$client.query("UPDATE waitlist_entry SET created_at = $1 WHERE id = $2", [
    createdAt,
    entry.id,
  ]);
  return entry;
};

let staff: ReturnType<typeof clientFor>;

beforeAll(async () => {
  staff = clientFor((await createUser("wl-staff", "admin")).ctx.authUser);
  await join("ann", "2026-10-01T12:00:00Z", { caringFor: "parent", utmSource: "newsletter" });
  await join("bea", "2026-10-15T23:59:59Z", { caringFor: "spouse", page: "/features" });
  await join("cal", "2026-10-16T00:00:00Z");
  await join("dee", "2026-11-02T08:00:00Z", { caringFor: "parent", utmSource: "NewsLetter" });
});

const emails = (rows: { email: string }[]) => rows.map((r) => r.email.split("-")[1]?.split("@")[0]);

describe("admin.waitlist access", () => {
  it("refuses anyone but staff: signed out, a member, and a group's owner", async () => {
    const member = await createUser("wl-member");
    const owner = await createUser("wl-owner");
    await createGroup(owner, [{ user: member.user, role: "caretaker" }]);
    expect(await codeOf(clientFor(null).admin.waitlist.list({}))).toBe("UNAUTHORIZED");
    expect(await codeOf(clientFor(null).admin.waitlist.export({}))).toBe("UNAUTHORIZED");
    for (const who of [member, owner]) {
      expect(await codeOf(clientFor(who.ctx.authUser).admin.waitlist.list({}))).toBe("FORBIDDEN");
      expect(await codeOf(clientFor(who.ctx.authUser).admin.waitlist.export({}))).toBe("FORBIDDEN");
    }
  });

  it("shows staff only what visitors typed, and when they joined", async () => {
    const { entries } = await staff.admin.waitlist.list({ source: tag });
    expect(Object.keys(entries[0] ?? {}).sort()).toEqual(
      [
        "caringFor",
        "createdAt",
        "email",
        "firstName",
        "heardFrom",
        "id",
        "invitedAt",
        "invite",
        "source",
      ].sort(),
    );
  });
});

describe("admin.waitlist filters", () => {
  it("lists newest first with the matching count", async () => {
    const res = await staff.admin.waitlist.list({ source: tag });
    expect(res.count).toBe(4);
    expect(emails(res.entries)).toEqual(["dee", "cal", "bea", "ann"]);
    expect(res.entries[0]?.createdAt).toBe("2026-11-02T08:00:00.000Z");
  });

  it("filters by whole days, both ends included (UTC)", async () => {
    const res = await staff.admin.waitlist.list({ source: tag, from: "2026-10-15", to: "2026-10-15" });
    expect(emails(res.entries)).toEqual(["bea"]);
    const later = await staff.admin.waitlist.list({ source: tag, from: "2026-10-16" });
    expect(emails(later.entries)).toEqual(["dee", "cal"]);
  });

  it("filters by who they care for, or by none given", async () => {
    expect(emails((await staff.admin.waitlist.list({ source: tag, caringFor: "parent" })).entries)).toEqual([
      "dee",
      "ann",
    ]);
    expect(emails((await staff.admin.waitlist.list({ source: tag, caringFor: "none" })).entries)).toEqual([
      "cal",
    ]);
  });

  it("matches a source in any page or UTM value, case ignored, with LIKE characters taken literally", async () => {
    const byCampaign = await staff.admin.waitlist.list({ source: tag.toUpperCase() });
    expect(byCampaign.count).toBe(4);
    const news = await staff.admin.waitlist.export({ source: "newsletter" });
    expect(emails(news.filter((e) => e.email.startsWith(tag)))).toEqual(["dee", "ann"]);
    expect((await staff.admin.waitlist.list({ source: `${tag.slice(0, 3)}%` })).count).toBe(0);
    expect((await staff.admin.waitlist.list({ source: "/feat_res" })).count).toBe(0);
  });

  it("pages through, and the export holds exactly the filtered rows", async () => {
    const filter = { source: tag, from: "2026-10-02" };
    const page = await staff.admin.waitlist.list({ ...filter, page: 1 });
    const rows = await staff.admin.waitlist.export(filter);
    expect(rows).toHaveLength(page.count);
    expect(emails(rows)).toEqual(["dee", "cal", "bea"]);
    expect(rows[0]?.heardFrom).toBe('Heard, "dee"\non a walk');
    expect((await staff.admin.waitlist.list({ ...filter, page: 2 })).entries).toEqual([]);
  });

  it("refuses a filter that isn't valid", async () => {
    expect(await codeOf(staff.admin.waitlist.list({ from: "yesterday" }))).toBe("BAD_REQUEST");
    expect(await codeOf(staff.admin.waitlist.list({ caringFor: "cousin" as never }))).toBe("BAD_REQUEST");
  });
});

describe("admin.waitlist.invite", () => {
  const query = async <T>(text: string, values: unknown[]) =>
    (await getDb().$client.query(text, values)).rows as T[];
  /** A new person on the waitlist (no campaign tag, so the filter tests never see them). */
  const person = async () => {
    const entry = await waitlistEntryModel.upsertByEmail({
      email: `inv-${randomUUID().slice(0, 8)}@example.com`,
      firstName: "Robin",
      caringFor: null,
      heardFrom: null,
      source: null,
    });
    if (isError(entry)) throw new Error(String(entry.code));
    return entry;
  };
  type Code = { id: string; code: string; max_uses: number; use_count: number; revoked_at: Date | null };
  const codesFor = (email: string) =>
    query<Code>("SELECT * FROM access_code WHERE label = $1 ORDER BY created_at", [
      waitlistService.inviteCodeLabel(email),
    ]);
  const mailsTo = (email: string) =>
    query<{ name: string; subject: string; text: string }>(
      "SELECT name, subject, text FROM notification_outbox WHERE recipient = $1",
      [email],
    );
  const invitesOf = (email: string) =>
    query<{ changes: Record<string, unknown> }>(
      "SELECT changes FROM admin_audit_log WHERE action = 'waitlist.invite' AND changes -> 'email' ->> 1 = $1",
      [email],
    );
  const stored = async (id: string) =>
    (
      await query<{ invited_at: Date | null; invite_code_id: string | null }>(
        "SELECT invited_at, invite_code_id FROM waitlist_entry WHERE id = $1",
        [id],
      )
    )[0];

  it("makes a one-use code, mails its /join link once, records invited-at and an audit entry", async () => {
    const { id, email } = await person();
    const sent = await staff.admin.waitlist.invite({ id });

    const [code, ...more] = await codesFor(email);
    if (!code) throw new Error("no code");
    expect(more).toEqual([]);
    expect(code).toMatchObject({ max_uses: 1, use_count: 0, revoked_at: null });

    const mails = await mailsTo(email);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ name: "waitlistInvite" });
    expect(mails[0]?.text).toContain(`/join/${code.code}`);
    expect(mails[0]?.subject).not.toContain(code.code);

    const row = await stored(id);
    expect(row?.invite_code_id).toBe(code.id);
    expect(row?.invited_at?.toISOString()).toBe(sent.invitedAt);
    const [entry, ...others] = await invitesOf(email);
    expect(others).toEqual([]);
    expect(entry?.changes).toMatchObject({ code: [null, code.code] });
  });

  it("Send again revokes the earlier unused code and mails a new one", async () => {
    const { id, email } = await person();
    await staff.admin.waitlist.invite({ id });
    const again = await staff.admin.waitlist.invite({ id });
    expect(again.revoked).toBe(true);

    const [first, second] = await codesFor(email);
    expect(first?.revoked_at).not.toBeNull();
    expect(second).toMatchObject({ revoked_at: null, max_uses: 1 });
    expect((await stored(id))?.invite_code_id).toBe(second?.id);
    expect(await mailsTo(email)).toHaveLength(2);
    expect(await invitesOf(email)).toHaveLength(2);
  });

  it("lists where each invite stands: unused, used, expired or revoked, a used one staying used", async () => {
    const tagged = `inv${randomUUID().slice(0, 8)}`;
    const entries = [];
    for (const label of ["unused", "used", "expired", "revoked", "usedlate", "never"]) {
      const entry = await waitlistEntryModel.upsertByEmail({
        email: `${tagged}-${label}@example.com`,
        firstName: label,
        caringFor: null,
        heardFrom: null,
        source: { page: "/", utmCampaign: tagged },
      });
      if (isError(entry)) throw new Error(String(entry.code));
      if (label !== "never") await staff.admin.waitlist.invite({ id: entry.id });
      entries.push(entry);
    }
    const codeIdOf = async (label: string) => (await codesFor(`${tagged}-${label}@example.com`))[0]?.id;
    const set = async (label: string, assignments: string) =>
      query(`UPDATE access_code SET ${assignments} WHERE id = $1`, [await codeIdOf(label)]);
    await set("used", "use_count = 1");
    await set("expired", "expires_at = now() - interval '1 minute'");
    await set("revoked", "revoked_at = now()");
    // Used, and since expired: still used.
    await set("usedlate", "use_count = 1, expires_at = now() - interval '1 minute'");

    const states = async () =>
      Object.fromEntries(
        (await staff.admin.waitlist.list({ source: tagged })).entries.map((e) => [
          e.firstName ?? "",
          e.invite,
        ]),
      );
    const expected = {
      unused: "unused",
      used: "used",
      expired: "expired",
      revoked: "revoked",
      usedlate: "used",
      never: null,
    };
    expect(await states()).toEqual(expected);
    const exported = await staff.admin.waitlist.export({ source: tagged });
    expect(Object.fromEntries(exported.map((e) => [e.firstName ?? "", e.invite]))).toEqual(expected);
  });

  it("writes the invite in the language of the page they joined from, English with none", async () => {
    const address = () => `lang-${randomUUID().slice(0, 8)}@example.com`;
    const languageOf = async (email: string) => {
      const [row] = await query<{ id: string; language: string | null }>(
        "SELECT id, language FROM waitlist_entry WHERE email = $1",
        [email],
      );
      if (!row) throw new Error("not joined");
      return row;
    };
    const inviteLanguage = async (id: string, email: string) => {
      await staff.admin.waitlist.invite({ id });
      const [mail] = await query<{ html: string }>(
        "SELECT html FROM notification_outbox WHERE recipient = $1",
        [email],
      );
      return /<html[^>]*\slang="([\w-]+)"/.exec(mail?.html ?? "")?.[1];
    };

    // The Spanish home page's form, and the demo's join from a Spanish page.
    const fromForm = address();
    await clientFor(null, "203.0.113.77").public.waitlist.join({
      email: fromForm,
      language: "es",
      elapsedMs: MIN_FORM_MS + 1000,
    });
    const fromDemo = address();
    if (isError(await waitlistService.joinFromDemo(fromDemo, "es"))) throw new Error("demo join");
    for (const email of [fromForm, fromDemo]) {
      const row = await languageOf(email);
      expect(row.language).toBe("es");
      expect(await inviteLanguage(row.id, email)).toBe("es");
    }

    const { id, email } = await person();
    expect((await languageOf(email)).language).toBeNull();
    expect(await inviteLanguage(id, email)).toBe("en");
  });

  it("sends nothing to a suppressed address, and says so", async () => {
    const { id, email } = await person();
    await emailSuppressionService.suppress(email, "bounce", `evt-${randomUUID()}`);
    expect(await codeOf(staff.admin.waitlist.invite({ id }))).toBe("CONFLICT");
    expect(await codesFor(email)).toEqual([]);
    expect(await mailsTo(email)).toEqual([]);
    expect((await stored(id))?.invited_at).toBeNull();
  });

  it("refuses anyone without accessCodes.write, changing nothing", async () => {
    const { id, email } = await person();
    const member = await createUser("wl-inv-member");
    expect(await codeOf(clientFor(member.ctx.authUser).admin.waitlist.invite({ id }))).toBe("FORBIDDEN");
    const notMailed = () => Promise.reject(new Error("not mailed"));
    const refused = await waitlistService.invite(member.ctx, { id }, { mail: notMailed });
    expect(isError(refused) && refused.code).toBe("staff:notAllowed");
    expect(await codesFor(email)).toEqual([]);
    expect(await mailsTo(email)).toEqual([]);
  });
});
