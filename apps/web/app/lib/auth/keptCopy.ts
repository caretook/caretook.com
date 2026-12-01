import { expireKept } from "./keptMark";

/**
 * `expireKept` for a page without the session's code: the sign-in page, which
 * loads it only when there's something to wipe. The /app session check, which
 * has it, calls `expireKept` itself.
 */
export const expireKeptCopy = (now?: number): Promise<boolean> =>
  expireKept(async (expired) => (await import("./session")).wipeKept(expired), now);
