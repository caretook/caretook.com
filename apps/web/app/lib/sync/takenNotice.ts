// Word of a change refused because someone else already holds what it asked
// for, from the uploader (loaded lazily) to whoever shows it. In memory, and
// nothing is kept for a later listener: the "Changes not saved" record is.

/** The refusal's issues: the one with path `holder`, if any, has the holder's name. */
type Issues = readonly { path: string; message: string }[];

const listeners = new Set<(issues: Issues) => void>();

/** Hear of each refusal; returns the way to stop. */
export const onTaken = (listener: (issues: Issues) => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const notifyTaken = (issues: Issues) => listeners.forEach((listener) => listener(issues));
