import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The horizon (B-3271) is one file with both themes in it: app.css asks for the night with `#dark` (B-3431).

describe("the horizon", () => {
  const svg = readFileSync(new URL("./blue-ridge.svg", import.meta.url), "utf8");

  it("has the night app.css asks for: without it, dark would quietly show the daylight drawing", () => {
    expect(svg).toContain('id="dark"');
    expect(svg).toMatch(/#dark:target ~ [^{]+\{/);
  });

  it("has a size of its own, so a background as wide as the page keeps its shape", () => {
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 1440 176" width="1440" height="176"/);
  });

  it("is too big for Vite to put in the stylesheet, which every page loads", () => {
    expect(Buffer.byteLength(svg)).toBeGreaterThan(4096);
  });
});
