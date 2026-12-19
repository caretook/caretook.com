import type { StaffCapability } from "../../db/schema/admin/staffRules";

import { z } from "zod";
import { isDemoEnv } from "../../utils/deployedEnvs";
import { DAY_MS } from "../core/time";

// Notifications on a staff member's own device. Pure and client-safe: what
// staff are told of, the only words a notification may say, when a device is
// due one, and which push services a device's address may be on.

/** What staff are told of: who may be told, the words, and the admin page it opens. */
export const STAFF_PUSH_KINDS = {
  problemReport: {
    capability: "problemReports.handle",
    title: "New problem report",
    path: "/admin/reports",
  },
  inviteRequest: {
    capability: "waitlist.read",
    title: "New invite request",
    path: "/admin/waitlist",
  },
} as const satisfies Record<string, { capability: StaffCapability; title: string; path: string }>;
export type StaffPushKind = keyof typeof STAFF_PUSH_KINDS;

/**
 * The kinds the environment `appEnv` tells staff of. The demo's invite
 * requests are made on production, and staging's are tests, so both leave
 * them out.
 */
export const staffPushKinds = (appEnv: string | undefined): StaffPushKind[] =>
  isDemoEnv(appEnv) || appEnv?.trim() === "staging" ? ["problemReport"] : ["problemReport", "inviteRequest"];

/** A notification as sent. A device keeps only the newest with the same `tag`. */
export type StaffPushMessage = { title: string; body: string; path: string; tag: string };

/**
 * The notification for `kind`, or for a test: fixed words only, never a name,
 * an address, an id or anything someone wrote. The demo's says it is the demo.
 */
export const staffPushMessage = (
  kind: StaffPushKind | "test",
  { demo }: { demo: boolean },
): StaffPushMessage => {
  const { title, path } =
    kind === "test" ? { title: "Test notification", path: "/admin/notifications" } : STAFF_PUSH_KINDS[kind];
  return { title, body: demo ? "On the Caretook demo" : "", path, tag: kind };
};

/** A device told of a kind isn't told of it again for this long. */
export const TELL_AGAIN_MS = 10 * 60 * 1000;

/** Newer than this waits for the next check, so a slower transaction isn't skipped. */
const SETTLE_MS = 10 * 1000;

/**
 * When something must have been made (ms, both ends included) to be told of
 * at `now`. A device told at `now` has been told up to `to`.
 */
export const staffPushWindow = (now: number) => ({ from: now - DAY_MS, to: now - SETTLE_MS });

/**
 * Whether a device told of a kind up to `toldAt` is due a notification at
 * `now`. `newest` is when the newest of the kind inside `staffPushWindow(now)`
 * was made, or null with none.
 */
export const staffPushDue = ({
  newest,
  toldAt,
  now,
}: {
  newest: string | null;
  toldAt: string;
  now: number;
}): boolean => {
  if (newest === null) return false;
  const made = Date.parse(newest);
  const told = Date.parse(toldAt);
  const { from, to } = staffPushWindow(now);
  return made > told && made >= from && made <= to && now - told >= TELL_AGAIN_MS;
};

/** The push services browsers use (Google, Apple, Mozilla, Microsoft); one starting with a dot is any host under it. */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  ".push.apple.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
] as const;

/**
 * Whether `endpoint` is a push service's own https address, so the server
 * never posts to an address of a caller's choosing. It must be written just as
 * a URL parser writes it back, as browsers give it, so no other parser can
 * read another host in it.
 */
const isPushEndpoint = (endpoint: string) => {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, host, username, password, href } = new URL(endpoint);
  return (
    protocol === "https:" &&
    host === hostname && // no port
    !username &&
    !password &&
    href === endpoint &&
    PUSH_HOSTS.some((known) => (known.startsWith(".") ? hostname.endsWith(known) : hostname === known))
  );
};

/** A device as its browser gives it (`PushSubscription.toJSON()`): its push address and the two keys a message is sealed with. */
export const staffDeviceZSchema = z.object({
  endpoint: z.string().max(2048).refine(isPushEndpoint, "Not a push service's address"),
  keys: z.object({
    // Base64url of a P-256 public key (65 bytes) and of a 16-byte secret.
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}(?:==)?$/),
  }),
});
export type StaffDevice = z.infer<typeof staffDeviceZSchema>;
