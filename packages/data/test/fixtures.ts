import type { GroupRoleName } from "../src/constants";
import type { AuthUser } from "../src/permissions";
import type { AppClientIssuer } from "../src/services";

import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import * as Y from "yjs";
import { SYSTEM_USER } from "../src/constants";
import { getDb } from "../src/db";
import {
  CONNECTOR_CONSENT_VERSION,
  connectorGrantSchema,
  oauthClientSchema,
  passkeySchema,
  registeredAppAcceptanceSchema,
} from "../src/db/schema";
import { isError } from "../src/errors";
import { careGroupMemberService, careGroupService, userService } from "../src/services";
import { NOTE_FRAGMENT, toBase64 } from "../src/domain/live-notes/noteYjs";

export const system = { authUser: SYSTEM_USER };

/** Unwrap a returned AppError into a thrown one, for fixture setup only. */
export const ok = <T>(value: T): Exclude<T, { code: unknown; isTSError?: unknown } & Error> => {
  if (isError(value)) throw new Error(`Fixture failed: ${String(value.code)}`, { cause: value });
  return value as never;
};

/**
 * A new member account with a unique @example.com email. The whole UUID, not a
 * piece: every world makes an `owner`, so a suite run makes thousands of one
 * label, and 8 hex characters collided on `user_email_unique` (B-3140).
 */
export const createUser = async (label: string, role: "admin" | "support" | "member" = "member") => {
  const email = `${label}-${randomUUID().replaceAll("-", "")}@example.com`;
  const user = ok(await userService.create(system, { email, name: label, role }));
  if (!user) throw new Error("Fixture failed: user not readable");
  // Staff act from a passkey sign-in, as /admin needs (B-3116); passkeyRequired.int.test.ts
  // drops it to see the refusal.
  const staff = role !== "member";
  const authUser: AuthUser = {
    id: user.id,
    roleNames: user.roleNames,
    ...(staff ? { passkeySignIn: true } : {}),
  };
  return { user, ctx: { authUser } };
};

/** A group owned by `owner`, with the other users added under the given roles. */
export const createGroup = async (
  owner: { ctx: { authUser: AuthUser } },
  members: { user: { id: string }; role: GroupRoleName }[] = [],
) => {
  const { group, recipient } = ok(
    await careGroupService.create(owner.ctx, {
      name: "Test Family",
      recipient: { name: "Edith Example", timeZone: "America/Los_Angeles" },
    }),
  );
  if (!group || !recipient) throw new Error("Fixture failed: group not readable");
  for (const m of members) {
    ok(await careGroupMemberService.create(system, { groupId: group.id, userId: m.user.id, role: m.role }));
  }
  return { group, recipient };
};

/** A live assistant connection of `userId` to their own group. */
export const connectAssistant = async (account: { user: { id: string }; ctx: { authUser: AuthUser } }) => {
  const { group } = await createGroup(account);
  const clientId = `client-${randomUUID()}`;
  await getDb()
    .insert(oauthClientSchema)
    .values({
      clientId,
      name: "Test Claude",
      redirectUris: ["https://assistant.example.com/oauth/callback"],
      tokenEndpointAuthMethod: "none",
      scopes: ["group:read"],
    });
  await getDb().insert(connectorGrantSchema).values({
    userId: account.user.id,
    groupId: group.id,
    oauthClientId: clientId,
    clientName: "Test Claude",
    redirectHost: "assistant.example.com",
    scope: "read",
    consentVersion: CONNECTOR_CONSENT_VERSION,
    consentedAt: new Date().toISOString(),
    createdBy: account.user.id,
    updatedBy: account.user.id,
  });
};

/** The account's assistant connections that still work. */
export const liveGrants = (userId: string) =>
  getDb()
    .select({ id: connectorGrantSchema.id })
    .from(connectorGrantSchema)
    .where(and(eq(connectorGrantSchema.userId, userId), isNull(connectorGrantSchema.revokedAt)));

/** `count` passkeys on the account, as the plugin leaves them (nothing signs in with them). */
export const givePasskeys = async (userId: string, count = 1) => {
  await getDb()
    .insert(passkeySchema)
    .values(
      Array.from({ length: count }, () => ({
        userId,
        publicKey: "public-key",
        credentialID: randomUUID(),
        counter: 0,
        deviceType: "multiDevice",
        backedUp: true,
      })),
    );
};

/** A member's role in a world, besides its owner (a second owner is the test's own). */
export type WorldMemberRole = Exclude<GroupRoleName, "owner">;
/** An account outside the group: `outsider` (a member account) or `staff` (Caretook staff). */
export type WorldExtra = "outsider" | "staff";
export type WorldUser = Awaited<ReturnType<typeof createUser>>;

const DEFAULT_MEMBERS = ["admin", "caretaker", "viewer"] as const;

/**
 * A care group as most server tests need it: one call builds the owner, the
 * members by role, any accounts outside the group, the group and its care
 * recipient (with the default medication passes every group gets).
 *
 * - `members`: the roles to add besides the owner, one user each, in order
 *   (default admin, caretaker, viewer); easy roles too. A role listed
 *   twice is an error; a second owner is the test's own (`createUser`, then
 *   `careGroupMemberService.create` as the system).
 * - `extras`: `outsider` (a member account in no group) and `staff` (a
 *   Caretook staff account, `admin` globally, in no group). Default none.
 * - `names`: a user's display name, by key (default the key itself, as
 *   tests that read names expect: `owner`, `caretaker`, …).
 *
 * Returns `u` (every user by key: `owner`, each member role, each extra;
 * each `{ user, ctx }` as `createUser` makes them), `group`, `groupId`,
 * `recipient`, and `membershipOf(who)`, the care_group_member row of a user
 * (read as the system; throws when there is none).
 *
 * Users get unique emails, so worlds never collide across tests or workers.
 * Build one per test; anything more (medications, providers, settings) is
 * the test's own.
 */
export const createWorld = async <
  const M extends readonly WorldMemberRole[] = typeof DEFAULT_MEMBERS,
  const X extends readonly WorldExtra[] = readonly [],
>(
  options: { members?: M; extras?: X; names?: Partial<Record<"owner" | M[number] | X[number], string>> } = {},
) => {
  const members = (options.members ?? DEFAULT_MEMBERS) as readonly M[number][];
  const extras = options.extras ?? ([] as unknown as X);
  if (new Set(members).size !== members.length) throw new Error("Fixture failed: a role listed twice");
  const names: Partial<Record<string, string>> = options.names ?? {};
  const label = (key: string) => names[key] ?? key;

  const u = { owner: await createUser(label("owner")) } as Record<string, WorldUser>;
  for (const role of members) u[role] = await createUser(label(role));
  for (const extra of extras)
    u[extra] = await createUser(label(extra), extra === "staff" ? "admin" : "member");
  const { group, recipient } = await createGroup(
    u.owner!,
    members.map((role) => ({ user: u[role]!.user, role })),
  );

  const membershipOf = async (who: { user: { id: string } }) => {
    const m = ok(
      await careGroupMemberService.get(system, {
        filter: { groupId: { type: "eq", value: group.id }, userId: { type: "eq", value: who.user.id } },
      }),
    );
    if (!m) throw new Error("Fixture failed: no membership");
    return m;
  };

  return {
    u: u as Record<"owner" | M[number] | X[number], WorldUser>,
    group,
    groupId: group.id,
    recipient,
    membershipOf,
  };
};

export type World = Awaited<ReturnType<typeof createWorld>>;

/**
 * One device's edit to a live document: a Yjs update (base64) that appends
 * a paragraph to `doc`, shaped like the Tiptap editor's content.
 */
export const typeParagraph = (doc: Y.Doc, text: string) => {
  let update: Uint8Array | null = null;
  const capture = (u: Uint8Array) => (update = u);
  doc.on("update", capture);
  const p = new Y.XmlElement("paragraph");
  const t = new Y.XmlText();
  p.insert(0, [t]);
  t.insert(0, text);
  const root = doc.getXmlFragment(NOTE_FRAGMENT);
  root.insert(root.length, [p]);
  doc.off("update", capture);
  if (!update) throw new Error("Fixture failed: no update");
  return toBase64(update);
};

/** A fresh Yjs document, for `typeParagraph`. */
export const newYDoc = () => new Y.Doc();

/**
 * A stand-in for the sign-in server's app client issuer: `issue` writes the
 * client row an app's foreign key needs (dated `createdAt` when given),
 * `update` changes it, and every call is kept in `calls`.
 */
export const fakeAppIssuer = ({ createdAt }: { createdAt?: Date } = {}) => {
  const calls = {
    issue: 0,
    rotate: 0,
    setDisabled: [] as boolean[],
    update: [] as Parameters<AppClientIssuer["update"]>[1][],
  };
  const issuer: AppClientIssuer = {
    issue: async ({ name, homeUrl, redirectUris }) => {
      calls.issue++;
      const clientId = `app-${randomUUID()}`;
      await getDb()
        .insert(oauthClientSchema)
        .values({
          clientId,
          name,
          uri: homeUrl,
          redirectUris,
          scopes: ["openid", "profile", "email"],
          createdAt,
        });
      return { clientId, clientSecret: `secret-${randomUUID()}` };
    },
    rotate: () => {
      calls.rotate++;
      return Promise.resolve({ clientSecret: `secret-${randomUUID()}` });
    },
    setDisabled: (_clientId, disabled) => {
      calls.setDisabled.push(disabled);
      return Promise.resolve(null);
    },
    update: async (clientId, change) => {
      calls.update.push(change);
      await getDb()
        .update(oauthClientSchema)
        .set({ name: change.name, uri: change.homeUrl, redirectUris: change.redirectUris })
        .where(eq(oauthClientSchema.clientId, clientId));
      return null;
    },
  };
  return { issuer, calls };
};

/** An acceptance of an app's terms (version 1): made as the account was made (`atSignUp`), or by signing in to the app. */
export const acceptAppTerms = (userId: string, appId: string, atSignUp: boolean) =>
  getDb().insert(registeredAppAcceptanceSchema).values({ userId, appId, termsVersion: 1, atSignUp });
