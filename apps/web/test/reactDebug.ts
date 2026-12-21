// What React's development build does for its devtools alone, off: nothing here reads it, and it was about a
// tenth of the component tests' time. Its warnings still come. test/setup.ts imports this first: react-dom
// looks for `console.timeStamp` once, as it loads.

import * as React from "react";

// Every render's place in the performance panel, for which each component's props are compared.
(console as { timeStamp?: unknown }).timeStamp = undefined;

const INTERNALS = "__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE";
const COUNT = "recentlyCreatedOwnerStacks";

/**
 * Keep React from capturing a stack trace and a console task for every element it creates (a warning's
 * "created by" lines). Past 10,000 elements in a second React itself gives each one a shared stand-in,
 * counting from 0 again every second: here the count always reads as past it. False (and nothing changed)
 * when this React has no such count.
 */
export const skipOwnerStacks = (): boolean => {
  const internals = (React as unknown as Record<string, Record<string, unknown> | undefined>)[INTERNALS];
  if (typeof internals?.[COUNT] !== "number") return false;
  Object.defineProperty(internals, COUNT, { configurable: true, get: () => Infinity, set: () => undefined });
  return true;
};
