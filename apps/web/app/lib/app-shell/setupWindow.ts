// The days after joining a group in which its welcome, and help to finish
// setting it up, can come up. Pure, and apart from `gettingStarted.ts`, whose
// text the frame's first load (the nudges, the install tip) doesn't carry.

/** How long after joining a group its welcome, and help to finish setting up, can come up. */
export const SETUP_WINDOW_DAYS = 14;
const SETUP_WINDOW_MS = SETUP_WINDOW_DAYS * 24 * 60 * 60 * 1000;

/** Whether someone who joined at `joinedAt` is still within the window (its last instant included). */
export const inSetupWindow = (joinedAt: string | null | undefined, now: number) => {
  const joined = joinedAt ? Date.parse(joinedAt) : Number.NaN;
  return Number.isFinite(joined) && now - joined <= SETUP_WINDOW_MS;
};
