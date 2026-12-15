import type { BreachCheck } from "./breachedPassword";
import type { SignUpWithTicketOptions, Ticket } from "./tickets";

import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  accessCodeRedemptionSchema,
  accessCodeSchema,
  accessCodeService,
  accountSchema,
  careGroupInviteSchema,
  careGroupInviteService,
  emailKey,
  getDb,
  isError,
  userSchema,
} from "@caretook/data";
import { setBackgroundRunner, sharedMemorySender } from "@caretook/notifications";
import { createGroup, createUser, ok } from "../../data/test/fixtures";
import { createAuthLimits, getAuth, signUpWithTicket } from ".";

// The breached-password check at sign-up, with every kind of ticket. Each
// test makes its own ticket, and its address has its own domain (`limits`
// counts by domain, and every run's counts are in one database).

const BREACHED = "a leaked fictional passphrase";
const CLEAN = "a brand new fictional passphrase";
const SECOND = 1_000;

const breached: BreachCheck = (password) => Promise.resolve(password === BREACHED);

const newEmail = () => `sign-up@${crypto.randomUUID()}.example.com`;
// Unique per test: the counts are by address.
const newIp = () => `10.${Array.from({ length: 3 }, () => Math.floor(Math.random() * 256)).join(".")}`;

const KINDS = ["email invite", "link", "access code"] as const;
type Kind = (typeof KINDS)[number];

/** What each ticket answers past a limit. */
const LIMITED = {
  "email invite": "ticket:invalid",
  link: "ticket:invalid",
  "access code": "accessCodeService:unusable",
} as const;

/** A ticket of `kind` (an email invite's for `email`), a way to sign up with it, and its rows. */
const ticketOf = async (kind: Kind, email: string) => {
  const maker = await createUser("breached-sign-up", kind === "access code" ? "admin" : "member");
  const signUp = (ticket: Ticket) => async (password: string, opts: SignUpWithTicketOptions) => {
    const answer = await signUpWithTicket(
      { ticket, name: "Robin Example", email, password },
      { clientIp: newIp(), ...opts },
    );
    return isError(answer) ? { code: answer.code, meta: answer.meta } : answer;
  };

  if (kind === "access code") {
    const { id, code } = ok(
      await accessCodeService.create(maker.ctx, { label: "Breached test", expiresInDays: 7 }),
    );
    const group = { recipientName: "Rowan Example", timeZone: "America/Denver" };
    return {
      signUp: signUp({ kind: "accessCode", code, group, legal: true }),
      rows: async () => [
        await getDb().select().from(accessCodeSchema).where(eq(accessCodeSchema.id, id)),
        await getDb()
          .select()
          .from(accessCodeRedemptionSchema)
          .where(eq(accessCodeRedemptionSchema.codeId, id)),
      ],
    };
  }

  const { group } = await createGroup(maker);
  const { invite, token } = ok(
    kind === "link"
      ? await careGroupInviteService.createLink(maker.ctx, { groupId: group.id, role: "viewer" })
      : await careGroupInviteService.createEmail(maker.ctx, {
          groupId: group.id,
          email,
          role: "caretaker",
          attested: true,
        }),
  );
  return {
    signUp: signUp({ kind: "invite", token, legal: true }),
    rows: () => getDb().select().from(careGroupInviteSchema).where(eq(careGroupInviteSchema.id, invite.id)),
  };
};

const accountsOf = (email: string) =>
  getDb()
    .select({ id: userSchema.id, password: accountSchema.password })
    .from(userSchema)
    .leftJoin(accountSchema, eq(accountSchema.userId, userSchema.id))
    .where(eq(userSchema.emailKey, emailKey(email)));

/** The mail a sign-up queues runs after its answer: held here, to wait for. */
const background: Promise<unknown>[] = [];

const mailTo = async (email: string) => {
  while (background.length) await Promise.allSettled(background.splice(0));
  return sharedMemorySender().sent.filter((m) => m.to === email);
};

/** The counts a sign-up adds to besides its IP's. */
const COUNTS = ["signUpDomain"] as const;
const LINK_COUNTS = [...COUNTS, "linkSignUpLink"] as const;

/** An address with an account, on a domain of its own. */
const existingEmail = async () => {
  const { user } = await createUser("breached-sign-up-known");
  const email = newEmail();
  await getDb().update(userSchema).set({ email }).where(eq(userSchema.id, user.id));
  return email;
};

const addresses = [
  ["without an account", () => Promise.resolve(newEmail())],
  ["with an account", existingEmail],
] as const;

beforeAll(() => {
  setBackgroundRunner((work) => {
    background.push(work);
  });
});

afterAll(() => setBackgroundRunner(null));
afterEach(() => vi.restoreAllMocks());

describe.each(KINDS)("a sign-up by %s", (kind) => {
  it.each(addresses)(
    "refuses a breached password for an address %s, and leaves nothing but its limit counts",
    async (_, address) => {
      const email = await address();
      const ticket = await ticketOf(kind, email);
      const before = {
        rows: await ticket.rows(),
        accounts: await accountsOf(email),
        mail: await mailTo(email),
      };
      const { password } = await getAuth().$context;
      const hash = vi.spyOn(password, "hash");
      const limits = createAuthLimits({ enabled: true, limits: { signUpIp: 1 } });
      const opts = { clientIp: newIp(), limits, breachCheck: breached };

      expect(await ticket.signUp(BREACHED, opts)).toEqual({
        code: "ticket:breachedPassword",
        meta: {},
      });
      expect(hash).not.toHaveBeenCalled();
      expect({
        rows: await ticket.rows(),
        accounts: await accountsOf(email),
        mail: await mailTo(email),
      }).toEqual(before);

      // Its counts are spent: the IP's, the domain's and (a link's) the link's one sign-up.
      expect(await ticket.signUp(CLEAN, opts)).toMatchObject({ code: LIMITED[kind] });
      for (const name of kind === "link" ? LINK_COUNTS : COUNTS) {
        const spent = createAuthLimits({ enabled: true, limits: { [name]: 1 } });
        expect(await ticket.signUp(CLEAN, { limits: spent })).toMatchObject({ code: LIMITED[kind] });
      }
    },
    20 * SECOND,
  );

  it(
    "takes another password with the same ticket",
    async () => {
      const email = newEmail();
      const ticket = await ticketOf(kind, email);
      expect(await ticket.signUp(BREACHED, { breachCheck: breached })).toMatchObject({
        code: "ticket:breachedPassword",
      });
      expect(await ticket.signUp(CLEAN, { breachCheck: breached })).toMatchObject({ email });
      expect(await accountsOf(email)).toHaveLength(1);
    },
    20 * SECOND,
  );

  it(
    "never checks past a limit",
    async () => {
      const check = vi.fn<BreachCheck>(() => Promise.resolve(true));
      const limits = createAuthLimits({ enabled: true, limits: { signUpIp: 0 } });
      const ticket = await ticketOf(kind, newEmail());
      expect(await ticket.signUp(CLEAN, { limits, breachCheck: check })).toMatchObject({
        code: LIMITED[kind],
      });
      expect(check).not.toHaveBeenCalled();
    },
    20 * SECOND,
  );

  it.each([
    ["too short", "elevenchars"],
    ["too long", "x".repeat(129)],
  ])(
    "never checks a password that is %s; the next one is",
    async (_, password) => {
      const check = vi.fn<BreachCheck>(() => Promise.resolve(true));
      const ticket = await ticketOf(kind, newEmail());
      expect(await ticket.signUp(password, { breachCheck: check })).toMatchObject({
        code: "ticket:weakPassword",
      });
      expect(check).not.toHaveBeenCalled();
      // Exactly the shortest one allowed.
      await ticket.signUp("twelve chars", { breachCheck: check });
      expect(check).toHaveBeenCalledExactlyOnceWith("twelve chars");
    },
    20 * SECOND,
  );

  it(
    "creates the account when the check throws, logging nothing of the password",
    async () => {
      const email = newEmail();
      const ticket = await ticketOf(kind, email);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const failing: BreachCheck = (password) => Promise.reject(new Error(password));
      expect(await ticket.signUp(BREACHED, { breachCheck: failing })).toMatchObject({ email });
      expect(warn.mock.calls).toEqual([[expect.stringContaining("breached-password check failed")]]);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(BREACHED);
      const [account] = await accountsOf(email);
      const { password } = await getAuth().$context;
      expect(await password.verify({ hash: account?.password ?? "", password: BREACHED })).toBe(true);
    },
    20 * SECOND,
  );
});
