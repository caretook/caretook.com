import { createHash } from "node:crypto";
import { z } from "zod";

// Invite tokens, shared by care group invites, app invites and staff's owner
// invites. Their outbox idempotency keys (`groupInvite:`, `appInvite:`,
// `ownerInvite:<invite id>:<hash>`) are built from `hashed`, and mail is found
// by those keys, so its output must never change.

/** Invite tokens are 32 random bytes, base64url. */
export const inviteToken = z
  .string()
  .min(20)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/);

/** A value's SHA-256, base64url: what an idempotency key carries in place of a raw token. */
export const hashed = (value: string) => createHash("sha256").update(value).digest("base64url");
