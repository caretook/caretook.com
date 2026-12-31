import { calendar, emails } from "@caretook/data/i18n/server";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEV_SUPPORT_EMAIL, getMailConfig, getSupportEmail, isCheckBuild, parseAllowlist } from "./config";
import { contactSubject, PRIVACY_SUBJECT_FLAG } from "./templates/contactMessage";
import { extractLinks } from "./devMail";
import { linkBuilder } from "./links";
import { inBackground, retryDelayMs, SUPPRESSION_EXEMPT, setBackgroundRunner } from "./outbox";
import { NOTIFICATIONS } from "./registry";
import { renderNotification } from "./render";
import { createMemorySender, DEMO_MAIL_KINDS, isAllowlisted, withAllowlist, withMailKinds } from "./senders";

const APP_URL = "https://app.example.test";
const ctx = { recipient: "someone@example.com", appUrl: APP_URL };

// Valid data for every notification. A new notification adds its sample
// here, so every template is rendered by the tests below.
const SAMPLES: { [N in keyof typeof NOTIFICATIONS]: Parameters<typeof renderNotification<N>>[1] } = {
  testMessage: { name: "Avery", message: "Hello from the dev mailbox", path: "/app/settings" },
  verifyEmail: { name: "Avery", token: "eyJhbGciOiJIUzI1NiJ9.eyJlbWFpbCI6ImEifQ.sig-_x" },
  resetPassword: { name: "Avery", token: "resetToken123" },
  groupInvite: {
    groupName: "Grandma Example",
    inviterName: "Avery",
    role: "caretaker",
    token: "inviteTok_123-x",
  },
  appInvite: {
    appName: "Harbor Notes",
    appSlug: "harbor-notes",
    hasLogo: true,
    inviterName: "Avery",
    token: "appInviteTok_1-x",
  },
  joinRequested: {
    groupId: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001",
    groupName: "Grandma Example",
    requesterName: "Robin",
    requesterEmail: "robin@example.com",
    role: "viewer",
  },
  joinApproved: {
    name: "Robin",
    groupId: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001",
    groupName: "Grandma Example",
    role: "viewer",
  },
  joinDeclined: { name: "Robin", groupName: "Grandma Example" },
  ownerInvite: { groupName: "Grandpa Example", token: "ownerTok_456-y" },
  contactMessage: {
    messageId: "6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7",
    name: "Robin Example",
    email: "robin@example.com",
    topic: "question",
    message: "Can my brother use it on his phone?\nThanks!",
  },
  problemReport: { reportId: "0b9d3c1e-7a2f-4e65-9c48-1d2e3f4a5b6c" },
  accessCodeExistingAccount: {},
  signInEmail: { token: "magicTokenABC", code: "135790", next: "/app/groups/x/timeline" },
  appointmentReminder: {
    summary: "Appointment for Edie",
    when: "Thu, Nov 19 · 9:00–10:00 AM PST",
    recipientName: "Edie",
    itemPath: "/app/groups/0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001/entries/0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0002",
    unsubscribePath: "/api/reminders/unsubscribe/tok.en.sig",
  },
  todoDue: {
    summary: "Todo for Edie",
    when: "Thu, Nov 19 · 9:00 AM PST",
    recipientName: "Edie",
    itemPath: "/app/groups/0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001/todos/0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0003",
    unsubscribePath: "/api/reminders/unsubscribe/tok.en.sig",
  },
  assistantsRequested: {
    groupId: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001",
    groupName: "Grandma Example",
    memberName: "Robin",
  },
  staffGroupChange: {
    groupId: "0b6f3c1e-5d1a-4c2e-9a77-3f1d2b8c0001",
    groupName: "Grandma Example",
    change: { kind: "roleChanged", memberName: "Robin", from: "viewer", to: "caretaker" },
    supportEmail: "support@example.com",
  },
  approveEmailChange: { name: "Avery", newEmail: "avery.new@example.com", token: "eyJhbGci.approve-x.sig_1" },
  confirmNewEmail: { name: "Avery", token: "eyJhbGci.confirm-x.sig_2" },
  twoFactorChanged: { name: "Avery", change: "on", supportEmail: "support@example.com" },
  demoFirstLink: { token: "eyJhbGci.demo-x.sig_3" },
  demoBackLink: { token: "magicTokenDEMO" },
  firstAccountCode: { code: "CARE-7K3M-Q9TD" },
  waitlistInvite: { code: "CARE-7K3M-Q9TD", firstName: "Robin" },
  passkeyChanged: { name: "Avery", change: "added", supportEmail: "support@example.com" },
  passkeyOnlySignIn: {},
};

// Notifications whose email carries no link.
const LINKLESS = new Set<keyof typeof NOTIFICATIONS>(["passkeyOnlySignIn", "contactMessage"]);

// The one help page an email may also link to, off APP_URL. Written out: an
// email already sent keeps the address.
const HELP_LINKS: Partial<Record<keyof typeof NOTIFICATIONS, string>> = {
  waitlistInvite: "https://help.caretook.com/start/setup/",
  groupInvite: "https://help.caretook.com/start/invited/",
};

// Mail to the team, which stays English.
const TEAM_MAIL = new Set<keyof typeof NOTIFICATIONS>([
  "contactMessage",
  "problemReport",
  "firstAccountCode",
]);

type Text = { readonly [key: string]: string | Text };

/** Every sentence of a namespace, cut at its placeholders: the English a translated email may not show. */
const englishPieces = (text: Text): string[] =>
  Object.values(text).flatMap((value) =>
    typeof value === "string"
      ? value
          .split(/\{\{\w+\}\}/)
          .map((piece) => piece.trim())
          .filter((piece) => piece.length >= 12)
      : englishPieces(value),
  );
/** The `lang` of an email's `<html>`. */
const langOf = (html: string) => /<html[^>]*\slang="([\w-]+)"/.exec(html)?.[1];

const ENGLISH_PIECES = [...englishPieces(emails.text), ...englishPieces(calendar.text)];

describe("the registry", () => {
  it("has a sample for every notification, keyed by its own name", () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(NOTIFICATIONS).sort());
    for (const [key, definition] of Object.entries(NOTIFICATIONS)) expect(definition.name).toBe(key);
  });

  it.each(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[])(
    "%s renders a subject, HTML and non-empty plain text",
    async (name) => {
      const out = await renderNotification(name, SAMPLES[name], ctx);
      if ("code" in out) throw new Error(String(out.code));
      expect(out.subject.length).toBeGreaterThan(0);
      expect(out.html).toContain("<html");
      expect(out.text.trim().length).toBeGreaterThan(0);
    },
  );

  it.each(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[])(
    "%s builds every link on APP_URL",
    async (name) => {
      const out = await renderNotification(name, SAMPLES[name], ctx);
      if ("code" in out) throw new Error(String(out.code));
      const links = extractLinks(out.html);
      if (!LINKLESS.has(name)) expect(links.length).toBeGreaterThan(0);
      const help = HELP_LINKS[name];
      expect(links.filter((link) => !link.startsWith(`${APP_URL}/`))).toEqual(help ? [help] : []);
      // The plain text carries the same links.
      for (const link of links) expect(out.text).toContain(link);
    },
  );

  it.each((Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]).filter((name) => !TEAM_MAIL.has(name)))(
    "%s is written in the recipient's language, English by default",
    async (name) => {
      const english = await renderNotification(name, SAMPLES[name], ctx);
      const spanish = await renderNotification(name, SAMPLES[name], { ...ctx, language: "es" });
      if ("code" in english || "code" in spanish) throw new Error("render failed");
      expect(langOf(english.html)).toBe("en");
      expect(langOf(spanish.html)).toBe("es");
      expect(spanish.text).not.toBe(english.text);
      for (const piece of ENGLISH_PIECES) {
        expect(`${spanish.subject}\n${spanish.text}\n${spanish.html}`).not.toContain(piece);
      }
    },
  );

  it.each([
    ["waitlistInvite", `${APP_URL}/join/CARE-7K3M-Q9TD`],
    ["groupInvite", `${APP_URL}/invite/inviteTok_123-x`],
  ] as const)("%s carries its app link, then its help page, in each language", async (name, appLink) => {
    const help = HELP_LINKS[name]!;
    for (const language of ["en", "es"] as const) {
      const out = await renderNotification(name, SAMPLES[name], { ...ctx, language });
      if ("code" in out) throw new Error(String(out.code));
      expect(extractLinks(out.html)).toEqual([appLink, help]);
      expect(out.text.match(/https?:\/\/[^\s\]]+/g)).toEqual([appLink, help]);
    }
  });

  it("keeps mail to the team in English, whatever the language asked for", async () => {
    const out = await renderNotification("contactMessage", SAMPLES.contactMessage, {
      ...ctx,
      language: "es",
    });
    if ("code" in out) throw new Error(String(out.code));
    expect(langOf(out.html)).toBe("en");
  });

  it("puts each account email's secret where the reader needs it", async () => {
    const render = async <N extends keyof typeof SAMPLES>(name: N) => {
      const out = await renderNotification(name, SAMPLES[name], ctx);
      if ("code" in out) throw new Error(String(out.code));
      return out;
    };
    const verify = await render("verifyEmail");
    expect(extractLinks(verify.html)).toEqual([`${APP_URL}/verify-email?token=${SAMPLES.verifyEmail.token}`]);
    expect(extractLinks((await render("resetPassword")).html)).toEqual([
      `${APP_URL}/reset-password?token=resetToken123`,
    ]);
    const signIn = await render("signInEmail");
    const [magic] = extractLinks(signIn.html);
    const url = new URL(magic ?? "");
    // The app's page with the button, never the endpoint a preview's fetch would use up (B-3109).
    expect(`${url.origin}${url.pathname}`).toBe(`${APP_URL}/sign-in-link`);
    expect(url.searchParams.get("token")).toBe("magicTokenABC");
    expect(url.searchParams.get("next")).toBe("/app/groups/x/timeline");
    // Headed where the app has no page, it links to the address that stays in the browser.
    const staff = await renderNotification(
      "signInEmail",
      { ...SAMPLES.signInEmail, next: "/passkey-offer?next=%2Fadmin" },
      ctx,
    );
    const inBrowser = new URL(extractLinks("html" in staff ? staff.html : "")[0] ?? "");
    expect(`${inBrowser.origin}${inBrowser.pathname}`).toBe(`${APP_URL}/sign-in-link/web`);
    expect(Object.fromEntries(inBrowser.searchParams)).toEqual({
      token: "magicTokenABC",
      next: "/passkey-offer?next=%2Fadmin",
    });
    // One email, both ways in: the link and the code, in HTML and plain text.
    expect(signIn.html).toContain("135790");
    expect(signIn.text).toContain("135790");
    expect(signIn.subject).not.toContain("135790");
    const first = await render("firstAccountCode");
    expect(extractLinks(first.html)).toEqual([`${APP_URL}/join/CARE-7K3M-Q9TD`]);
    expect(first.subject).not.toContain("7K3M");
    expect(NOTIFICATIONS.firstAccountCode.sensitive).toBe(true);
    expect(SUPPRESSION_EXEMPT).toContain("firstAccountCode");
    const existing = await render("accessCodeExistingAccount");
    expect(extractLinks(existing.html)).toEqual([`${APP_URL}/sign-in?redirectTo=%2Fapp%2Fgroups%2Fnew`]);
  });

  it("refuses a sign-in code that isn't six digits, and a token with odd characters", async () => {
    expect(await renderNotification("signInEmail", { token: "t", code: "12345" }, ctx)).toMatchObject({
      code: "notify:invalidData",
    });
    expect(await renderNotification("resetPassword", { token: 'x" onclick="y' }, ctx)).toMatchObject({
      code: "notify:invalidData",
    });
    expect(
      await renderNotification("signInEmail", { token: "t", code: "123456", next: "//evil.example" }, ctx),
    ).toMatchObject({
      code: "notify:invalidData",
    });
  });

  it("refuses bad data before rendering", async () => {
    const out = await renderNotification("testMessage", { name: "", message: 42 } as never, ctx);
    expect(out).toMatchObject({ code: "notify:invalidData" });
    const issues = (out as { meta?: { issues?: { path: string }[] } }).meta?.issues ?? [];
    expect(issues.map((i) => i.path).sort()).toEqual(["message", "name"]);
  });

  it("refuses a link that leaves the app", async () => {
    const out = await renderNotification(
      "testMessage",
      { name: "A", message: "B", path: "//evil.example" },
      ctx,
    );
    expect(out).toMatchObject({ code: "notify:invalidData" });
  });
});

describe("linkBuilder", () => {
  const link = linkBuilder("http://localhost:6873");
  it("builds absolute links on APP_URL with query params", () => {
    expect(link("/invite/abc", { a: "1 2" })).toBe("http://localhost:6873/invite/abc?a=1+2");
  });
  it("refuses anything but an app path", () => {
    expect(() => link("https://evil.example/x")).toThrow();
    expect(() => link("//evil.example/x")).toThrow();
  });
});

describe("the allowlist", () => {
  const message = {
    name: "testMessage",
    from: "f@example.com",
    subject: "s",
    html: "<p>h</p>",
    text: "t",
    idempotencyKey: "k",
  };

  it("matches addresses and @domains, ignoring case and spaces", () => {
    const list = parseAllowlist(" Dev@Example.com , @team.example ");
    expect(isAllowlisted("dev@example.com", list)).toBe(true);
    expect(isAllowlisted(" DEV@example.COM ", list)).toBe(true);
    expect(isAllowlisted("anyone@team.example", list)).toBe(true);
    expect(isAllowlisted("other@example.com", list)).toBe(false);
    expect(isAllowlisted("x@evilteam.example", list)).toBe(false);
  });

  it("doesn't send to an address off the list", async () => {
    const inner = createMemorySender();
    const sender = withAllowlist(inner, ["dev@example.com"]);
    expect(await sender.send({ ...message, to: "stranger@example.com" })).toMatchObject({
      status: "skipped",
    });
    expect(inner.sent).toHaveLength(0);
    expect(await sender.send({ ...message, to: "dev@example.com" })).toMatchObject({ status: "sent" });
    expect(inner.sent.map((m) => m.to)).toEqual(["dev@example.com"]);
  });
});

describe("the demo's mail kinds", () => {
  const message = {
    to: "visitor@example.com",
    from: "f@example.com",
    subject: "s",
    html: "<p>h</p>",
    text: "t",
    idempotencyKey: "k",
  };

  it("sends its kinds to any address and skips the rest without calling the inner sender", async () => {
    const inner = createMemorySender();
    const sender = withMailKinds(inner, DEMO_MAIL_KINDS);
    expect(DEMO_MAIL_KINDS).toContain("problemReport");
    for (const name of DEMO_MAIL_KINDS)
      expect(await sender.send({ ...message, name })).toMatchObject({ status: "sent" });
    for (const name of ["groupInvite", "appointmentReminder", "todoDue"])
      expect(await sender.send({ ...message, name })).toEqual({
        status: "skipped",
        reason: "Not a kind of mail the demo sends",
      });
    expect(inner.sent.map((m) => m.name)).toEqual([...DEMO_MAIL_KINDS]);
  });

  it("says in the team's email that a problem report came from the demo (B-2599)", async () => {
    const { reportId } = SAMPLES.problemReport;
    const [real, demo] = await Promise.all(
      [false, true].map((sentFromDemo) =>
        renderNotification("problemReport", { reportId, demo: sentFromDemo }, ctx),
      ),
    );
    expect(real).toMatchObject({ subject: "A problem report arrived" });
    expect(demo).toMatchObject({ subject: "A problem report arrived from the demo" });
  });

  it("words the demo's links apart from the standard emails, and from each other", async () => {
    for (const language of ["en", "es"] as const) {
      const outs = await Promise.all(
        (["verifyEmail", "signInEmail", "demoFirstLink", "demoBackLink"] as const).map((name) =>
          renderNotification(name, SAMPLES[name], { ...ctx, language }),
        ),
      );
      const subjects = outs.map((out) => ("code" in out ? "" : out.subject));
      expect(subjects).not.toContain("");
      expect(new Set(subjects).size).toBe(4);
    }
  });

  it.each(["demoFirstLink", "demoBackLink"] as const)(
    "%s warns in a pale yellow block, its sign left out of the plain text",
    async (name) => {
      const out = await renderNotification(name, SAMPLES[name], ctx);
      if ("code" in out) throw new Error(String(out.code));
      const block = /<table[^>]*background-color:#fffaef.*?<\/table>/s.exec(out.html)?.[0];
      expect(block).toContain("Please don&#x27;t enter real health information");
      expect(block).toContain("\u26a0");
      expect(block).not.toContain("<img");
      expect(out.text).toContain("Please don't enter real health information");
      expect(out.text).not.toContain("\u26a0");
    },
  );

  it.each([
    ["demoFirstLink", "/verify-email", "next"],
    ["demoBackLink", "/sign-in-link", "next"],
  ] as const)("%s carries one link, to %s, that lands in /app", async (name, path, landing) => {
    const out = await renderNotification(name, SAMPLES[name], ctx);
    if ("code" in out) throw new Error(String(out.code));
    const links = extractLinks(out.html);
    expect(links).toHaveLength(1);
    const url = new URL(links[0]!);
    expect(url.pathname).toBe(path);
    expect(url.searchParams.get("token")).toBe(SAMPLES[name].token);
    expect(url.searchParams.get(landing)).toBe("/app");
  });

  it.each(["demoFirstLink", "demoBackLink"] as const)(
    "%s is sensitive and reaches a suppressed address",
    (name) => {
      expect(NOTIFICATIONS[name].sensitive).toBe(true);
      expect(SUPPRESSION_EXEMPT).toContain(name);
    },
  );

  it("is a demo config that isn't allowlisted", () => {
    const resend = { NODE_ENV: "production", APP_URL, RESEND_API_KEY: "re_x" } as const;
    expect(getMailConfig({ ...resend, APP_ENV: " demo " })).toMatchObject({ demo: true, allowlisted: false });
    expect(getMailConfig({ ...resend, APP_ENV: "staging" }).demo).toBe(false);
    expect(getMailConfig({ ...resend, APP_ENV: "production" }).demo).toBe(false);
    expect(getMailConfig({ ...resend }).demo).toBe(false);
  });
});

describe("getMailConfig", () => {
  it("defaults to log in dev and memory in tests", () => {
    expect(getMailConfig({ NODE_ENV: "development" }).sender).toBe("log");
    expect(getMailConfig({ NODE_ENV: "test" }).sender).toBe("memory");
  });

  it("refuses production without a Resend key, or with a dev sender", () => {
    expect(() => getMailConfig({ NODE_ENV: "production", APP_URL })).toThrow(/RESEND_API_KEY/);
    expect(() =>
      getMailConfig({ NODE_ENV: "production", APP_URL, MAIL_SENDER: "log", RESEND_API_KEY: "re_x" }),
    ).toThrow(/not allowed/);
    expect(getMailConfig({ NODE_ENV: "production", APP_URL, RESEND_API_KEY: "re_x" }).sender).toBe("resend");
  });

  it("lets a check build on this machine use the dev mailbox in production", () => {
    const check = { NODE_ENV: "production", VITE_CHECK_BUILD: "1" } as const;
    expect(isCheckBuild({ ...check, APP_URL: "http://localhost:6673" })).toBe(true);
    expect(isCheckBuild({ ...check, APP_URL: "http://127.0.0.1:6673/" })).toBe(true);
    expect(getMailConfig({ ...check, APP_URL: "http://localhost:6673" }).sender).toBe("log");
    expect(getMailConfig({ ...check, APP_URL: "http://127.0.0.1:6673", MAIL_SENDER: "log" }).sender).toBe(
      "log",
    );
    // Never memory, even in a check build.
    expect(() =>
      getMailConfig({ ...check, APP_URL: "http://localhost:6673", MAIL_SENDER: "memory" }),
    ).toThrow(/not allowed/);
  });

  it("refuses a check build with a public APP_URL, and production without the flag", () => {
    const publicUrl = {
      NODE_ENV: "production",
      VITE_CHECK_BUILD: "1",
      APP_URL: "https://caretook.com",
    } as const;
    expect(isCheckBuild(publicUrl)).toBe(false);
    expect(() => getMailConfig(publicUrl)).toThrow(/RESEND_API_KEY/);
    expect(() => getMailConfig({ ...publicUrl, MAIL_SENDER: "log", RESEND_API_KEY: "re_x" })).toThrow(
      /not allowed/,
    );
    expect(isCheckBuild({ NODE_ENV: "production", APP_URL: "http://localhost:6673" })).toBe(false);
    expect(() =>
      getMailConfig({ NODE_ENV: "production", APP_URL: "http://localhost:6673", MAIL_SENDER: "log" }),
    ).toThrow(/not allowed/);
    expect(isCheckBuild({ NODE_ENV: "production", VITE_CHECK_BUILD: "1" })).toBe(false);
    expect(
      isCheckBuild({ NODE_ENV: "production", VITE_CHECK_BUILD: "1", APP_URL: "http://localhost.evil.com" }),
    ).toBe(false);
  });

  it("allowlists outside production and on staging, which runs as production (hosting slice 1)", () => {
    const resend = { NODE_ENV: "production", APP_URL, RESEND_API_KEY: "re_x" } as const;
    expect(getMailConfig({ ...resend, APP_ENV: "production" }).allowlisted).toBe(false);
    expect(getMailConfig({ ...resend, APP_ENV: " production " }).allowlisted).toBe(false);
    expect(getMailConfig({ ...resend, APP_ENV: "staging" }).allowlisted).toBe(true);
    expect(getMailConfig({ NODE_ENV: "development" }).allowlisted).toBe(true);
    expect(getMailConfig({ NODE_ENV: "test" }).allowlisted).toBe(true);
  });

  it.each([undefined, "", " ", "prod", "Production", "stagin"])(
    "allowlists in production when APP_ENV is missing or mistyped (%j)",
    (appEnv) => {
      const env = { NODE_ENV: "production", APP_URL, RESEND_API_KEY: "re_x", APP_ENV: appEnv } as const;
      expect(getMailConfig(env).allowlisted).toBe(true);
      expect(getMailConfig({ ...env, VERCEL: "1" }).allowlisted).toBe(true);
    },
  );

  it("trims a trailing slash from APP_URL", () => {
    expect(getMailConfig({ NODE_ENV: "test", APP_URL: "http://localhost:6873/" }).appUrl).toBe(
      "http://localhost:6873",
    );
  });
});

describe("setBackgroundRunner", () => {
  afterEach(() => {
    setBackgroundRunner(null);
    vi.restoreAllMocks();
  });

  // Vercel's waitUntil gets each piece of work, already caught.
  it("hands the runner work that never rejects", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const seen: Promise<unknown>[] = [];
    setBackgroundRunner((work) => void seen.push(work));
    inBackground(() => Promise.reject(new Error("fictional failure")));
    inBackground(() => Promise.resolve("sent"));
    expect(seen).toHaveLength(2);
    await expect(seen[0]).resolves.toBeUndefined();
    await expect(seen[1]).resolves.toBe("sent");
  });
});

describe("retryDelayMs", () => {
  it("doubles from a minute and caps at six hours", () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([60_000, 120_000, 240_000, 480_000]);
    expect(retryDelayMs(20)).toBe(6 * 60 * 60_000);
  });
});

describe("groupInvite", () => {
  it("names the group and the inviter, and says the role", async () => {
    const out = await renderNotification("groupInvite", SAMPLES.groupInvite, ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(out.subject).toBe("Avery invited you to Grandma Example's care group on Caretook");
    expect(out.text).toContain("as a caretaker");
  });

  it("never carries health details, even when handed some", async () => {
    const sentinel = "SENTINEL-HEALTH-9431";
    const out = await renderNotification(
      "groupInvite",
      {
        ...SAMPLES.groupInvite,
        // Fields a careless caller might pass: the template has no place for them.
        ...({ symptom: sentinel, note: sentinel, vitals: sentinel, dateOfBirth: sentinel } as object),
      },
      ctx,
    );
    if ("code" in out) throw new Error(String(out.code));
    expect(`${out.subject}${out.html}${out.text}`).not.toContain(sentinel);
  });

  it("falls back to 'Someone' without an inviter's name", async () => {
    const { inviterName: _omit, ...data } = SAMPLES.groupInvite;
    const out = await renderNotification("groupInvite", data, ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(out.subject.startsWith("Someone invited you")).toBe(true);
  });
});

describe("the invite emails", () => {
  it.each(["groupInvite", "appInvite", "ownerInvite"] as const)(
    "%s says the lifetime its invite expires by",
    async (name) => {
      for (const language of ["en", "es"] as const) {
        const out = await renderNotification(name, SAMPLES[name], { ...ctx, language });
        if ("code" in out) throw new Error(String(out.code));
        expect(out.text).toContain(`${INVITE_TTL_DAYS} d`);
        expect(out.text).not.toContain("{{");
      }
    },
  );
});

describe("appInvite", () => {
  it("shows the app's name and logo, and links to its invite", async () => {
    const out = await renderNotification("appInvite", SAMPLES.appInvite, ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(out.subject).toContain("Harbor Notes");
    expect(out.subject).toContain("Avery");
    expect(out.html).toContain("Harbor Notes");
    expect(out.html).toContain(`src="${APP_URL}/accounts/harbor-notes/logo"`);
    expect(out.html).toContain('alt="Harbor Notes"');
    expect(out.text).toContain("Caretook runs the accounts");
    expect(extractLinks(out.html)).toEqual([`${APP_URL}/accounts/harbor-notes/invite/appInviteTok_1-x`]);
  });

  it("has no image without a logo, and reads well without a sender's name", async () => {
    const { inviterName: _omit, ...rest } = SAMPLES.appInvite;
    const out = await renderNotification("appInvite", { ...rest, hasLogo: false }, ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(out.html).not.toContain("<img");
    expect(out.subject).toContain("Harbor Notes");
    expect(out.subject).not.toContain("Avery");
  });

  it("renders in Spanish, and a group invite still says Caretook", async () => {
    const es = await renderNotification("appInvite", SAMPLES.appInvite, { ...ctx, language: "es" });
    if ("code" in es) throw new Error(String(es.code));
    expect(es.subject).toContain("Harbor Notes");
    const en = await renderNotification("appInvite", SAMPLES.appInvite, ctx);
    if ("code" in en) throw new Error(String(en.code));
    expect(es.subject).not.toBe(en.subject);
    const group = await renderNotification("groupInvite", SAMPLES.groupInvite, ctx);
    if ("code" in group) throw new Error(String(group.code));
    expect(group.html).not.toContain("Harbor Notes");
    expect(group.html).toContain("Caretook");
    expect(group.html).not.toContain("<img");
  });
});

describe("email change emails", () => {
  it.each([
    ["approveEmailChange", "approve"],
    ["confirmNewEmail", "confirm"],
  ] as const)("%s links to /verify-email with its token and change=%s", async (name, change) => {
    const out = await renderNotification(name, SAMPLES[name], ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(extractLinks(out.html)).toEqual([
      `${APP_URL}/verify-email?token=${SAMPLES[name].token}&change=${change}`,
    ]);
  });

  it("names the new address in the approval", async () => {
    const out = await renderNotification("approveEmailChange", SAMPLES.approveEmailChange, ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(out.html).toContain("avery.new@example.com");
    expect(out.text).toContain("avery.new@example.com");
  });

  it.each(["approveEmailChange", "confirmNewEmail"] as const)(
    "%s is sensitive, reaches a suppressed address, and refuses a bad token",
    async (name) => {
      expect(NOTIFICATIONS[name].sensitive).toBe(true);
      expect(SUPPRESSION_EXEMPT).toContain(name);
      for (const token of ["", 'x" onclick="y']) {
        const out = await renderNotification(name, { ...SAMPLES[name], token }, ctx);
        expect(out).toMatchObject({ code: "notify:invalidData" });
        // An empty token breaks two rules, so there can be more than one issue.
        const issues = (out as { meta?: { issues?: { path: string }[] } }).meta?.issues ?? [];
        expect(new Set(issues.map((i) => i.path))).toEqual(new Set(["token"]));
      }
    },
  );

  it("refuses a new address that isn't an email", async () => {
    const out = await renderNotification(
      "approveEmailChange",
      { ...SAMPLES.approveEmailChange, newEmail: "not an email" },
      ctx,
    );
    expect(out).toMatchObject({ code: "notify:invalidData", meta: { issues: [{ path: "newEmail" }] } });
  });
});

describe("twoFactorChanged", () => {
  const sample = SAMPLES.twoFactorChanged;
  const changes = ["on", "off", "staffReset"] as const;
  const render = async (data: typeof sample) => {
    const out = await renderNotification("twoFactorChanged", data, ctx);
    if ("code" in out) throw new Error(String(out.code));
    return out;
  };

  it("gives each change its own subject and body", async () => {
    const outs = await Promise.all(changes.map((change) => render({ ...sample, change })));
    expect(new Set(outs.map((o) => o.subject)).size).toBe(changes.length);
    expect(new Set(outs.map((o) => o.text)).size).toBe(changes.length);
  });

  it.each(changes)("%s links only to the account settings and names the support address", async (change) => {
    const out = await render({ ...sample, change });
    const link = `${APP_URL}/app/settings/sign-in`;
    expect(extractLinks(out.html)).toEqual([link]);
    expect(out.text.match(/https?:\/\/[^\s\])]+/g)).toEqual([link]);
    for (const body of [out.html, out.text]) {
      expect(body).toContain(sample.supportEmail);
      expect(body).not.toContain("mailto:");
    }
  });

  it.each(changes)("%s renders with no name", async (change) => {
    const { name: _omit, ...data } = sample;
    const out = await render({ ...data, change });
    expect(out.text).not.toContain("undefined");
    expect(out.text).toContain(sample.supportEmail);
  });

  it.each([
    ["change", "reset"],
    ["supportEmail", "not an email"],
  ])("refuses a bad %s", async (field, value) => {
    const out = await renderNotification("twoFactorChanged", { ...sample, [field]: value }, ctx);
    expect(out).toMatchObject({ code: "notify:invalidData", meta: { issues: [{ path: field }] } });
  });

  it("carries no secret and reaches a suppressed address", () => {
    expect(NOTIFICATIONS.twoFactorChanged).not.toMatchObject({ sensitive: true });
    expect(SUPPRESSION_EXEMPT).toContain("twoFactorChanged");
  });
});

describe("passkeyChanged", () => {
  const sample = SAMPLES.passkeyChanged;
  const changes = ["added", "removed", "staffRemoved"] as const;
  const render = async (data: typeof sample) => {
    const out = await renderNotification("passkeyChanged", data, ctx);
    if ("code" in out) throw new Error(String(out.code));
    return out;
  };

  it("gives each change its own subject and body", async () => {
    const outs = await Promise.all(changes.map((change) => render({ ...sample, change })));
    expect(new Set(outs.map((o) => o.subject)).size).toBe(changes.length);
    expect(new Set(outs.map((o) => o.text)).size).toBe(changes.length);
  });

  it.each(changes)("%s links only to the account settings and names the support address", async (change) => {
    const out = await render({ ...sample, change });
    const link = `${APP_URL}/app/settings/sign-in`;
    expect(extractLinks(out.html)).toEqual([link]);
    for (const body of [out.html, out.text]) expect(body).toContain(sample.supportEmail);
  });

  // Mail queued before `passwordBack` existed lacks it: it says nothing it can't know.
  it("says the password is back only when told so, and that it stops when one is added", async () => {
    const [added, removed, back] = await Promise.all([
      render({ ...sample, change: "added" }),
      render({ ...sample, change: "removed" }),
      render({ ...sample, change: "removed", passwordBack: true }),
    ]);
    expect(added.text).toContain("Your password alone doesn't sign you in");
    expect(added.text).toContain("remove the passkey in Account settings");
    expect(removed.text).not.toContain("signs you in again");
    expect(back.text).toContain("Your password signs you in again.");
  });

  it("says nothing of the password alone to staff whom only a passkey signs in", async () => {
    const { text } = await render({ ...sample, change: "added", passkeyOnly: true });
    expect(text).not.toContain("Your password alone");
  });

  it("refuses an unknown change", async () => {
    const out = await renderNotification("passkeyChanged", { ...sample, change: "renamed" as never }, ctx);
    expect(out).toMatchObject({ code: "notify:invalidData", meta: { issues: [{ path: "change" }] } });
  });

  it("carries no secret and reaches a suppressed address", () => {
    expect(NOTIFICATIONS.passkeyChanged).not.toMatchObject({ sensitive: true });
    expect(SUPPRESSION_EXEMPT).toContain("passkeyChanged");
  });
});

describe("join request emails", () => {
  it("link to the group's Members page, the group and the app", async () => {
    const linksOf = async <N extends "joinRequested" | "joinApproved" | "joinDeclined">(name: N) => {
      const out = await renderNotification(name, SAMPLES[name], ctx);
      if ("code" in out) throw new Error(String(out.code));
      return { links: extractLinks(out.html), out };
    };
    const groupId = SAMPLES.joinRequested.groupId;
    const asked = await linksOf("joinRequested");
    expect(asked.links).toEqual([`${APP_URL}/app/groups/${groupId}/settings/members`]);
    expect(asked.out.subject).toBe("Robin asked to join Grandma Example's care group");
    expect(asked.out.text).toContain("robin@example.com");
    expect((await linksOf("joinApproved")).links).toEqual([`${APP_URL}/app/groups/${groupId}`]);
    expect((await linksOf("joinDeclined")).links).toEqual([`${APP_URL}/app`]);
  });

  it("refuses a role a link can't grant", async () => {
    const out = await renderNotification(
      "joinRequested",
      { ...SAMPLES.joinRequested, role: "admin" as never },
      ctx,
    );
    expect("code" in out && out.code).toBe("notify:invalidData");
  });
});

describe("assistantsRequested", () => {
  it("names the member and the group, and links to the group's Assistants page", async () => {
    const out = await renderNotification("assistantsRequested", SAMPLES.assistantsRequested, ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(out.subject).toBe("Robin asked to turn on assistants for Grandma Example's care group");
    expect(out.text).toContain("Robin would like to connect their own AI assistant");
    expect(extractLinks(out.html)).toEqual([
      `${APP_URL}/app/groups/${SAMPLES.assistantsRequested.groupId}/settings/assistants`,
    ]);
  });

  it("never carries health details, even when handed some", async () => {
    const sentinel = "SENTINEL-HEALTH-5520";
    const out = await renderNotification(
      "assistantsRequested",
      { ...SAMPLES.assistantsRequested, ...({ symptom: sentinel, note: sentinel } as object) },
      ctx,
    );
    if ("code" in out) throw new Error(String(out.code));
    expect(`${out.subject}${out.html}${out.text}`).not.toContain(sentinel);
  });
});

describe("contact messages", () => {
  it("flag privacy topics in the subject, and only those", () => {
    expect(contactSubject({ name: "Robin", topic: "privacy" })).toMatch(/^\[Privacy\] /);
    for (const topic of ["question", "help", "other"] as const)
      expect(contactSubject({ name: "Robin", topic })).not.toContain(PRIVACY_SUBJECT_FLAG);
  });

  it("carry the visitor's address and message in the body", async () => {
    const out = await renderNotification("contactMessage", SAMPLES.contactMessage, ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(out.text).toContain("robin@example.com");
    expect(out.text).toContain("Can my brother use it on his phone?");
  });

  it("go to SUPPORT_EMAIL, with a fictional default outside production", () => {
    expect(getSupportEmail({ SUPPORT_EMAIL: " help@caretook.test " })).toBe("help@caretook.test");
    expect(getSupportEmail({ NODE_ENV: "development" })).toBe(DEV_SUPPORT_EMAIL);
    expect(() => getSupportEmail({ NODE_ENV: "production" })).toThrow(/SUPPORT_EMAIL/);
  });
});

describe("passkeyOnlySignIn", () => {
  it("carries no link and no code, and reaches a suppressed address", async () => {
    const out = await renderNotification("passkeyOnlySignIn", {}, ctx);
    if ("code" in out) throw new Error(String(out.code));
    expect(extractLinks(out.html)).toEqual([]);
    expect(out.text).not.toMatch(/\d{6}/);
    expect(SUPPRESSION_EXEMPT).toContain("passkeyOnlySignIn");
  });
});
