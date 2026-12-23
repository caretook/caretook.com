/** Titles that say nothing alone. */
const TITLE = /^(dra?|mrs?|ms|miss|sra?|srta|prof|rev|aunt|uncle|t[ií][ao])\.?$/i;

/** What to call someone in a few letters: their first name, or the whole name when it starts with a title ("Dr. Mira Lark"). */
export const firstNameOf = (name: string) => {
  const [first = ""] = name.trim().split(/\s+/);
  return TITLE.test(first) ? name.trim() : first;
};
