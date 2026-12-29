/** A chemist's prefix ("dl-alpha tocopherol", "n-acetyl cysteine") or a small letter before a capital ("pH"): as it is. */
const OWN_CASE = /^(?:(?:dl|[dln])-|\p{Ll}\p{Lu})/u;

/** An ingredient's name as it is shown, everywhere: with a capital first, the rest as it is stored. Never on what is being typed. */
export const shownIngredientName = (name: string) =>
  OWN_CASE.test(name) ? name : name.charAt(0).toUpperCase() + name.slice(1);
