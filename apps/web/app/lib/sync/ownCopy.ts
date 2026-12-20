import type { UploadCall } from "./uploader";

import { ORPCError } from "@orpc/client";
import { sessionChanged } from "../auth/sessionEpoch";
import { rpc } from "../core/rpc";
import { refuseLostTurn, startUpload } from "./syncTurn";

// Whose copy this tab has open, checked whenever it exchanges that copy's data
// with the server. A stale tab keeps its handle on the device's one file while
// the cookie, and then the file, become someone else's (B-296), and PowerSync's
// shared worker may ask any open tab to upload or to fetch a token. These
// checks only refuse: the server and PowerSync still verify the session and
// the token.

/** localStorage: whose data the device's file holds (`open` and `clear` in ./client write it). */
export const OWNER_KEY = "caretook:sync-owner";

export const readOwner = () => {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
};

/**
 * Whether the file is known to hold someone else's data. An unknown owner
 * (storage blocked, full or cleared) isn't: a device without storage still
 * syncs, and there the session and token checks alone decide.
 */
export const isOthersCopy = (userId: string) => {
  const owner = readOwner();
  return owner !== null && owner !== userId;
};

/**
 * The owner while the file is being wiped for someone else: nobody, so a tab
 * of `previous` still open uploads, syncs and writes nothing from here on (a
 * half-wiped file takes no refusal of theirs), and still `previous`'s should
 * the wipe never finish, unsent changes included.
 */
export const leaving = (previous: string) => `leaving:${previous}`;

/** Whose the file is, one still `leaving` its previous owner's; null for nobody, or nobody known. */
export const copyOwner = () => {
  const owner = readOwner();
  const mark = leaving("");
  return (owner?.startsWith(mark) ? owner.slice(mark.length) : owner) || null;
};

/** The next person, once the file is wholly theirs and no longer `userId`'s; null until then. */
export const nextOwner = (userId: string) => {
  const owner = readOwner();
  return owner === userId || owner?.startsWith(leaving("")) ? null : owner;
};

/**
 * Whether the file, being wiped for `whose` (its owner as the wipe was decided,
 * and the person it's for), is someone else's by now. Never with neither known:
 * that wipe is nobody's in particular. Nor is an unknown owner someone else,
 * or a file still `leaving`, which is nobody's yet.
 */
export const isTaken = (whose: (string | null)[]) => {
  const owner = readOwner();
  const known = whose.filter((id) => id && id !== leaving(""));
  return (
    known.length > 0 &&
    owner !== null &&
    !owner.startsWith(leaving("")) &&
    !known.some((id) => id === owner || id === leaving(owner))
  );
};

/** Refuse as the server refuses a lost session, so the queue stays and PowerSync retries after its delay. */
const refuseOthersCopy = (userId: string) => {
  if (!isOthersCopy(userId)) return;
  // This page's session is stale: the next check asks the server.
  sessionChanged();
  throw new ORPCError("UNAUTHORIZED");
};

/**
 * `sync.upload` for the user whose copy this tab opened: named, so the server
 * refuses it under anyone else's session, and refused here when the file is
 * someone else's, before (the changes would be theirs) and after (the answer
 * would be recorded, and the queue acknowledged, in theirs). Refused the same
 * way once another page took the uploading over (./syncTurn), which sends
 * whatever this one didn't get to acknowledge.
 */
export const uploadFor =
  (userId: string): UploadCall =>
  async (input) => {
    refuseOthersCopy(userId);
    const turn = startUpload();
    const [answer] = await Promise.allSettled([
      rpc.sync.upload(input, { context: { forUser: userId }, signal: turn }),
    ]);
    refuseOthersCopy(userId);
    refuseLostTurn(turn);
    if (answer.status === "rejected") throw answer.reason;
    return answer.value;
  };

/**
 * Whether a sync token (a JWT) is `userId`'s: its subject, read without
 * verifying, which is PowerSync's job. One that can't be read isn't.
 */
export const isTokenOf = (userId: string, token: string) => {
  try {
    const payload = token.split(".")[1]!.replaceAll("-", "+").replaceAll("_", "/");
    return (JSON.parse(atob(payload)) as { sub?: unknown } | null)?.sub === userId;
  } catch {
    return false;
  }
};
