// React's development build captures a stack trace and a console task for every element it creates, for the
// "created by" lines of its warnings and its devtools. Nothing here reads them, and they were about a tenth of
// the component tests' time. Past 10,000 elements in a second React itself stops and gives each element one
// shared stand-in, counting from 0 again every second: here the count always reads as past it. Its warnings
// still come, without those lines.

import * as React from "react";

const INTERNALS = "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE";
const COUNT = "recentlyCreatedOwnerStacks";

/** Keep React on its shared stand-in. False (and nothing changed) when this React has no such count. */
export const skipOwnerStacks = (): boolean => {
  const internals = (React as unknown as Record<string, Record<string, unknown> | undefined>)[INTERNALS];
  if (typeof internals?.[COUNT] !== "number") return false;
  Object.defineProperty(internals, COUNT, { configurable: true, get: () => Infinity, set: () => undefined });
  return true;
};
