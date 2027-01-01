import type { AuthLimitName } from "@caretook/auth";
import type { IpLimitName, UserLimitName } from "./rateLimit";

import { AUTH_LIMITS, CONNECTOR_IP_LIMIT } from "@caretook/auth";
import { APP_API_IP_LIMIT, APP_API_RATE_LIMIT } from "./apps/v1/limits";
import { FEED_RATE_LIMIT } from "./calendars/feed";
import { MCP_RATE_LIMIT } from "./connectors/http";
import { PAGE_COUNT_LIMIT } from "./marketing/pageCount";
import { PUBLIC_FORM_LIMIT } from "./marketing/publicForms";
import { IP_LIMITS, USER_LIMITS } from "./rateLimit";

// The limits manifest (account-security-2 slice 6, B-1011): every call
// anyone can make, and what limits it. oRPC procedures by dotted path,
// Better Auth's served endpoints by their path under /api/auth, and the
// HTTP routes outside both (by hand). callLimits.int.test.ts walks the
// router and Better Auth: a call missing here, one here that's gone, or a
// procedure whose per-IP and per-user limits aren't the ones listed fails it.
// callLimits.test.ts checks the betterAuth.* numbers against the plugins'
// rules as packages/auth builds them (the core rules, which no config
// exposes, against BETTER_AUTH_COPIED_FROM) and the HTTP routes against
// apps/web's routes.ts.
// docs/domain/api.md's _Limits_ table is written from this. Every limit is
// on only in production (check builds included) unless a test turns it on.

const MINUTE_MS = 60_000;

/** Who a limit counts per: `secret` is a shared secret or signature, not a count. */
export type LimitPer =
  "user" | "ip" | "address" | "session" | "link" | "grant" | "token" | "secret" | "domain";

/** One limit: what it counts per, and (but a secret) how many in what window; `source` is where it's set. */
export type LimitDef = { per: LimitPer; limit?: number; windowMs?: number; source: string };

const userLimits = Object.fromEntries(
  (Object.keys(USER_LIMITS) as UserLimitName[]).map((name) => [
    `user.${name}`,
    { per: "user", ...USER_LIMITS[name], source: `USER_LIMITS.${name}` },
  ]),
) as Record<`user.${UserLimitName}`, LimitDef>;

const ipLimits = Object.fromEntries(
  (Object.keys(IP_LIMITS) as IpLimitName[]).map((name) => [
    `ip.${name}`,
    { per: "ip", ...IP_LIMITS[name], source: `IP_LIMITS.${name}` },
  ]),
) as Record<`ip.${IpLimitName}`, LimitDef>;

/** What each of our Better Auth limits (`AUTH_LIMITS`) counts per: a new one must say. */
const AUTH_LIMIT_PER: Record<AuthLimitName, LimitPer> = {
  signInEmail: "address",
  signInCode: "address",
  signUpIp: "ip",
  linkSignUpLink: "link",
  connectorRegisterIp: "ip",
  resetEmail: "address",
  verificationEmail: "address",
  session: "session",
  signUpDomain: "domain",
};

const authLimits = Object.fromEntries(
  (Object.keys(AUTH_LIMITS) as AuthLimitName[]).map((name) => [
    `auth.${name}`,
    { per: AUTH_LIMIT_PER[name], ...AUTH_LIMITS[name], source: `AUTH_LIMITS.${name}` },
  ]),
) as Record<`auth.${AuthLimitName}`, LimitDef>;

/**
 * The Better Auth version the core rules (`betterAuth.default`, `.signIn`,
 * `.email`: its default and its special rules) were copied from by hand;
 * callLimits.test.ts fails when packages/auth's pin moves off it.
 */
export const BETTER_AUTH_COPIED_FROM = "1.7.25";

/** Better Auth's own per-IP rules (its rate limiter and plugins' defaults; we set none of our own). */
const betterAuth = (limit: number, seconds: number, source: string): LimitDef => ({
  per: "ip",
  limit,
  windowMs: seconds * 1000,
  source: `Better Auth: ${source}`,
});

/** Every limit a call can be under, by name. */
export const LIMITS = {
  ...userLimits,
  ...ipLimits,
  ...authLimits,
  "betterAuth.default": betterAuth(100, 10, "default rule"),
  "betterAuth.signIn": betterAuth(3, 10, "/sign-in*, /sign-up*, /change-password*, /change-email*"),
  "betterAuth.email": betterAuth(3, 60, "/request-password-reset, /send-verification-email"),
  "betterAuth.magicLink": betterAuth(5, 60, "magic-link plugin"),
  "betterAuth.emailOtp": betterAuth(3, 60, "email-OTP plugin"),
  "betterAuth.twoFactor": betterAuth(3, 10, "two-factor plugin, /two-factor/*"),
  "betterAuth.oauthAuthorize": betterAuth(30, 60, "OAuth provider, /oauth2/authorize"),
  "betterAuth.oauthToken": betterAuth(20, 60, "OAuth provider, /oauth2/token"),
  "betterAuth.oauthIntrospect": betterAuth(100, 60, "OAuth provider, /oauth2/introspect"),
  "betterAuth.oauthRevoke": betterAuth(30, 60, "OAuth provider, /oauth2/revoke"),
  "betterAuth.oauthRegister": betterAuth(5, 60, "OAuth provider, /oauth2/register"),
  "betterAuth.oauthUserinfo": betterAuth(60, 60, "OAuth provider, /oauth2/userinfo"),
  "connector.ip": { per: "ip", ...CONNECTOR_IP_LIMIT, source: "CONNECTOR_IP_LIMIT" },
  "connector.grant": { per: "grant", limit: MCP_RATE_LIMIT, windowMs: MINUTE_MS, source: "MCP_RATE_LIMIT" },
  "appApi.ip": { per: "ip", ...APP_API_IP_LIMIT, source: "APP_API_IP_LIMIT" },
  "appApi.grant": { per: "grant", ...APP_API_RATE_LIMIT, source: "APP_API_RATE_LIMIT (a person and an app)" },
  "form.waitlist": {
    per: "ip",
    limit: PUBLIC_FORM_LIMIT,
    windowMs: MINUTE_MS,
    source: "PUBLIC_FORM_LIMIT (setting publicForms.perMinute)",
  },
  "form.contact": {
    per: "ip",
    limit: PUBLIC_FORM_LIMIT,
    windowMs: MINUTE_MS,
    source: "PUBLIC_FORM_LIMIT (setting publicForms.perMinute)",
  },
  "pageCount.ip": {
    per: "ip",
    limit: PAGE_COUNT_LIMIT,
    windowMs: MINUTE_MS,
    source: "PAGE_COUNT_LIMIT, in memory (no address is written)",
  },
  "feed.ip": {
    per: "ip",
    limit: FEED_RATE_LIMIT.perIp,
    windowMs: MINUTE_MS,
    source: "FEED_RATE_LIMIT.perIp",
  },
  "feed.token": {
    per: "token",
    limit: FEED_RATE_LIMIT.perToken,
    windowMs: MINUTE_MS,
    source: "FEED_RATE_LIMIT.perToken",
  },
  "secret.cron": { per: "secret", source: "CRON_SECRET (bearer)" },
  "secret.health": { per: "secret", source: "HEALTH_SECRET (bearer)" },
  "secret.demoWaitlist": { per: "secret", source: "DEMO_WAITLIST_SECRET (bearer)" },
  "secret.webhook": { per: "secret", source: "Resend's Svix signature" },
} satisfies Record<string, LimitDef>;

export type LimitName = keyof typeof LIMITS;

/**
 * What a call is: `public` (anyone), `signed-in`, `staff`, `sync`
 * (`sync.upload`), `email-sending` (it emails someone), `connector` (an
 * assistant's OAuth and MCP), `cron` and `webhook` (a secret, no count).
 */
export type CallKind =
  "public" | "signed-in" | "staff" | "sync" | "email-sending" | "connector" | "cron" | "webhook";

/**
 * One call's entry. oRPC and Better Auth calls always have a limit; an
 * HTTP route without one says why in `unlimited` (the table shows it).
 */
export type CallEntry = { kind: CallKind; limits: readonly LimitName[]; unlimited?: string };

/** Where a call is served: oRPC (no leading slash), Better Auth (`/api/auth/…`) or another HTTP route. */
export const surfaceOf = (call: string) =>
  call.startsWith("/api/auth/") ? "auth" : call.startsWith("/") ? "http" : "rpc";

// Shorthands for the common shapes.
const signedIn: CallEntry = { kind: "signed-in", limits: ["ip.signedInCeiling", "user.default"] };
const staff: CallEntry = { kind: "staff", limits: ["ip.signedInCeiling", "user.default"] };
const emailing = (user: UserLimitName = "default"): CallEntry => ({
  kind: "email-sending",
  limits: ["ip.signedInCeiling", `user.${user}`],
});
const publicRpc = (...more: LimitName[]): CallEntry => ({ kind: "public", limits: ["ip.public", ...more] });
/** A Better Auth endpoint that needs a session: our per-session count and Better Auth's rule. */
const authSession = (rule: LimitName = "betterAuth.default"): CallEntry => ({
  kind: "signed-in",
  limits: ["auth.session", rule],
});
const authPublic = (rule: LimitName = "betterAuth.default", ...more: LimitName[]): CallEntry => ({
  kind: "public",
  limits: [...more, rule],
});

export const CALL_LIMITS: Record<string, CallEntry> = {
  // ---- oRPC procedures (/rpc) ----
  "me.get": signedIn,
  "me.updatePreferences": signedIn,
  "me.setAvatar": signedIn,
  "me.setName": signedIn,
  "me.twoFactor": signedIn,
  "me.signInRule": signedIn,
  "me.acceptTerms": signedIn,
  "me.contact": signedIn,
  "me.updateContact": signedIn,
  "me.contactNotices": signedIn,
  "me.answerContactNotice": signedIn,
  "account.export": { kind: "signed-in", limits: ["ip.signedInCeiling", "user.export"] },
  "account.deleteBlockers": signedIn,
  "account.delete": { kind: "signed-in", limits: ["ip.signedInCeiling", "user.deleteAccount"] },
  "problemReports.send": { kind: "signed-in", limits: ["ip.signedInCeiling", "user.problemReport"] },
  "usage.record": signedIn,
  "push.device.setup": signedIn,
  "push.device.status": signedIn,
  "push.device.turnOn": signedIn,
  "push.device.keep": signedIn,
  "push.device.turnOff": signedIn,
  "careGroup.listMine": signedIn,
  "careGroup.members": signedIn,
  "careGroup.memberStatuses": signedIn,
  "careGroup.update": signedIn,
  "careGroup.recipient": signedIn,
  "careGroup.updateRecipient": signedIn,
  "careGroup.changeRole": signedIn,
  "careGroup.removeMember": signedIn,
  "careGroup.delete": signedIn,
  "careGroup.create": signedIn,
  "careGroup.export": { kind: "signed-in", limits: ["ip.signedInCeiling", "user.export"] },
  "careGroup.recipientDetails": signedIn,
  "careGroup.updateRecipientDetails": signedIn,
  "careGroup.saveRecipientHome": signedIn,
  "careGroup.saveEmergencyList": signedIn,
  "careGroup.updateMemberDetails": signedIn,
  "careGroup.setSharedDetails": signedIn,
  "careGroup.linkContact": signedIn,
  "careGroup.unlinkContact": signedIn,
  "timeline.list": signedIn,
  "timeline.latestVitals": signedIn,
  "timeline.create": signedIn,
  "timeline.update": signedIn,
  "timeline.remove": signedIn,
  "timeline.symptomTypes.archive": signedIn,
  "timeline.symptomTypes.unarchive": signedIn,
  "timeline.symptomTypes.replace": signedIn,
  "sync.upload": { kind: "sync", limits: ["ip.signedInCeiling", "user.sync"] },
  "invite.listForGroup": signedIn,
  "invite.createEmail": emailing("inviteEmail"),
  "invite.resend": emailing("inviteEmail"),
  "invite.revoke": signedIn,
  "invite.listLinks": signedIn,
  "invite.createLink": signedIn,
  "invite.copyLink": signedIn,
  "invite.preview": publicRpc(),
  // An invite's sign-up: per IP and email domain, a link's also per link.
  "invite.signUp": publicRpc("auth.signUpIp", "auth.signUpDomain", "auth.linkSignUpLink"),
  "invite.accept": emailing("joinAsk"),
  "invite.legalNeeded": signedIn,
  "invite.options": signedIn,
  "invite.forContact": signedIn,
  "invite.decline": publicRpc(),
  "invite.undoDecline": publicRpc(),
  "joinRequest.list": signedIn,
  "joinRequest.mine": signedIn,
  "joinRequest.approve": signedIn,
  "joinRequest.decline": signedIn,
  "joinRequest.withdraw": signedIn,
  "accessCode.preview": publicRpc(),
  "accessCode.signUp": publicRpc("auth.signUpIp", "auth.signUpDomain"),
  "demo.start": publicRpc("auth.signUpIp", "auth.signUpDomain"),
  "demo.joinWaitlist": { kind: "signed-in", limits: ["ip.signedInCeiling", "user.demoWaitlist"] },
  "admin.app.list": staff,
  "admin.app.get": staff,
  "admin.app.create": staff,
  "admin.app.update": staff,
  "admin.app.setLogo": staff,
  "admin.app.rotateSecret": staff,
  "admin.app.disable": staff,
  "admin.app.enable": staff,
  "admin.app.setAdmins": staff,
  "admin.accessCode.list": staff,
  "admin.accessCode.get": staff,
  "admin.accessCode.create": staff,
  "admin.accessCode.revoke": staff,
  "admin.careGroup.createWithOwnerInvite": { ...staff, kind: "email-sending" },
  "admin.waitlist.list": staff,
  "admin.waitlist.export": staff,
  "admin.waitlist.invite": staff,
  "admin.audit.list": staff,
  "admin.users.search": staff,
  "admin.users.get": staff,
  "admin.users.resendVerification": { ...staff, kind: "email-sending" },
  "admin.users.sendReset": { ...staff, kind: "email-sending" },
  "admin.users.revokeSession": staff,
  "admin.users.revokeAllSessions": staff,
  "admin.users.disable": staff,
  "admin.users.enable": staff,
  "admin.users.setRole": staff,
  "admin.users.resetTwoFactor": { ...staff, kind: "email-sending" },
  "admin.users.groupLimit": staff,
  "admin.users.setGroupLimit": staff,
  "admin.users.delete": staff,
  "admin.users.deleteRecords": staff,
  "admin.users.deletedAt": staff,
  "admin.users.recordsToDelete": staff,
  "admin.groups.search": staff,
  "admin.groups.get": staff,
  "admin.groups.promoteOwner": staff,
  "admin.groups.inviteOwner": { ...staff, kind: "email-sending" },
  "admin.groups.changeRole": staff,
  "admin.groups.removeMember": staff,
  "admin.settings.list": staff,
  "admin.settings.set": staff,
  "admin.suppressions.list": staff,
  "admin.suppressions.clear": staff,
  "admin.problemReports.list": staff,
  "admin.problemReports.open": staff,
  "admin.problemReports.picture": staff,
  "admin.problemReports.setStatus": staff,
  "admin.usage.summary": staff,
  "admin.usage.website": staff,
  "admin.usage.database": staff,
  "admin.push.setup": staff,
  "admin.push.status": staff,
  "admin.push.turnOn": staff,
  "admin.push.turnOff": staff,
  "admin.push.test": staff,
  "public.waitlist.join": publicRpc("form.waitlist"),
  "public.contact.send": publicRpc("form.contact"),
  "public.announcement": publicRpc(),
  "app.bySlug": publicRpc(),
  "app.invite.list": signedIn,
  "app.invite.send": emailing("inviteEmail"),
  "app.invite.resend": emailing("inviteEmail"),
  "app.invite.cancel": signedIn,
  "app.invite.preview": publicRpc(),
  "app.invite.signUp": publicRpc("auth.signUpIp", "auth.signUpDomain"),
  "app.invite.accept": signedIn,
  "search.query": signedIn,
  "connector.listMine": signedIn,
  "connector.listForGroup": signedIn,
  "connector.revoke": signedIn,
  // Emails the group's owners (once per cooldown).
  "connector.requestEnable": emailing(),
  "connector.myRequest": signedIn,
  "calendars.feed.create": signedIn,
  "calendars.feed.rotate": signedIn,
  "calendars.feed.revoke": signedIn,
  "calendars.overrides.get": signedIn,
  "calendars.overrides.set": signedIn,
  "calendars.settings.get": signedIn,
  "calendars.settings.update": signedIn,
  "calendars.group.setDetailsAllowed": signedIn,
  "calendars.google.status": signedIn,
  "calendars.google.disconnect": signedIn,
  "booklet.sheetChoice": signedIn,
  "booklet.saveSheetChoice": signedIn,
  "documents.groupKey": signedIn,
  "documents.begin": signedIn,
  "documents.confirm": signedIn,
  "documents.links": signedIn,
  "documents.previewLinks": signedIn,
  "documents.update": signedIn,
  "documents.setText": signedIn,
  "documents.remove": signedIn,
  "documents.restore": signedIn,
  "documents.usage": signedIn,
  "documents.myUsage": signedIn,

  // ---- Better Auth (/api/auth/*): served endpoints, minus disabledPaths and SERVER_ONLY ----
  // auth.session counts any request carrying a session; listed where one is needed.
  "/api/auth/sign-in/email": {
    kind: "public",
    limits: ["auth.verificationEmail", "betterAuth.signIn"],
  },
  "/api/auth/sign-in/magic-link": {
    kind: "email-sending",
    limits: ["auth.signInEmail", "betterAuth.magicLink"],
  },
  "/api/auth/magic-link/verify": authPublic("betterAuth.magicLink"),
  "/api/auth/sign-in/email-otp": authPublic("betterAuth.emailOtp", "auth.signInCode"),
  "/api/auth/sign-in/social": authPublic("betterAuth.signIn"),
  "/api/auth/callback/:id": authPublic(),
  "/api/auth/sign-up/email": authPublic("betterAuth.signIn"),
  "/api/auth/request-password-reset": {
    kind: "email-sending",
    limits: ["auth.resetEmail", "betterAuth.email"],
  },
  "/api/auth/reset-password/:token": authPublic(),
  "/api/auth/reset-password": authPublic(),
  "/api/auth/send-verification-email": {
    kind: "email-sending",
    limits: ["auth.verificationEmail", "betterAuth.email"],
  },
  // Approving an address change emails the new address its link.
  "/api/auth/verify-email": {
    kind: "email-sending",
    limits: ["auth.verificationEmail", "betterAuth.default"],
  },
  // Two-factor: setup, new codes and turning off need a session; the
  // sign-in step's verify calls carry the challenge cookie instead (or a
  // session, when setup confirms its first code). /two-factor/send-otp and
  // /two-factor/verify-otp are off (disabledPaths). Turning it on (that
  // first code) or off emails the account.
  "/api/auth/two-factor/enable": authSession("betterAuth.twoFactor"),
  "/api/auth/two-factor/disable": { ...authSession("betterAuth.twoFactor"), kind: "email-sending" },
  "/api/auth/two-factor/get-totp-uri": authSession("betterAuth.twoFactor"),
  "/api/auth/two-factor/generate-backup-codes": authSession("betterAuth.twoFactor"),
  "/api/auth/two-factor/verify-totp": { ...authPublic("betterAuth.twoFactor"), kind: "email-sending" },
  "/api/auth/two-factor/verify-backup-code": authPublic("betterAuth.twoFactor"),
  // Passkeys (@better-auth/passkey, no rules of its own: Better Auth's
  // default). Adding, listing and removing need a session; a passkey
  // sign-in's two steps are public and send no address, so our per-address
  // limits don't apply. Adding or removing one emails the account.
  "/api/auth/passkey/generate-register-options": authSession(),
  "/api/auth/passkey/verify-registration": { ...authSession(), kind: "email-sending" },
  "/api/auth/passkey/list-user-passkeys": authSession(),
  "/api/auth/passkey/delete-passkey": { ...authSession(), kind: "email-sending" },
  "/api/auth/passkey/generate-authenticate-options": authPublic(),
  "/api/auth/passkey/verify-authentication": authPublic(),
  // The native app's passkey handback: the page's session mints a one-time code, the app redeems it.
  "/api/auth/native-handback/mint": authSession(),
  "/api/auth/native-handback/redeem": authPublic(),
  "/api/auth/get-session": authSession(),
  "/api/auth/sign-out": authSession(),
  "/api/auth/verify-password": authSession(),
  "/api/auth/change-email": {
    kind: "email-sending",
    limits: ["auth.session", "auth.verificationEmail", "betterAuth.signIn"],
  },
  "/api/auth/change-password": authSession("betterAuth.signIn"),
  "/api/auth/update-session": authSession(),
  "/api/auth/delete-user": authSession(),
  "/api/auth/delete-user/callback": authPublic(),
  "/api/auth/list-sessions": authSession(),
  "/api/auth/revoke-session": authSession(),
  "/api/auth/revoke-sessions": authSession(),
  "/api/auth/revoke-other-sessions": authSession(),
  "/api/auth/link-social": authSession(),
  "/api/auth/list-accounts": authSession(),
  "/api/auth/unlink-account": authSession(),
  "/api/auth/refresh-token": authSession(),
  "/api/auth/get-access-token": authSession(),
  "/api/auth/account-info": authSession(),
  "/api/auth/token": authSession(),
  "/api/auth/jwks": authPublic(),
  "/api/auth/ok": authPublic(),
  "/api/auth/error": authPublic(),
  "/api/auth/oauth2/authorize": { kind: "connector", limits: ["betterAuth.oauthAuthorize"] },
  "/api/auth/oauth2/consent": { kind: "connector", limits: ["auth.session", "betterAuth.default"] },
  "/api/auth/oauth2/continue": { kind: "connector", limits: ["auth.session", "betterAuth.default"] },
  "/api/auth/oauth2/token": { kind: "connector", limits: ["betterAuth.oauthToken"] },
  "/api/auth/oauth2/introspect": { kind: "connector", limits: ["betterAuth.oauthIntrospect"] },
  "/api/auth/oauth2/revoke": { kind: "connector", limits: ["betterAuth.oauthRevoke"] },
  "/api/auth/oauth2/userinfo": { kind: "connector", limits: ["betterAuth.oauthUserinfo"] },
  "/api/auth/oauth2/register": {
    kind: "connector",
    limits: ["auth.connectorRegisterIp", "betterAuth.oauthRegister"],
  },

  // ---- Other HTTP routes (web only; by hand: the sweep can't see them) ----
  "/mcp": { kind: "connector", limits: ["connector.ip", "connector.grant"] },
  "/connect": { kind: "connector", limits: ["ip.signedInCeiling", "user.default"] },
  "/.well-known/oauth-protected-resource/mcp": {
    kind: "connector",
    limits: [],
    unlimited: "static metadata, no database work",
  },
  "/.well-known/oauth-protected-resource": {
    kind: "connector",
    limits: [],
    unlimited: "static metadata, no database work",
  },
  "/.well-known/oauth-authorization-server/api/auth": {
    kind: "connector",
    limits: [],
    unlimited: "static metadata, no database work",
  },
  "/.well-known/oauth-authorization-server": {
    kind: "connector",
    limits: [],
    unlimited: "static metadata, no database work",
  },
  "/.well-known/openid-configuration": {
    kind: "connector",
    limits: [],
    unlimited: "static metadata, no database work",
  },
  "/.well-known/openai-apps-challenge": {
    kind: "connector",
    limits: [],
    unlimited: "one environment variable, no database work",
  },
  // The phones' app link files.
  "/.well-known/apple-app-site-association": {
    kind: "public",
    limits: [],
    unlimited: "one environment variable, no database work",
  },
  "/.well-known/assetlinks.json": {
    kind: "public",
    limits: [],
    unlimited: "one environment variable, no database work",
  },
  "/api/v1/*": { kind: "connector", limits: ["appApi.ip", "appApi.grant"] },
  "/api/page-count": { kind: "public", limits: ["pageCount.ip"] },
  "/api/calendar/:file": { kind: "public", limits: ["feed.ip", "feed.token"] },
  "/api/google/connect": signedIn,
  "/api/google/callback": signedIn,
  "/api/reminders/unsubscribe/:token": {
    kind: "public",
    limits: [],
    unlimited: "a signed token, checked before any row is read",
  },
  "/accounts/:slug/logo": {
    kind: "public",
    limits: [],
    unlimited: "two indexed reads by slug, cached a day",
  },
  "/accounts/:slug/continue": { kind: "connector", limits: ["ip.signedInCeiling", "user.default"] },
  "/accounts/:slug/groups": signedIn,
  "/accounts/:slug/invite/:token": {
    kind: "public",
    limits: [],
    unlimited: "a client-only page: no server loader or action; its calls are app.invite.*'s",
  },
  "/accounts/:slug/invites": {
    kind: "public",
    limits: [],
    unlimited: "a client-only page: no server loader or action; its calls are app.invite.*'s",
  },
  "/api/cron/outbox": { kind: "cron", limits: ["secret.cron"] },
  "/api/cron/calendar": { kind: "cron", limits: ["secret.cron"] },
  "/api/cron/files": { kind: "cron", limits: ["secret.cron"] },
  "/api/cron/health": { kind: "cron", limits: ["secret.health"] },
  "/api/waitlist/demo": { kind: "webhook", limits: ["secret.demoWaitlist"] },
  "/api/webhooks/resend": { kind: "webhook", limits: ["secret.webhook"] },
  // The staff pages' loaders call the admin procedures in process.
  "/admin/*": { kind: "staff", limits: ["user.default"] },
  // The sign-in email's link page (B-3109); its Continue goes to /api/auth/magic-link/verify, listed above.
  "/sign-in-link": {
    kind: "public",
    limits: [],
    unlimited: "a client-only page: no server loader or action; its form goes to magic-link/verify",
  },
  // The same page, for a sign-in headed where the app has no page.
  "/sign-in-link/web": {
    kind: "public",
    limits: [],
    unlimited: "a client-only page: no server loader or action; its form goes to magic-link/verify",
  },
  // The native app's passkey handback page; its calls are passkey sign-in's and native-handback/mint, listed above.
  "/native/passkey": {
    kind: "public",
    limits: [],
    unlimited: "a client-only page: no server loader or action",
  },
  // Where the handback's https way back lands outside the app: words only, it calls nothing.
  "/native/return": {
    kind: "public",
    limits: [],
    unlimited: "a static page: no server loader or action",
  },
  // "Get the app": a redirect by the user agent to a store or the site's home.
  "/get": { kind: "public", limits: [], unlimited: "a redirect: no read, no write, nothing recorded" },
  "/dev/*": { kind: "public", limits: [], unlimited: "a 404 in production" },
};
