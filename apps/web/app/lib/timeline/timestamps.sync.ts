// Timestamps. PowerSync stores timestamptz as ISO 8601 text with
// microseconds: "2026-11-17T21:45:25.229000Z" (observed with service 1.28;
// its docs show a space instead of the T). Local writes use exactly that
// text, so rows sort correctly as strings before and after the server's copy
// arrives.

/** ISO 8601 (any precision) → PowerSync's SQLite text, at microsecond precision. */
export const toLocalTimestamp = (iso: string | Date) => new Date(iso).toISOString().replace(/Z$/, "000Z");

const TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/;

/**
 * PowerSync's SQLite text → ISO 8601 in UTC, at millisecond precision. Parsed
 * by hand so engines that reject 6 fractional digits (or a space) still work.
 */
export const fromLocalTimestamp = (value: string) => {
  const m = TIMESTAMP_RE.exec(value);
  if (!m) return new Date(value).toISOString();
  const ms = (m[3] ?? "").padEnd(3, "0").slice(0, 3);
  return new Date(`${m[1]}T${m[2]}.${ms}${m[4] ?? "Z"}`).toISOString();
};
