import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { LOWER, pseudoString, UPPER } from "./pseudoText";

const WEB = join(import.meta.dirname, "..");

describe("the pseudo-language", () => {
  it("changes every ASCII letter to one of its own", () => {
    for (const letters of [LOWER, UPPER]) {
      const chars = [...letters];
      expect(chars).toHaveLength(26);
      expect(new Set(chars).size).toBe(26);
      expect([...letters].every((c) => c.charCodeAt(0) > 127)).toBe(true);
    }
  });

  it("keeps values, nesting and markup tags, accents the rest and adds a third", () => {
    const english = "Hi {{name}}, see <help>the guide</help> or $t(common:actions.save)";
    const pseudo = pseudoString(english);
    expect(pseudo).toContain("{{name}}");
    expect(pseudo).toContain("<help>");
    expect(pseudo).toContain("</help>");
    expect(pseudo).toContain("$t(common:actions.save)");
    const rest = pseudo.replace(/\{\{name\}\}|<\/?help>|\$t\([^)]*\)/g, "");
    expect(rest).not.toMatch(/[a-z]/i);
    const letters = "Hiseetheguideor".length;
    expect(pseudo.length).toBeGreaterThanOrEqual(english.length + letters / 3);
    expect(pseudoString(" · ")).toBe(" · ");
  });

  // It is never shipped: nothing outside the test folder imports it, so no build reaches it.
  it("is imported from the test folder only", () => {
    const outside = (dir: string) =>
      (readdirSync(dir, { recursive: true }) as string[])
        .filter((file) => /\.(ts|tsx|mts|mjs)$/.test(file))
        .map((file) => join(dir, file))
        .filter((file) => /pseudo(Text|Language)["']/.test(readFileSync(file, "utf8")));
    const packages = join(WEB, "..", "..", "packages");
    const importers = [join(WEB, "app"), ...readdirSync(packages).map((name) => join(packages, name, "src"))]
      .flatMap((dir) => outside(dir))
      .map((file) => relative(WEB, file));
    expect(importers).toEqual([]);
  });
});
