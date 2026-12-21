import type { AppError, NewCareGroupInput, Tx } from "@caretook/data";
import type { Language } from "@caretook/data/language";
import type { BreachCheck } from "./breachedPassword";
import type { AuthLimits } from "./limits";

import {
  accessCodeService,
  accountSchema,
  appInviteService,
  careGroupInviteService,
  emailDomain,
  emailKey,
  emailMatches,
  inviteEmailZ,
  isError,
  isUniqueRefusal,
  legalAcceptanceService,
  logError,
  newError,
  normalizeAccessCode,
  normalizeInviteEmail,
  registeredAppService,
  SYSTEM_USER,
  userModel,
  waitlistService,
  withTransaction,
} from "@caretook/data";
import { getAuth } from "./auth";
import { defaultBreachCheck, isBreached } from "./breachedPassword";
import { sendAccessCodeExistingAccount } from "./emails";
import { clientIpKey } from "./host";
import { createAuthLimits, PUBLIC_MAIL_DOMAINS } from "./limits";

// Caretook is invitation-only: public sign-up stays off (`disableSignUp`),
// and an account is created only here, with a ticket: an email invite's
// token or an invite link's, a staff access code, which also starts the
// person's own care group, or an app's email invite, which makes the account
// in the app's name.

export type Ticket =
  // `legal`: the person ticked the box; the acceptance is recorded with the account.
  | { kind: "invite"; token: string; legal: true }
  | { kind: "accessCode"; code: string; group: NewCareGroupInput; legal: true }
  // `appTerms`: the person accepted the app's terms, recorded with the account; Caretook's are owed.
  // `consent`: they agreed to what a care group shares (CONSENT_TEXT), which an `admin` invite needs.
  | { kind: "appInvite"; token: string; appTerms: true; consent?: true };

export type SignUpWithTicketInput = {
  ticket: Ticket;
  name: string;
  email: string;
  password: string;
};

export type SignUpWithTicketOptions = {
  /** The caller's address (for the sign-up limits only; never stored). */
  clientIp?: string | null;
  /** The limits to count against; production's by default (tests pass their own, on). */
  limits?: AuthLimits;
  /** Whether a password is known from a breach; the environment's check by default. */
  breachCheck?: BreachCheck;
};

/**
 * The account whose inbox `address` delivers to (`email_key`), whatever
 * alias of it was typed, or null. Read as the system: no one is signed in.
 */
export const accountForInbox = (address: string, tx?: Tx) =>
  userModel.getWhole({
    authUser: SYSTEM_USER,
    ...(tx ? { tx } : {}),
    filter: { emailKey: { type: "eq", value: emailKey(address) } },
  });

/**
 * The account and its password, in `tx`: both rows, or neither. Written as
 * the system; a failed password write throws. `language`: the one it starts
 * in (an email invite's), saved as its preference.
 */
const createAccount = async (
  tx: Tx,
  {
    email,
    name,
    emailVerified,
    hash,
    language,
  }: { email: string; name: string; emailVerified: boolean; hash: string; language?: Language | null },
) => {
  const user = await userModel.create({
    authUser: SYSTEM_USER,
    tx,
    data: { email, name: name.trim(), emailVerified, ...(language ? { preferences: { language } } : {}) },
  });
  if (isError(user)) return user;
  if (!user) return newError({ code: "baseModel:create:nothingCreated" });
  await tx
    .insert(accountSchema)
    .values({ userId: user.id, providerId: "credential", accountId: user.id, password: hash });
  return { id: user.id, email: user.email, emailVerified };
};

/** The unique keys a second account for one inbox breaks: Postgres names whichever it checks first. */
const INBOX_KEYS = ["user_email_unique", "user_email_key_unique"];

/** Whether `error`, or a cause of it, is Postgres refusing a second account for one inbox. */
export const isInboxTaken = (error: unknown) => isUniqueRefusal(error, INBOX_KEYS);

const NUL = "\u0000";

/**
 * Input no sign-up can store, or null: a NUL in any text it writes (the
 * group's fields too), or an address that isn't one or is too long to index.
 * Postgres would refuse it only where a row is written, so only for an
 * address with no account. Every sign-up checks it, after a ticket that's bad
 * by itself, the wrong address and a weak password, and before anything is
 * counted, hashed or looked up by address: the answer is then the same for
 * every address. The error is the form's, whatever the ticket.
 */
export const inputRefusal = (name: string, address: string, group?: NewCareGroupInput) => {
  const texts: [string, unknown][] = [
    ["name", name],
    ["email", address],
    ...Object.entries(group ?? {}).map(([key, value]): [string, unknown] => [`group.${key}`, value]),
  ];
  const issues = texts
    .filter(([, value]) => typeof value === "string" && value.includes(NUL))
    .map(([path]) => ({ path, message: "Contains a character that can't be saved" }));
  if (!issues.length && !inviteEmailZ.safeParse(address).success) {
    issues.push({ path: "email", message: "Enter an email address" });
  }
  return issues.length ? newError({ code: "accessCodeService:invalid", meta: { issues } }) : null;
};

let defaultLimits: AuthLimits | undefined;
const limitsOf = (opts: SignUpWithTicketOptions) => opts.limits ?? (defaultLimits ??= createAuthLimits());

/**
 * Which ticket a sign-up uses: a link's limits also count per link. `demo`:
 * the demo's start page (demoAccount.ts), which needs no ticket.
 */
type SignUpKind =
  { kind: "invite" } | { kind: "link"; inviteId: string } | { kind: "accessCode" } | { kind: "demo" };

/**
 * The sign-up limits, one set for every ticket: per client IP
 * (`clientIpKey`), then per email domain (`emailDomain`) unless it's a big
 * public provider's (PUBLIC_MAIL_DOMAINS), then a link's per link (B-333).
 * Past any, or in production without a client IP (logged), the answer is a
 * used-up ticket's: `ticket:invalid` for an invite or a link,
 * `accessCodeService:unusable` (`usedUp`) for a code, `ticket:invalid` for
 * the demo (whose caller answers as it does for any address). Checked before the
 * password is hashed and the address looked up, so an address with an
 * account counts as a new one does.
 */
export const signUpRefusal = async (ticket: SignUpKind, address: string, opts: SignUpWithTicketOptions) => {
  const refused = () =>
    ticket.kind === "accessCode"
      ? newError({ code: "accessCodeService:unusable", meta: { state: "usedUp" } })
      : newError({ code: "ticket:invalid" });
  const limits = limitsOf(opts);
  const ip = clientIpKey(opts.clientIp, "auth.signUp");
  if (ip === null || !(await limits.hit("signUpIp", ip))) return refused();
  const domain = emailDomain(address);
  if (!PUBLIC_MAIL_DOMAINS.has(domain) && !(await limits.hit("signUpDomain", domain))) return refused();
  if (ticket.kind === "link" && !(await limits.hit("linkSignUpLink", ticket.inviteId))) return refused();
  return null;
};

/**
 * A password known from a breach. Checked after every refusal that needs no
 * lookup by address (so a limited sign-up never asks the service) and before
 * the hash and that lookup: the answer is the same for every address.
 */
const breachRefusal = async (
  password: string,
  { breachCheck = defaultBreachCheck() }: SignUpWithTicketOptions,
) => ((await isBreached(breachCheck, password)) ? newError({ code: "ticket:breachedPassword" }) : null);

/**
 * Create an account from a ticket. For an email invite the address must be
 * the invite's, and the account is created verified (the invite's link
 * proved the address). An invite link takes any address, and the account
 * starts unverified: the person confirms it by email before they can sign
 * in, so the owners who approve their request see a real address. Creating
 * an account doesn't join the group: the person agrees to what the group
 * shares first, then accepts (careGroupInviteService.accept). An email
 * invite's language is the new account's starting preference; an existing
 * account's is never touched.
 * Returns the new user's id, email and whether it's verified, or an AppError
 * (`ticket:*`; a failed write leaves no account and is returned as the
 * write's own error). Through a link, an address that already has an account
 * creates nothing and returns `id: null`, looking like a new account; every
 * sign-up is limited per client IP and per email domain (`opts`), a link's
 * also per link, and a link's counts a use of the link.
 */
export const signUpWithTicket = async (
  { ticket, name, email, password }: SignUpWithTicketInput,
  opts: SignUpWithTicketOptions = {},
): Promise<{ id: string | null; email: string; emailVerified: boolean; groupId?: string } | AppError> => {
  if (ticket.kind === "accessCode") return signUpWithAccessCode({ ticket, name, email, password }, opts);
  if (ticket.kind === "appInvite") return signUpWithAppInvite({ ticket, name, email, password }, opts);
  const invite = await careGroupInviteService.ticketFor(ticket.token);
  if (isError(invite)) return invite;
  const byEmail = invite.kind === "email";
  if (byEmail && !emailMatches(invite, { email })) return newError({ code: "ticket:emailMismatch" });

  const ctx = await getAuth().$context;
  const { minPasswordLength, maxPasswordLength } = ctx.password.config;
  if (password.length < minPasswordLength || password.length > maxPasswordLength) {
    return newError({ code: "ticket:weakPassword" });
  }

  const address = normalizeInviteEmail(byEmail && invite.email ? invite.email : email);
  const refused =
    inputRefusal(name, address) ??
    (await signUpRefusal(
      byEmail ? { kind: "invite" } : { kind: "link", inviteId: invite.id },
      address,
      opts,
    ));
  if (refused) return refused;
  const breached = await breachRefusal(password, opts);
  if (breached) return breached;

  // Hashed before the lookup, for an address with an account too, so both
  // answers take as long (B-333).
  const hash = await ctx.password.hash(password);
  // A link's sign-up counts a use toward its `max_uses`, for an address with
  // an account as for a new one (the answers stay alike); the person's join
  // request then counts none.
  if (!byEmail) {
    const used = await careGroupInviteService.useLinkForSignUp(ticket.token, address);
    if (isError(used)) return used;
  }
  const existing = await accountForInbox(address);
  if (isError(existing)) return existing;
  if (existing) {
    // A link says the same for an address with an account as for a new one
    // ("confirm your email"), so it can't be used to find out who has one.
    return byEmail
      ? newError({ code: "ticket:accountExists" })
      : { id: null, email: address, emailVerified: false };
  }

  // An email invite's language starts the new account in it; the person changes it in Settings.
  const language = byEmail ? invite.language : null;
  const created = await withTransaction((tx) =>
    createAccount(tx, { email: address, name, emailVerified: byEmail, hash, language }),
  );
  if (isError(created)) {
    if (!isInboxTaken(created)) return created;
    // Two sign-ups with one inbox at once (one address, or two aliases):
    // the unique email key decides.
    const taken = await accountForInbox(address);
    if (isError(taken) || !taken) return created;
    return byEmail
      ? newError({ code: "ticket:accountExists" })
      : { id: null, email: address, emailVerified: false };
  }
  await recordInviteSignUp(created.id);
  return created;
};

/**
 * The account exists by now, so a failed write doesn't fail the sign-up:
 * with no current acceptance, the accept step asks again.
 */
const recordInviteSignUp = async (userId: string) => {
  try {
    const recorded = await legalAcceptanceService.record(undefined, { userId, source: "invite_signup" });
    if (isError(recorded)) logError("invite sign-up: acceptance not recorded", recorded);
  } catch (e) {
    logError("invite sign-up: acceptance not recorded", e);
  }
};

/**
 * An access code's sign-up: in one transaction, the account, its password,
 * and the code's redemption, which creates their care group with them as its
 * owner, and their legal acceptance. Any refusal (a used-up code, a bad
 * group) leaves nothing behind. The account starts unverified (a staff code
 * doesn't prove the address: the person confirms it by email before using
 * the app), except with a waitlist invite's code and the inbox it was
 * emailed to (`waitlistService.invitedAddressMatches`, B-3103): that mail
 * proved the address, so it starts verified and signs straight in.
 *
 * An address that already has an account answers like a new one (`id:
 * null`, no `groupId`), so a code can't be used to find out who has an
 * account: nothing is created, the code's use count stays, and the account's
 * owner gets an email saying to sign in and choose New care group. A refused
 * code or group is refused the same way for both. (A waitlist invite's own
 * address answers a new account as verified, an existing one as not: only
 * whoever reads that inbox, which gets the email, can tell them apart.)
 */
const signUpWithAccessCode = async (
  {
    ticket,
    name,
    email,
    password,
  }: SignUpWithTicketInput & { ticket: Extract<Ticket, { kind: "accessCode" }> },
  opts: SignUpWithTicketOptions,
) => {
  const ctx = await getAuth().$context;
  const { minPasswordLength, maxPasswordLength } = ctx.password.config;
  if (password.length < minPasswordLength || password.length > maxPasswordLength) {
    return newError({ code: "ticket:weakPassword" });
  }
  const address = normalizeInviteEmail(email);
  // Past a sign-up limit, a used-up code's answer: nothing created or used.
  const refused =
    inputRefusal(name, address, ticket.group) ?? (await signUpRefusal({ kind: "accessCode" }, address, opts));
  if (refused) return refused;
  const breached = await breachRefusal(password, opts);
  if (breached) return breached;
  const hash = await ctx.password.hash(password);
  // The email goes to the account's own address, which may be another
  // alias of the inbox than the one typed; the answer names the typed one.
  const existingAccount = async (account: { email: string }) => {
    const refusal = await accessCodeService.refusal(ticket.code, ticket.group);
    if (refusal) return refusal;
    sendAccessCodeExistingAccount(account.email, normalizeAccessCode(ticket.code) ?? ticket.code);
    return { id: null, email: address, emailVerified: false };
  };

  const result = await withTransaction(async (tx) => {
    const existing = await accountForInbox(address, tx);
    if (isError(existing)) return existing;
    if (existing) return { existing };

    const emailVerified = await waitlistService.invitedAddressMatches(tx, { code: ticket.code, address });
    if (isError(emailVerified)) return emailVerified;
    const user = await createAccount(tx, { email: address, name, emailVerified, hash });
    if (isError(user)) return user;

    const redeemed = await accessCodeService.redeem(tx, {
      code: ticket.code,
      userId: user.id,
      group: ticket.group,
    });
    if (isError(redeemed)) return redeemed;
    const accepted = await legalAcceptanceService.record(tx, { userId: user.id, source: "access_code" });
    if (isError(accepted)) return accepted;
    return { id: user.id, email: user.email, emailVerified, groupId: redeemed.groupId };
  });
  if (isError(result)) {
    if (!isInboxTaken(result)) return result;
    // Two sign-ups with one inbox at once (one address, or two aliases):
    // the unique email key decides. The other one has committed, so its use
    // of the code counts here, as it would for a sign-up that came later.
    const taken = await accountForInbox(address);
    return isError(taken) || !taken ? result : existingAccount(taken);
  }
  if ("existing" in result && result.existing) return existingAccount(result.existing);
  return result;
};

/**
 * An app's email invite's sign-up: the address must be the invite's, and the
 * account starts verified (the link proved the address). In one transaction:
 * the account, the app's current terms accepted at sign-up and the invite
 * accepted by it. No acceptance of Caretook's own is recorded: the account
 * owes Caretook's terms until it opens Caretook. An `admin` invite to a group
 * needs the ticket's `consent` (`appInviteService:noConsent`). Any refusal or failed write
 * leaves nothing behind. An address with an account answers
 * `ticket:accountExists` (the person signs in from the same link instead).
 */
const signUpWithAppInvite = async (
  {
    ticket,
    name,
    email,
    password,
  }: SignUpWithTicketInput & { ticket: Extract<Ticket, { kind: "appInvite" }> },
  opts: SignUpWithTicketOptions,
) => {
  const invite = await appInviteService.ticketFor(ticket.token);
  if (isError(invite)) return invite;
  if (!emailMatches(invite, { email })) return newError({ code: "ticket:emailMismatch" });

  const ctx = await getAuth().$context;
  const { minPasswordLength, maxPasswordLength } = ctx.password.config;
  if (password.length < minPasswordLength || password.length > maxPasswordLength) {
    return newError({ code: "ticket:weakPassword" });
  }

  const address = normalizeInviteEmail(invite.email);
  const refused = inputRefusal(name, address) ?? (await signUpRefusal({ kind: "invite" }, address, opts));
  if (refused) return refused;
  const breached = await breachRefusal(password, opts);
  if (breached) return breached;
  // Hashed before the lookup, for an address with an account too, so both answers take as long.
  const hash = await ctx.password.hash(password);

  const created = await withTransaction(async (tx) => {
    const existing = await accountForInbox(address, tx);
    if (isError(existing)) return existing;
    if (existing) return newError({ code: "ticket:accountExists" });
    const user = await createAccount(tx, { email: address, name, emailVerified: true, hash });
    if (isError(user)) return user;
    const terms = await registeredAppService.acceptTerms(user.id, invite.appId, tx, { atSignUp: true });
    if (isError(terms)) return terms;
    const accepted = await appInviteService.accept(tx, {
      token: ticket.token,
      userId: user.id,
      consent: ticket.consent === true,
    });
    if (isError(accepted)) return accepted;
    return user;
  });
  if (isError(created) && isInboxTaken(created)) {
    // Two sign-ups with one inbox at once: the unique email key decides.
    const taken = await accountForInbox(address);
    if (!isError(taken) && taken) return newError({ code: "ticket:accountExists" });
  }
  return created;
};
