/**
 * Whether `res`, or a cause of it, is Postgres refusing a row over one of the
 * unique indexes in `constraints`: its own error, which the layers above wrap
 * in codes of theirs.
 */
export const isUniqueRefusal = (res: unknown, constraints: readonly string[]): boolean => {
  for (let cause = res; cause instanceof Error; cause = cause.cause) {
    const { code, constraint } = cause as { code?: unknown; constraint?: unknown };
    if (code === "23505" && typeof constraint === "string" && constraints.includes(constraint)) return true;
  }
  return false;
};
