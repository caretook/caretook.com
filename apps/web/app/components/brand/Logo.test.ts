import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MARK_CHECK, MARK_HEART } from "./LogoMark";
import { BRAND } from "./name";

// public/logo.svg is the header logo drawn by hand for use off the site (Stripe, press):
// a change to the mark or the words here must reach it too.
const svg = readFileSync(new URL("../../../public/logo.svg", import.meta.url), "utf8");

describe("public/logo.svg", () => {
  it("draws the site's mark: its heart and its check", () => {
    expect(svg).toContain(`d="${MARK_HEART}"`);
    expect(svg).toContain(`d="${MARK_CHECK}"`);
  });

  it("writes the name and the tagline", () => {
    expect(svg).toContain(`>${BRAND.name}</text>`);
    expect(svg).toContain(`>${BRAND.tagline}</text>`);
  });
});
