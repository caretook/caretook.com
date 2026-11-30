import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accessCodeService,
  accountAdminService,
  careGroupInviteService,
  getDb,
  isError,
  type Tx,
} from "@caretook/data";
import { createGroup, createUser, ok } from "../../data/test/fixtures";
import { createAuth, signUpWithTicket, staffAccountMailer } from ".";

// A failing database call through a Better Auth instance, by each way it can
// reach the log: thrown to the router, thrown before it (the rate limit), and
// given to Better Auth's logger.

const MARKER = "marker-3f9c";
const ORIGIN = "http://localhost:5173";

let printed: unknown[][];

beforeEach(() => {
  printed = [];
  for (const method of ["error", "warn", "log", "info", "debug"] as const)
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void printed.push(args));
});
afterEach(() => vi.restoreAllMocks());

/** Every query through the pool fails. */
const failEveryQuery = () => {
  // "relation" and "column" in the message: Better Auth's router prints such a message as it is.
  const fail = (): unknown => Promise.reject(new Error(`relation column ${MARKER} does not exist`));
  vi.spyOn(getDb().$client, "query").mockImplementation(fail);
};

/**
 * The statements starting with `start` fail, in a transaction or not, with a
 * message quoting a value as pg's does; the others run. Returns the failed ones.
 */
const failQueries = async (start: string) => {
  const client = await getDb().$client.connect();
  const proto = Object.getPrototypeOf(client) as { query: (...args: unknown[]) => unknown };
  client.release();
  const real = proto.query;
  const failed: string[] = [];
  vi.spyOn(proto, "query").mockImplementation(function (this: unknown, ...args: unknown[]) {
    const [config] = args;
    const sql = typeof config === "string" ? config : (config as { text: string }).text;
    if (!sql.startsWith(start)) return real.apply(this, args);
    failed.push(sql);
    const error = Object.assign(new Error(`Key (email)=(${MARKER}) already exists`), { code: "23505" });
    const callback = args.at(-1);
    if (typeof callback !== "function") return Promise.reject(error);
    process.nextTick(callback, error);
  });
  return failed;
};

const post = (path: string, body: object) =>
  new Request(`${ORIGIN}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": "10.9.8.7" },
    body: JSON.stringify(body),
  });

const text = () => {
  // Every line is one string: an object would be printed with its fields.
  for (const args of printed) expect(args.map((arg) => typeof arg)).toEqual(["string"]);
  const all = printed.map(String).join("\n");
  expect(all).not.toContain(MARKER);
  return all;
};

describe("a failing database call", () => {
  beforeEach(failEveryQuery);

  it.each(["handler", "fetch"] as const)("thrown to the router (%s) prints no value", async (way) => {
    const auth = createAuth();
    const res = await auth[way](
      post("/request-password-reset", { email: `${MARKER}@example.com`, redirectTo: "/reset-password" }),
    );
    expect([res.status, await res.text()]).toEqual([500, ""]);
    expect(text()).toContain("auth: request failed error=DrizzleQueryError");
  });

  it("in the rate limit, before the router, prints no value", async () => {
    const auth = createAuth({ rateLimitEnabled: true });
    const res = await auth.handler(
      post("/sign-in/email", { email: `${MARKER}@example.com`, password: "not-the-password" }),
    );
    expect(res.status).toBe(500);
    expect(text()).toContain("auth: request failed error=");
  });

  it("given to Better Auth's logger prints no value", async () => {
    const auth = createAuth();
    const context = await auth.$context;
    await context.runInBackgroundOrAwait(context.internalAdapter.findUserByEmail(`${MARKER}@example.com`));
    expect(text()).toContain("auth: Failed to run background task: error=DrizzleQueryError");
  });
});

// Outside an endpoint Better Auth's core logger has no setting: it prints its
// message and arguments as they are. Each thing we do with `$context` there,
// and the account writes beside it.
describe("a failing database call outside an endpoint", () => {
  const person = `${MARKER} Person`;
  const password = `${MARKER} correct horse`;
  const address = () => `${MARKER}-${crypto.randomUUID()}@example.com`;

  /** What was printed holds no value, and none of it came from the core logger. */
  const printsNoValue = () => {
    const all = text();
    expect(all).not.toContain("[Better Auth]");
    return all;
  };

  const inviteSignUp = async () => {
    const owner = await createUser("authlog-owner");
    const { group } = await createGroup(owner);
    const email = address();
    const invite = { groupId: group.id, email, role: "caretaker", attested: true } as const;
    const { token } = ok(await careGroupInviteService.createEmail(owner.ctx, invite));
    return () =>
      signUpWithTicket({ ticket: { kind: "invite", token, legal: true }, name: person, email, password });
  };

  it("making the context prints no value", async () => {
    const failed = await failQueries('select "id", "identifier"');
    await createAuth().$context;
    expect(failed).not.toEqual([]);
    expect(printsNoValue()).toContain("auth: oauth-provider: could not seed `resources` at startup");
  });

  it("a ticket's account prints no value", async () => {
    const signUp = await inviteSignUp();
    const failed = await failQueries('insert into "user"');
    const answer = await signUp();
    expect(isError(answer) && answer.code).toBe("baseModel:create");
    expect(failed).toHaveLength(1);
    printsNoValue();
  });

  it("a ticket's password prints no value", async () => {
    const signUp = await inviteSignUp();
    const failed = await failQueries('insert into "account"');
    const answer = await signUp();
    expect(isError(answer) && answer.code).toBe("db:transaction");
    expect(failed).toHaveLength(1);
    printsNoValue();
  });

  it("an access code's sign-up prints no value", async () => {
    const staff = await createUser("authlog-staff", "admin");
    const { code } = ok(await accessCodeService.create(staff.ctx, { label: "Log test", expiresInDays: 7 }));
    const failed = await failQueries('insert into "account"');
    const answer = await signUpWithTicket({
      ticket: {
        kind: "accessCode",
        code,
        group: { recipientName: person, timeZone: "America/Denver" },
        legal: true,
      },
      name: person,
      email: address(),
      password,
    });
    expect(isError(answer) && answer.code).toBe("db:transaction");
    expect(failed).toHaveLength(1);
    printsNoValue();
  });

  it("a staff reset email (createVerificationValue) prints no value", async () => {
    const staff = await createUser("authlog-staff", "admin");
    const { user } = await createUser(MARKER);
    const failed = await failQueries('insert into "verification"');
    const sent = await accountAdminService.sendReset(
      staff.ctx,
      { userId: user.id, reason: "Asked" },
      { mail: staffAccountMailer(staff.user.id) },
    );
    expect(isError(sent)).toBe(true);
    expect(failed).toHaveLength(1);
    printsNoValue();
  });

  it("a staff verification email prints no value", async () => {
    const staff = await createUser("authlog-staff", "admin");
    const { user } = await createUser(MARKER);
    const failed = await failQueries('insert into "notification_outbox"');
    const { verification } = staffAccountMailer(staff.user.id);
    const sent = await getDb()
      .transaction((tx: Tx) => verification({ ...user, name: person }, tx))
      .catch((error: unknown) => error);
    expect(sent).toBeInstanceOf(Error);
    expect(failed).toHaveLength(1);
    printsNoValue();
  });
});
