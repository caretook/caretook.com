/**
 * The one instant the whole seed lays its rows around: `SEED_NOW` (an ISO
 * time) when set, else the clock. Every seed file that needs "now" takes it
 * from here (through `seed()`), so a stack can be seeded as if at any time of
 * day, e.g. daytime for the marketing pictures (with the generator's
 * `SHOT_NOW` at the same instant). Null when `SEED_NOW` is no time.
 */
export const seedNowOf = (env: { SEED_NOW?: string }, clock: () => number = Date.now): number | null => {
  const raw = env.SEED_NOW?.trim();
  if (!raw) return clock();
  const at = Date.parse(raw);
  return Number.isNaN(at) ? null : at;
};
