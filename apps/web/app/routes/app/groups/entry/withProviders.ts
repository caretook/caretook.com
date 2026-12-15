// Adding a provider by a typed name, its pure part. No React or database;
// unit-tested in web:unit (so imports stay relative).

/**
 * Whether to offer "Add "<text>" as a provider": there's text, and no
 * provider in the group (linked or not, not deleted) already has that name.
 */
export const canAddNamed = (
  providers: readonly { name: string; deletedAt: string | null }[],
  text: string,
) => {
  const name = text.trim().toLocaleLowerCase();
  if (!name) return false;
  return !providers.some((p) => !p.deletedAt && p.name.trim().toLocaleLowerCase() === name);
};
