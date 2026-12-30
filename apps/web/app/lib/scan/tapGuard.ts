/**
 * How long a review takes no tap once a question gave way to another, in ms: longer than a double tap. Read as each
 * guard starts, so the tests can have it short without touching any other timer (`test/holdTimers.ts`).
 */
export const tapGuard = { ms: 350 };
