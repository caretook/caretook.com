// Trims of a chosen set of characters, in one pass from the end being trimmed:
// a pattern like /[.!?]+$/ rereads a run inside the text from each of its
// characters. `chars` are single UTF-16 units. Pure and client-safe.

/** `text` without the run of `chars` it opens with. */
export const trimStartChars = (text: string, chars: string): string => {
  let start = 0;
  while (start < text.length && chars.includes(text.charAt(start))) start++;
  return text.slice(start);
};

/** `text` without the run of `chars` it closes with. */
export const trimEndChars = (text: string, chars: string): string => {
  let end = text.length;
  while (end > 0 && chars.includes(text.charAt(end - 1))) end--;
  return text.slice(0, end);
};
