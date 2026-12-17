import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { FAST } from "./motion";

/** The `--motion…` lengths a stylesheet sets, in ms. */
const lengths = (css: string) =>
  Object.fromEntries(
    [...css.matchAll(/(--motion[a-z-]*): (\d+)ms/g)].map(([, name, ms]) => [name, Number(ms)]),
  );

// A length left out runs at its real time in every component test that closes a
// sheet: `--motion-exit` did for two days, a minute or more of the tier (B-2574).
test("component tests run every motion length app.css names at a tenth", () => {
  const real = lengths(readFileSync(new URL("../app/app.css", import.meta.url), "utf8"));
  expect(Object.keys(real)).toContain("--motion");
  expect(lengths(FAST)).toEqual(
    Object.fromEntries(Object.entries(real).map(([name, ms]) => [name, ms / 10])),
  );
});
