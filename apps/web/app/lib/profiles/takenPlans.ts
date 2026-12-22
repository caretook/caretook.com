import type { InsurancePlan } from "@caretook/data/schema";

// The insurance plans the server took while this device's copy still shows an
// older list (insuranceSheet.ts's `latestPlans`), per user and group. Kept in
// sessionStorage as well as in memory, so a reload while the sync is still
// slow starts the next change from them, not from the older list, which would
// send a plan just saved away again (B-3111). The tab's storage only: it
// outlives a reload and goes with the tab. Every access may throw (private
// mode, storage disabled); then only memory has it, and a warning says so.
// Never sent anywhere, and forgotten at sign-out (`forgetUserData`).

/**
 * Lists the server took that this device hasn't shown yet: the newest
 * (`sent`), and every list the device may show on the way to it (`known`,
 * each as `plansKey` writes it: its own from before, and each earlier one
 * this device sent).
 */
export type TakenPlans = { sent: InsurancePlan[]; known: string[] };

const PREFIX = "caretook:takenPlans:";

const storageKey = (userId: string, groupId: string) => `${PREFIX}${userId}:${groupId}`;

const inMemory = new Map<string, TakenPlans>();

/**
 * A storage step that failed, by the error's name alone: a message can quote
 * the plans, and the key holds the person's and the group's ids.
 */
const warn = (what: string, error?: unknown) =>
  console.warn(`Kept insurance plans: ${what}`, error instanceof Error ? error.name : "");

const isPlanLike = (plan: unknown) =>
  typeof plan === "object" && plan !== null && typeof (plan as { id?: unknown }).id === "string";

/** The record in `value`, if it is one: anything else (an older shape, a hand edit) is none. */
const recordIn = (value: unknown): TakenPlans | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const { sent, known } = value as Partial<Record<keyof TakenPlans, unknown>>;
  if (!Array.isArray(known) || !known.every((k) => typeof k === "string")) return undefined;
  // A shape check, not the plans' schema: the forget list loads this module on
  // every page, and the schema would bring the server's table code into the app.
  if (!Array.isArray(sent) || !sent.every(isPlanLike)) return undefined;
  // The list as it was stored, not as the schema reads it: `known` compares it by its text.
  return { sent: sent as InsurancePlan[], known };
};

const parse = (raw: string | null): TakenPlans | undefined => {
  if (!raw) return undefined;
  try {
    const record = recordIn(JSON.parse(raw));
    if (!record) warn("the stored value isn't a record, so it's ignored");
    return record;
  } catch (error) {
    warn("the stored value isn't readable, so it's ignored", error);
    return undefined;
  }
};

/** What the server took of `groupId`'s plans ahead of the device, for `userId`, if anything. */
export const takenPlans = (userId: string, groupId: string): TakenPlans | undefined => {
  const key = storageKey(userId, groupId);
  const held = inMemory.get(key);
  if (held) return held;
  try {
    return parse(sessionStorage.getItem(key));
  } catch (error) {
    warn("storage couldn't be read", error);
    return undefined;
  }
};

/** Keep `taken` for `userId` and `groupId`; none (the device caught up) forgets it. */
export const keepTakenPlans = (userId: string, groupId: string, taken: TakenPlans | undefined) => {
  const key = storageKey(userId, groupId);
  if (taken) inMemory.set(key, taken);
  else inMemory.delete(key);
  try {
    if (taken) sessionStorage.setItem(key, JSON.stringify(taken));
    else sessionStorage.removeItem(key);
  } catch (error) {
    // Memory has the change; a reload won't.
    warn("storage refused the change, so only memory has it", error);
  }
};

/** Forget everyone's, at sign-out. */
export const forgetTakenPlans = () => {
  inMemory.clear();
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) sessionStorage.removeItem(key);
  } catch (error) {
    // Storage that opens but won't remove may still hold them, until the tab closes.
    warn("storage couldn't be cleared", error);
  }
};
