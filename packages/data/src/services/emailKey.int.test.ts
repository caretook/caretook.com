import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ok, system } from "../../test/fixtures";
import { getDb } from "../db";
import { emailKey, emailMatches, userSchema } from "../db/schema";
import { isError } from "../errors";
import { userService } from ".";

// The inbox key in code (emailKey) and in Postgres (the generated
// user.email_key column) must agree on every address; the unique index on
// the column keeps one account per inbox.

/** What Postgres writes in `email_key` for a user with `email`, in a transaction rolled back after. */
const columnFor = async (email: string): Promise<string> => {
  const rolledBack = new Error("rolled back");
  let key: string | undefined;
  await getDb()
    .transaction(async (tx) => {
      const [row] = await tx
        .insert(userSchema)
        .values({ email, createdBy: system.authUser.id, updatedBy: system.authUser.id })
        .returning({ emailKey: userSchema.emailKey });
      key = row?.emailKey;
      throw rolledBack;
    })
    .catch((error: unknown) => {
      if (error !== rolledBack) throw error;
    });
  if (key === undefined) throw new Error(`no key written for ${email}`);
  return key;
};

const CASES: [email: string, key: string][] = [
  ["Robin.Lee@Gmail.com", "robinlee@gmail.com"],
  ["r.o.b.i.n.lee+care@googlemail.com", "robinlee@gmail.com"],
  ["robinlee@gmail.com", "robinlee@gmail.com"],
  ["sam+x@example.com", "sam@example.com"],
  ["sam+x+y@example.com", "sam@example.com"],
  ["s.am@example.com", "s.am@example.com"],
  ["  Sam@EXAMPLE.com \t", "sam@example.com"],
  ["\nRiley.Q+Notes@Example.COM ", "riley.q@example.com"],
  ["odd@name@example.com", "odd@name@example.com"],
  ["odd+tag@name@gmail.com", "odd@gmail.com"],
  ["no-at-sign.Here+x", "no-at-sign.here+x"],
  ["  NoAt ", "noat"],
  ["+only@example.com", "@example.com"],
];

describe("emailKey and user.email_key", () => {
  it.each(CASES)("%j keys as %j in code and in Postgres", async (email, key) => {
    expect(emailKey(email)).toBe(key);
    expect(await columnFor(email)).toBe(key);
  });

  it("refuses a second account whose address is an alias of the first's", async () => {
    const local = `robin.lee.${randomUUID().slice(0, 8)}`;
    const first = ok(await userService.create(system, { email: `${local}@gmail.com`, name: "Robin" }));
    const alias = await userService.create(system, {
      email: `${local.replaceAll(".", "").toUpperCase()}+care@googlemail.com`,
      name: "Robin again",
    });
    expect(isError(alias)).toBe(true);
    const rows = await getDb()
      .select({ id: userSchema.id })
      .from(userSchema)
      .where(eq(userSchema.emailKey, emailKey(`${local}@gmail.com`)));
    expect(rows.map((r) => r.id)).toEqual([first?.id]);
  });
});

describe("emailMatches", () => {
  it("matches an invite sent to an alias of the account's address", () => {
    expect(emailMatches({ email: "Robin.Lee+care@googlemail.com" }, { email: "robinlee@gmail.com" })).toBe(
      true,
    );
    expect(emailMatches({ email: "sam+family@example.com" }, { email: "Sam@Example.com" })).toBe(true);
  });

  it("doesn't match a different inbox", () => {
    expect(emailMatches({ email: "s.am@example.com" }, { email: "sam@example.com" })).toBe(false);
    expect(emailMatches({ email: "robinlee@gmail.com" }, { email: "robinlee@example.com" })).toBe(false);
    expect(emailMatches({ email: null }, { email: "sam@example.com" })).toBe(false);
  });
});
