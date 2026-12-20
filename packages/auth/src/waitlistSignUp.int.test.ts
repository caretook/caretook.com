import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  accessCodeSchema,
  accessCodeService,
  emailKey,
  getDb,
  isError,
  userSchema,
  waitlistEntryModel,
  waitlistService,
} from "@caretook/data";
import { setBackgroundRunner } from "@caretook/notifications";
import { createUser, ok } from "../../data/test/fixtures";
import { signUpWithTicket } from ".";

// B-3103: a waitlist invite's access code, used with the address it was
// emailed to (the same inbox key), makes a verified account; any other
// address, or a plain staff code, an unverified one. Verified means we trust
// the address, so the mismatches matter as much as the match.

const PASSWORD = "a fictional waitlist passphrase";
const group = { recipientName: "Rowan Example", timeZone: "America/Denver" };
const newIp = () => `10.${Array.from({ length: 3 }, () => Math.floor(Math.random() * 250) + 1).join(".")}`;
const short = () => randomUUID().slice(0, 8);
/** An address on a domain of its own (the sign-up limits count by domain). */
const newEmail = (local = "robin") => `${local}@${randomUUID()}.example.com`;

const background: Promise<unknown>[] = [];
beforeAll(() => setBackgroundRunner((work) => void background.push(work)));
afterAll(async () => {
  await Promise.allSettled(background);
  setBackgroundRunner(null);
});

/** `email` on the waitlist, invited by staff: the code the invite mailed. */
const invited = async (email: string) => {
  const staff = await createUser("waitlist-sign-up-staff", "admin");
  const entry = ok(await waitlistEntryModel.upsertByEmail({ email: email.toLowerCase() }));
  const sent = ok(
    await waitlistService.invite(
      staff.ctx,
      { id: entry.id },
      { mail: () => Promise.resolve({ id: randomUUID() }) },
    ),
  );
  const [code] = await getDb()
    .select()
    .from(accessCodeSchema)
    .where(eq(accessCodeSchema.id, sent.entry.inviteCodeId!));
  return { staff, entry, code: code!.code };
};

const signUp = async (code: string, email: string) =>
  signUpWithTicket(
    {
      ticket: { kind: "accessCode", code, group, legal: true },
      name: "Robin Example",
      email,
      password: PASSWORD,
    },
    { clientIp: newIp() },
  );

const accountOf = async (email: string) =>
  (
    await getDb()
      .select()
      .from(userSchema)
      .where(eq(userSchema.emailKey, emailKey(email)))
  )[0];

describe("a waitlist invite's sign-up", () => {
  it.each([
    ["the invited address", (email: string) => email],
    ["the invited address in another case", (email: string) => email.toUpperCase()],
  ])("with %s makes a verified account", async (_, typed) => {
    const email = newEmail(`robin-${short()}`);
    const { code } = await invited(email);
    const answer = ok(await signUp(code, typed(email)));
    expect(answer).toMatchObject({ emailVerified: true });
    expect(answer.id).not.toBeNull();
    expect((await accountOf(email))?.emailVerified).toBe(true);
  });

  it("with a Gmail variant of the invited inbox (dots, +tag) makes a verified account", async () => {
    const local = `robinexample${short()}`;
    const { code } = await invited(`${local}@gmail.com`);
    const typed = `${local.slice(0, 5)}.${local.slice(5)}+care@googlemail.com`;
    expect(ok(await signUp(code, typed))).toMatchObject({ emailVerified: true });
    expect((await accountOf(typed))?.emailVerified).toBe(true);
  });

  it.each([
    ["another inbox on the same domain", (email: string) => email.replace("robin-", "rowan-")],
    ["another domain", () => newEmail()],
    ["a dotted variant off Gmail (another inbox)", (email: string) => email.replace("robin-", "rob.in-")],
  ])("with %s makes an unverified account", async (_, other) => {
    const email = newEmail(`robin-${short()}`);
    const { code } = await invited(email);
    const typed = other(email);
    expect(emailKey(typed)).not.toBe(emailKey(email));
    expect(ok(await signUp(code, typed))).toMatchObject({ emailVerified: false });
    expect((await accountOf(typed))?.emailVerified).toBe(false);
    expect(await accountOf(email)).toBeUndefined();
  });

  it("can't be used again, even by the invited address after someone else used it", async () => {
    const email = newEmail(`robin-${short()}`);
    const { code } = await invited(email);
    const other = newEmail();
    expect(ok(await signUp(code, other))).toMatchObject({ emailVerified: false });

    const again = await signUp(code, email);
    expect(isError(again) && { code: again.code, meta: again.meta }).toEqual({
      code: "accessCodeService:unusable",
      meta: { state: "usedUp" },
    });
    expect(await accountOf(email)).toBeUndefined();
  });

  it("with an earlier invite's code, revoked by a second invite, makes nothing", async () => {
    const email = newEmail(`robin-${short()}`);
    const first = await invited(email);
    ok(
      await waitlistService.invite(
        first.staff.ctx,
        { id: first.entry.id },
        { mail: () => Promise.resolve({ id: randomUUID() }) },
      ),
    );
    const answer = await signUp(first.code, email);
    expect(isError(answer) && answer.code).toBe("accessCodeService:unusable");
    expect(await accountOf(email)).toBeUndefined();
  });

  it("answers an invited address that already has an account as for any code (B-67), unverified", async () => {
    const { user } = await createUser("waitlist-sign-up-known");
    const email = newEmail(`robin-${short()}`);
    await getDb().update(userSchema).set({ email }).where(eq(userSchema.id, user.id));
    const { code } = await invited(email);
    const answer = ok(await signUp(code, email));
    expect(answer).toEqual({ id: null, email, emailVerified: false });
  });

  it("a plain staff code with any address makes an unverified account", async () => {
    const staff = await createUser("waitlist-sign-up-plain", "admin");
    const { code } = ok(await accessCodeService.create(staff.ctx, { label: "Plain code", expiresInDays: 7 }));
    const email = newEmail();
    // The address is on the waitlist, but this code isn't its invite.
    ok(await waitlistEntryModel.upsertByEmail({ email }));
    expect(ok(await signUp(code, email))).toMatchObject({ emailVerified: false });
    expect((await accountOf(email))?.emailVerified).toBe(false);
  });
});
