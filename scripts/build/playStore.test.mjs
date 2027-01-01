import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// ops/play-store.md, the words for Google Play: each block a limit applies to is within it, and the sentences
// Google wants of a health app are there.

const store = readFileSync(new URL("../../ops/play-store.md", import.meta.url), "utf8");

/** Google's limits in characters, read 2026-12-31. */
const LIMITS = { "App name": 30, "Short description": 80, "Full description": 4000 };

const block = (field) => {
  const heading = `### ${field} (${LIMITS[field]} characters)\n`;
  const from = store.indexOf(heading);
  expect(from, `the heading "${heading.trim()}"`).toBeGreaterThan(-1);
  const section = store.slice(from + heading.length).split(/^#{2,3} /m)[0];
  return /```text\n([\s\S]*?)\n```/.exec(section)?.[1] ?? "";
};

it.each(Object.entries(LIMITS))("%s is within Google's %i characters", (field, most) => {
  const size = [...block(field)].length;
  expect(size).toBeGreaterThan(1);
  expect(size).toBeLessThanOrEqual(most);
});

it("says what Google wants of a health app that is no medical device, in its words", () => {
  const said = block("Full description");
  expect(said).toContain(
    "not a medical device and does not diagnose, treat, cure, or prevent any medical condition",
  );
  expect(said).toContain("consult a healthcare professional for medical advice, diagnosis, or treatment");
});

it("promises no reading of a health device's screen, which only the iPhone app does", () => {
  expect(store.match(/```text\n[\s\S]*?\n```/g).join("\n")).not.toMatch(/iphone|apple|cuff|oximeter|thermometer/i);
});
