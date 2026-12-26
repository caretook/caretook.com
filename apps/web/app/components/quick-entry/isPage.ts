/** Text pasted as a thing of its own (a list, a page), not a line being typed: words on two lines or more. */
export const isPage = (text: string) =>
  text.split("\n").filter((line) => /[\p{L}\p{N}]/u.test(line)).length > 1;
