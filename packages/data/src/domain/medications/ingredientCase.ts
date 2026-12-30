/**
 * A chemist's prefix ("dl-alpha tocopherol", "n-acetyl cysteine") or a small letter before a capital ("pH"): as it
 * is. A pattern that Postgres reads the same way, for the server's search (`searchService.ts`).
 */
export const OWN_CASE = "^(?:(?:dl|[dln])-|[a-z][A-Z])";
const ownCase = new RegExp(OWN_CASE);

/** An ingredient's name as it is shown, everywhere: with a capital first, the rest as it is stored. Never on what is being typed. */
export const shownIngredientName = (name: string) =>
  ownCase.test(name) ? name : name.charAt(0).toUpperCase() + name.slice(1);
