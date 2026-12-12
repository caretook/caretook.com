// Files on their way from a form to its route's action, which outlives the
// form: the sheet may close while the save is still writing. They go by key,
// not in the post: React Router posts a form as text, and as multipart the
// action gets copies, with a note's line ends and a name's quotes changed.

const handedOver = new Map<string, File[]>();

/**
 * Keep `files` for the action under the form's own `key`; what the form posts ("" for none).
 * One submit reads the form twice (React Router, then React), so a key per read would leave the
 * second's files here for good; a form keeps one key for all its submits instead.
 */
export const handOverFiles = (key: string, files: File[]) => {
  if (!files.length) return "";
  handedOver.set(key, files);
  return key;
};

/** The files posted under `key`, once. */
export const takeFiles = (key: string) => {
  const files = handedOver.get(key);
  handedOver.delete(key);
  // Without the value: a form read without its hand-over posts the files' names.
  if (key && !files) console.error("Picked files: none were handed over under the posted key");
  return files ?? [];
};
