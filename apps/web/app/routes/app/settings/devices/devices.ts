import { settings } from "@caretook/data/i18n";
import { formString } from "../../../../lib/core/form";

// The Devices page's pure parts: Better Auth's sessions as the rows it shows
// (never their tokens), and its wording.

/** What Better Auth's `listSessions` gives for each session (dates as Date or ISO text). */
export type SessionLike = {
  id: string;
  userAgent?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

export type DeviceRow = {
  id: string;
  /** What the session reported of itself: the page names the device from it, in its language. */
  userAgent: string | null;
  /** ISO 8601: when the session was last refreshed (about once a day while it's used). */
  lastActive: string;
  current: boolean;
};

const iso = (d: Date | string) => new Date(d).toISOString();
const later = (a: Date | string, b: Date | string) => (new Date(a) > new Date(b) ? a : b);

/** This device first, then the others, most recently active first. */
export const deviceRows = (sessions: readonly SessionLike[], currentId: string | null): DeviceRow[] =>
  sessions
    .map((s) => ({
      id: s.id,
      userAgent: s.userAgent ?? null,
      lastActive: iso(later(s.updatedAt, s.createdAt)),
      current: s.id === currentId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastActive.localeCompare(a.lastActive));

/** The page's offline notice, in English; the page shows the language's own. */
export const OFFLINE_DEVICES = settings.text.devices.offline;

/** The form's posts: one device, or every other one, of the user the list was loaded for. */
export type DevicesIntent =
  { intent: "signOut"; userId: string; id: string } | { intent: "signOutOthers"; userId: string } | null;

export const devicesIntent = (form: FormData): DevicesIntent => {
  const intent = form.get("intent");
  const id = formString(form, "id");
  const userId = formString(form, "userId");
  if (intent === "signOutOthers" && userId) return { intent, userId };
  if (intent === "signOut" && userId && id) return { intent, userId, id };
  return null;
};

/** Disconnecting one of the member's connected assistants (by its grant's id). */
export const connectionIntent = (form: FormData): { intent: "disconnect"; id: string } | null => {
  const intent = form.get("intent");
  const id = formString(form, "id");
  return intent === "disconnect" && id ? { intent, id } : null;
};
