/**
 * The names that get a capital: those starting with a plain small letter, "ñ" and "á" too. Not a chemist's prefix
 * ("dl-alpha tocopherol", "n-acetyl cysteine"), a small letter before a capital ("pH"), or a letter whose capital
 * is two letters or depends on the server ("ß"). The whole rule is in this pattern, which Postgres reads the same
 * way for the server's search (`shownNameSql`).
 */
export const SMALL_FIRST = "^(?!(?:dl|[dln])-|[a-z][A-Z])[a-zà-öø-ÿ]";
const smallFirst = new RegExp(SMALL_FIRST);

/** An ingredient's name as it is shown, everywhere: with a capital first, the rest as it is stored. Never on what is being typed. */
export const shownIngredientName = (name: string) =>
  smallFirst.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : name;
