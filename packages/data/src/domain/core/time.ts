/** Milliseconds in a 24-hour day (not a calendar day, which a DST change makes shorter or longer). */
export const DAY_MS = 86_400_000;

/** The UTC day (`YYYY-MM-DD`) of a time in milliseconds. */
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
