import type { rpc } from "~/lib/core/rpc";

import { isManagerRole } from "@caretook/data/permissions";
import { emailMatches } from "@caretook/data/schema";

// The pure part of `/accounts/<slug>/invite/<token>`: which view the page shows
// for the invite and whoever is signed in. An invite that can't be used names
// nobody: not the app, not the person it was for.

export type AppInvitePreview = Awaited<ReturnType<typeof rpc.app.invite.preview>>;
/** The app as its invite shows it: name, logo, terms, privacy and home address. */
export type InviteApp = NonNullable<AppInvitePreview["app"]>;
/** A care group's invite: the group's name as its members see it, and the role it gives. */
export type InviteGroup = { name: string; role: string };
export type UsableAppInvite = {
  email: string;
  senderName: string | null;
  app: InviteApp;
  group: InviteGroup | null;
};

/**
 * Whether accepting opens the group in Caretook (an `admin` invite: owners
 * and admins are members there), so the
 * person agrees to what it shares (CONSENT_TEXT) first.
 */
export const needsConsent = (invite: UsableAppInvite) => isManagerRole(invite.group?.role);

/** The states a closed invite has words for; any other reads as not valid. */
export const CLOSED_STATES = ["notFound", "expired", "revoked", "accepted", "unavailable"] as const;
export type ClosedState = (typeof CLOSED_STATES)[number];

const closedState = (state: string): ClosedState =>
  (CLOSED_STATES as readonly string[]).includes(state) ? (state as ClosedState) : "notFound";

/** An account made on this page, which signing in to hasn't finished: never offered the form again. */
export type MadeAccount = { app: InviteApp; email: string };

export type AppInviteView =
  /** No answer: about the invite, or (for a usable one) about who is signed in. */
  | { view: "unreached" }
  | { view: "closed"; state: ClosedState }
  | { view: "signUp" | "continue"; invite: UsableAppInvite }
  | { view: "wrongAccount"; app: InviteApp; signedInAs: string }
  | { view: "made"; made: MadeAccount };

/**
 * What the page shows. `preview`: null with no answer. `user`: whoever is
 * signed in (null: nobody; "unknown": no answer). `slug`: the address's app,
 * which must be the invite's. `made`: the account this page made.
 */
export const appInviteView = ({
  preview,
  user,
  slug,
  made,
}: {
  preview: AppInvitePreview | null;
  user: { email: string } | null | "unknown";
  slug: string;
  made?: MadeAccount;
}): AppInviteView => {
  if (made) {
    if (user === "unknown") return { view: "unreached" };
    if (user && !emailMatches(made, user))
      return { view: "wrongAccount", app: made.app, signedInAs: user.email };
    return { view: "made", made };
  }
  if (!preview) return { view: "unreached" };
  if (preview.state !== "usable" || !preview.app || !preview.email)
    return { view: "closed", state: closedState(preview.state) };
  // Another app's address: the link was changed by hand.
  if (preview.app.slug !== slug) return { view: "closed", state: "notFound" };
  const invite = {
    email: preview.email,
    senderName: preview.senderName ?? null,
    app: preview.app,
    group: preview.group ?? null,
  };
  // Never the signed-out form for someone who may be signed in.
  if (user === "unknown") return { view: "unreached" };
  if (!user) return { view: "signUp", invite };
  if (!emailMatches(invite, user)) return { view: "wrongAccount", app: invite.app, signedInAs: user.email };
  return { view: "continue", invite };
};
