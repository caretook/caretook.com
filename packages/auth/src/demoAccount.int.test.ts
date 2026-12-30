import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accountSchema, emailKey, getDb, isError, legalAcceptanceSchema, userSchema } from "@caretook/data";
import {
  createMemorySender,
  DEMO_MAIL_KINDS,
  setBackgroundRunner,
  sharedMemorySender,
  withMailKinds,
} from "@caretook/notifications";
import { createUser } from "../../data/test/fixtures";
import { createAuthLimits, startDemo } from ".";

const DEMO = { env: { APP_ENV: "demo" } };

// Auth emails are queued in the background; collect that work so a test can
// wait for it instead of sleeping.
const pending: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void pending.push(work)));
afterAll(() => setBackgroundRunner(null));

// The email senders read the environment themselves.
beforeEach(() => void vi.stubEnv("APP_ENV", "demo"));
afterEach(() => void vi.unstubAllEnvs());

const mailTo = async (to: string) => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
  return sharedMemorySender()
    .sent.filter((m) => m.to === to)
    .map((m) => m.name);
};

/** Where the last mail's link to `to` goes on to once signed in. */
const nextOf = async (to: string) => {
  await mailTo(to);
  const text = sharedMemorySender()
    .sent.filter((m) => m.to === to)
    .at(-1)?.text;
  const link = text?.match(/https?:\/\/\S+[?&]token=\S+/)?.[0];
  if (!link) throw new Error(`no link in: ${text}`);
  return new URL(link).searchParams.get("next");
};

const randomIp = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const fresh = () => crypto.randomUUID().slice(0, 8);
const unknownEmail = () => `visitor-${fresh()}@example.com`;

const accountsFor = (address: string) =>
  getDb()
    .select()
    .from(userSchema)
    .where(eq(userSchema.emailKey, emailKey(address)));

const rowsOf = async (userId: string) => ({
  credentials: await getDb().select().from(accountSchema).where(eq(accountSchema.userId, userId)),
  acceptances: await getDb()
    .select()
    .from(legalAcceptanceSchema)
    .where(eq(legalAcceptanceSchema.userId, userId)),
});

describe("startDemo", () => {
  it("makes one unconfirmed account with no password or acceptance, and sends the demo's first link", async () => {
    const email = unknownEmail();
    expect(await startDemo({ email, clientIp: randomIp() }, DEMO)).toEqual({ email });

    const [user, ...others] = await accountsFor(email);
    expect(others).toEqual([]);
    expect(user).toMatchObject({ email, emailVerified: false, name: email.split("@")[0] });
    expect(await rowsOf(user!.id)).toEqual({ credentials: [], acceptances: [] });
    expect(await mailTo(email)).toEqual(["demoFirstLink"]);
    expect(await nextOf(email)).toBe("/app");

    // Asked again before confirming: nothing new, the first link again.
    expect(await startDemo({ email, clientIp: randomIp() }, DEMO)).toEqual({ email });
    expect(await accountsFor(email)).toHaveLength(1);
    expect(await mailTo(email)).toEqual(["demoFirstLink", "demoFirstLink"]);
  });

  it("sends a confirmed account the demo's link back, through the passkey page, which only asks", async () => {
    const { user } = await createUser("demo-confirmed");
    await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.id, user.id));
    expect(await startDemo({ email: user.email, clientIp: randomIp() }, DEMO)).toEqual({ email: user.email });
    expect(await mailTo(user.email)).toEqual(["demoBackLink"]);
    expect(await nextOf(user.email)).toBe("/passkey-offer?ask=1");
    expect(await accountsFor(user.email)).toHaveLength(1);
  });

  it("sends only mail the demo's sender lets out, to a new visitor and a returning one", async () => {
    const { user } = await createUser("demo-returning");
    await getDb().update(userSchema).set({ emailVerified: true }).where(eq(userSchema.id, user.id));
    const inner = createMemorySender();
    const sender = withMailKinds(inner, DEMO_MAIL_KINDS);
    for (const email of [unknownEmail(), user.email]) {
      await startDemo({ email, clientIp: randomIp() }, DEMO);
      expect(await mailTo(email)).toHaveLength(1);
      const mail = sharedMemorySender().sent.find((m) => m.to === email)!;
      expect(await sender.send(mail)).toMatchObject({ status: "sent" });
    }
    expect(inner.sent).toHaveLength(2);
  });

  it("makes one account for starts at once, each answered alike", async () => {
    const email = unknownEmail();
    const answers = await Promise.all(
      Array.from({ length: 5 }, () => startDemo({ email, clientIp: randomIp() }, DEMO)),
    );
    expect(answers).toEqual(Array.from({ length: 5 }, () => ({ email })));
    expect(await accountsFor(email)).toHaveLength(1);
  });

  it("refuses outside the demo and writes nothing", async () => {
    const email = unknownEmail();
    for (const env of [{}, { APP_ENV: "staging" }, { APP_ENV: "production" }]) {
      const answer = await startDemo({ email, clientIp: randomIp() }, { env });
      expect(isError(answer) && answer.code).toBe("demo:off");
    }
    expect(await accountsFor(email)).toEqual([]);
    expect(await mailTo(email)).toEqual([]);
  });

  it("past the per-network limit writes and sends nothing, with the same answer", async () => {
    const limits = createAuthLimits({ enabled: true, limits: { signUpIp: 1 } });
    const clientIp = randomIp();
    const domain = `care-${fresh()}.example.com`;
    const first = `visitor-${fresh()}@${domain}`;
    expect(await startDemo({ email: first, clientIp }, { ...DEMO, limits })).toEqual({ email: first });
    expect(await mailTo(first)).toEqual(["demoFirstLink"]);

    const refused = `visitor-${fresh()}@${domain}`;
    expect(await startDemo({ email: refused, clientIp }, { ...DEMO, limits })).toEqual({ email: refused });
    expect(await accountsFor(refused)).toEqual([]);
    expect(await mailTo(refused)).toEqual([]);
  });
});
