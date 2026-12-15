// What the session's modules keep in localStorage, where storage may be
// unavailable (blocked, full, or none on the server): a read finds nothing and
// a write keeps nothing, and neither throws.

export const readItem = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** A time kept as ms: NaN if unreadable, null with none kept. */
export const readTime = (key: string): number | null => {
  const raw = readItem(key);
  return raw === null ? null : Number(raw);
};

/** Keep `value`; `null` removes it. */
export const writeItem = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: nothing is kept.
  }
};
