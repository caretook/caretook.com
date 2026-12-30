import { demoCopyService, getDb, isError } from "@caretook/data";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../../data/test/fixtures";
import { getAuth } from ".";

// The demo's first sign-in on the seeded database: a new session runs the
// copier for its person (demoFirstSignIn.ts, through auth.ts's session hook).

// A template that another file gave sample documents has a file key, which a copy needs the key service for.
// The demo's own is Amazon's; here it is the stand-in that wrapped that key.
vi.mock("../../data/src/files/keyService", async (importOriginal) => {
  const real = await importOriginal<{ keyService: (env?: NodeJS.ProcessEnv) => unknown }>();
  return { ...real, keyService: () => real.keyService({ ...process.env, APP_ENV: "development" }) };
});

const { TEMPLATE_GROUP_IDS } = demoCopyService;
const EVENT = "auth: demo copy failed";

const made: string[] = [];

const signIn = async (userId: string) => (await getAuth().$context).internalAdapter.createSession(userId);

/** The person's groups: id, name and their role. */
const groupsOf = async (userId: string) => {
  const { rows } = await getDb().execute<{ id: string; name: string; role: string }>(sql`
    SELECT g.id, g.name, m.role FROM care_group_member m JOIN care_group g ON g.id = m.group_id
    WHERE m.user_id = ${userId} ORDER BY g.name`);
  made.push(...rows.map((r) => r.id));
  return rows;
};

const templateNames = async () =>
  (
    await getDb().execute<{ name: string }>(sql`
      SELECT name FROM care_group WHERE id IN (${sql.join(Object.values(TEMPLATE_GROUP_IDS), sql`, `)})
      ORDER BY name`)
  ).rows.map((r) => r.name);

let errors: unknown[][];

// The seed, reached at run time: a static import would bring the seeds into
// this package's typecheck, under the DOM library they aren't written for.
const SEEDS = new URL("../../data/src/db/seeds/index.ts", import.meta.url).href;

beforeAll(async () => {
  const { seed } = (await import(SEEDS)) as { seed: () => Promise<unknown> };
  const seeded = await seed();
  if (isError(seeded)) throw seeded;
}, 120_000);

beforeEach(() => {
  vi.stubEnv("APP_ENV", "demo");
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void errors.push(args));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  if (made.length)
    await getDb().execute(sql`DELETE FROM care_group WHERE id IN (${sql.join(made, sql`, `)})`);
});

const failures = () => errors.filter((args) => String(args[0]).includes(EVENT));

describe("the demo's first sign-in", () => {
  it("makes a new person a caretaker in a copy of each template, once", async () => {
    const { user } = await createUser("demo-first");
    await signIn(user.id);
    const groups = await groupsOf(user.id);
    expect(groups.map((g) => g.name)).toEqual(await templateNames());
    expect(groups.map((g) => g.role)).toEqual(["caretaker", "caretaker"]);
    expect(groups.filter((g) => Object.values<string>(TEMPLATE_GROUP_IDS).includes(g.id))).toEqual([]);

    await signIn(user.id);
    expect(await groupsOf(user.id)).toEqual(groups);
    expect(failures()).toEqual([]);
  }, 60_000);

  it("makes one pair for two sessions at once", async () => {
    const { user } = await createUser("demo-race");
    await Promise.all([signIn(user.id), signIn(user.id)]);
    expect((await groupsOf(user.id)).length).toBe(2);
    expect(failures()).toEqual([]);
  }, 60_000);

  it("makes nothing outside the demo, nor for staff", async () => {
    const staff = await createUser("demo-staff", "admin");
    await signIn(staff.user.id);
    expect(await groupsOf(staff.user.id)).toEqual([]);

    vi.stubEnv("APP_ENV", "staging");
    const { user } = await createUser("demo-elsewhere");
    await signIn(user.id);
    expect(await groupsOf(user.id)).toEqual([]);
  });

  it("logs a copier refusal, keeps the session, and copies at the next sign-in", async () => {
    const { user } = await createUser("demo-refused");
    const db = getDb();
    await db.execute(sql`CREATE TABLE demo_sign_in_unlisted (id uuid PRIMARY KEY, group_id uuid)`);
    try {
      const session = await signIn(user.id);
      const { rows } = await db.execute(sql`SELECT id FROM session WHERE id = ${session.id}`);
      expect(rows.length).toBe(1);
      expect(await groupsOf(user.id)).toEqual([]);
      expect(failures().length).toBe(1);
    } finally {
      await db.execute(sql`DROP TABLE demo_sign_in_unlisted`);
    }
    await signIn(user.id);
    expect((await groupsOf(user.id)).length).toBe(2);
  }, 60_000);
});
