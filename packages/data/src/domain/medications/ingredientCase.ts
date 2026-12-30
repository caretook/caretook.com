/**
 * The first letters that take a capital: Latin, Greek and Cyrillic, but the few whose capital is two letters or
 * depends on the server ("ß", "ƛ"). Capitals stand among them too: one stays as it is.
 */
const LETTERS =
  "a-z\\u00e0-\\u00f6\\u00f8-\\u0148\\u014a-\\u019a\\u019c-\\u01ef\\u01f1-\\u024f\\u0370-\\u038f\\u0391-\\u03af\\u03b1-\\u03ff\\u0400-\\u052f\\u1e00-\\u1e95\\u1ea0-\\u1eff";

/**
 * The names that get a capital. Not a chemist's prefix ("dl-alpha tocopherol", "n-acetyl cysteine") or a small
 * letter before a capital ("pH"). The whole rule is in this pattern, which Postgres reads the same way for the
 * server's search (`shownNameSql`).
 */
export const SMALL_FIRST = `^(?!(?:dl|[dln])-|[a-z][A-Z])[${LETTERS}]`;
const smallFirst = new RegExp(SMALL_FIRST);

/** An ingredient's name as it is shown, everywhere: with a capital first, the rest as it is stored. Never on what is being typed. */
export const shownIngredientName = (name: string) =>
  smallFirst.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : name;
