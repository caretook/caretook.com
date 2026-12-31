import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PRIVACY_FILE, privacyAnswers, privacyFile, STORE_FILE } from "./app-privacy.mjs";

// ops/app-store.md, the words and answers for Apple's forms: each block a limit
// applies to is within it, and the app's own privacy file says what the table says.

const store = readFileSync(STORE_FILE, "utf8");
const plist = readFileSync(PRIVACY_FILE, "utf8");

const UNITS = {
  characters: (text) => [...text].length,
  bytes: (text) => Buffer.byteLength(text, "utf8"),
};
/** Apple's limits, read 2026-12-30. */
const LIMITS = {
  Name: "30 characters",
  Subtitle: "30 characters",
  "Promotional text": "170 characters",
  Description: "4000 characters",
  Keywords: "100 bytes",
  "Review notes": "4000 bytes",
};

const block = (field, limit) => {
  const heading = `### ${field} (${limit})\n`;
  const from = store.indexOf(heading);
  expect(from, `the heading "${heading.trim()}"`).toBeGreaterThan(-1);
  const section = store.slice(from + heading.length).split(/^#{2,3} /m)[0];
  return /```text\n([\s\S]*?)\n```/.exec(section)?.[1] ?? "";
};

describe("the App Store words", () => {
  it.each(Object.entries(LIMITS))("%s is within Apple's %s", (field, limit) => {
    const [most, unit] = limit.split(" ");
    const size = UNITS[unit](block(field, limit));
    expect(size).toBeGreaterThan(1);
    expect(size).toBeLessThanOrEqual(Number(most));
  });

  it("has keywords Apple takes: each over two characters, none twice or already in the name or subtitle", () => {
    const words = block("Keywords", LIMITS.Keywords).split(",");
    const shown = `${block("Name", LIMITS.Name)} ${block("Subtitle", LIMITS.Subtitle)}`.toLowerCase().split(" ");
    expect(words.filter((word) => word.length <= 2 || word !== word.trim() || shown.includes(word))).toEqual([]);
    expect(new Set(words).size).toBe(words.length);
  });
});

describe("what the store and its reviewer are told of printing", () => {
  it("is that the app prints, never that the website does it", () => {
    for (const field of ["Description", "Review notes"]) {
      const about = block(field, LIMITS[field])
        .split("\n")
        .filter((line) => /\bprint\b/i.test(line));
      expect(about, field).not.toEqual([]);
      expect(about.join("\n"), field).not.toContain("caretook.com");
    }
  });
});

describe("the privacy file", () => {
  it("says what the App Privacy table says (else: node scripts/build/app-privacy.mjs)", () => {
    expect(plist).toBe(privacyFile(plist, store));
  });

  it("differs once a row's answer changes", () => {
    const row = /^\| Phone Number .*$/m.exec(store)[0];
    const changed = store.replace(row, "| Phone Number | No | - | - | - | none |");
    expect(privacyFile(plist, changed)).not.toBe(plist);
  });

  it("refuses a table that leaves out one of Apple's types, or names a purpose Apple doesn't", () => {
    const row = /^\| Phone Number .*$/m.exec(store)[0];
    expect(() => privacyAnswers(store.replace(`${row}\n`, ""))).toThrow("one row for each");
    expect(() => privacyAnswers(store.replace(row, row.replace("App Functionality", "Fun")))).toThrow("Fun");
  });
});
