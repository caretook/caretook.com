// Files on their way from a form to its route's action, which outlives the
// form: the sheet may close while the save is still writing. They go by key,
// not in the post: React Router posts a form as text, and as multipart the
// action gets copies, with a note's line ends and a name's quotes changed.

const handedOver = new Map<string, File[]>();

/** Keep `files` for the action; the key for the form to post ("" for none). */
export const handOverFiles = (files: File[]) => {
  if (!files.length) return "";
  const key = crypto.randomUUID();
  handedOver.set(key, files);
  return key;
};

/** The files posted under `key`, once. */
export const takeFiles = (key: string) => {
  const files = handedOver.get(key) ?? [];
  handedOver.delete(key);
  return files;
};
