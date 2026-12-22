import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The horizon's two files (B-3271) are one drawing in two sets of colours, dark with mist added.

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
const shapes = (svg: string) =>
  svg
    .replace(/<!--.*?-->/gs, "")
    // Dark's valley mist, which light has in its ridges' own colours.
    .replace(/<radialGradient id="valley">.*?<\/g>\n/s, "")
    .replace(/(fill|stop-color)="#\w+"|stop-opacity="[\d.]+"/g, "");

describe("the horizon", () => {
  const light = read("./blue-ridge.svg");
  const dark = read("./blue-ridge-dark.svg");

  it("has the same shapes light and dark, in different colours, but for the mist", () => {
    expect(shapes(dark)).toBe(shapes(light));
    expect(dark).not.toBe(light);
  });

  it("is too big for Vite to put in the stylesheet, which would load both themes' on every page", () => {
    for (const svg of [light, dark]) expect(Buffer.byteLength(svg)).toBeGreaterThan(4096);
  });
});
