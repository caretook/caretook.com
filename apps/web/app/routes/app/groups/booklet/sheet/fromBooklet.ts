// What the booklet's link to the choosing page carries: the booklet's own history state, for its way out, and that it
// is the page before, so that Back steps to it as it was left.

const KEY = "sheetFromBooklet";

export const sheetFromBooklet = (state: unknown) => ({
  ...(typeof state === "object" && state !== null ? state : {}),
  [KEY]: true,
});

export const cameFromBooklet = (state: unknown) =>
  typeof state === "object" && state !== null && KEY in state;
