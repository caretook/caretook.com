import { expect, test } from "vitest";
import { MOST_THREADS, threadsFor } from "./threads";

// On made-up machines: ten cores at a range of loads.

test("a run takes every thread up to a load of the cores, fewer past it, and always one", () => {
  expect([0, 10, 12, 15, 20, 49].map((load) => threadsFor(10, load))).toEqual([
    MOST_THREADS,
    MOST_THREADS,
    3,
    2,
    1,
    1,
  ]);
});
