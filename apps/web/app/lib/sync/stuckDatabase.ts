// Whether the database stopped answering after a resume (`./resumeCheck` sets
// it). Apart from the check, so the frame's notice reads it without loading that.

let stuckAt: number | null = null;
const listeners = new Set<() => void>();

/**
 * When the database was last found stuck with no reload; `null` while it
 * answers. Each stuck resume sets a new time, so a notice dismissed for the
 * last one shows again.
 */
export const stuckDatabase = {
  get: () => stuckAt,
  set: (next: number | null) => {
    if (next === stuckAt) return;
    stuckAt = next;
    for (const listener of listeners) listener();
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
