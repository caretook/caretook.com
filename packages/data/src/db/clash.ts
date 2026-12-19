/** Postgres's deadlock and serialization failures: a clash with another write, worth one more try. */
const RETRYABLE = new Set(["40P01", "40001"]);
const MAX_CAUSES = 6;

/** Whether `error`, or anything in its cause chain, is a deadlock or serialization failure. */
export const isClash = (error: unknown) => {
  let at: unknown = error;
  for (let i = 0; i < MAX_CAUSES && at && typeof at === "object"; i++) {
    const code = (at as { code?: unknown }).code;
    if (typeof code === "string" && RETRYABLE.has(code)) return true;
    at = (at as { cause?: unknown }).cause;
  }
  return false;
};
