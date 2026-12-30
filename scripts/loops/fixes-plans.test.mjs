// The five fix-topic plans and their shared rules exist, and each plan's Status table parses
// (all rows, or what `risa status-trim` left; the moved rows' tables in its history parse too).
// A plan kept outside this repository (the private planning store) is skipped.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextSlice } from "../project/status-trim.mjs";

const plans = new URL("../../plans/", import.meta.url).pathname;
const CATEGORIES = ["ui", "tooling", "perf", "bug", "nit"];
const noPlan = (cat) => !existsSync(`${plans}fixes-${cat}-plan.md`);

/** Each table's rows (cells) in the text, one array per table. */
const tables = (text) => {
  const out = [];
  let cur = null;
  for (const l of text.split("\n")) {
    if (!l.startsWith("|")) {
      cur = null;
      continue;
    }
    if (!cur) out.push((cur = []));
    cur.push(
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    );
  }
  return out;
};
/** An orchestrator's table and a builder's; a history that saw both holds both. */
const HEADERS = [
  ["Slice", "Item", "State", "Merge"],
  ["Part", "Title", "Wave", "State", "Merge"],
];

describe("fix topics", () => {
  it("has a rules file naming the category rule and its tie-break", () => {
    const rules = readFileSync(`${plans}fixes-rules.md`, "utf8");
    expect(rules).toContain("bug`, `perf`, `ui`, `tooling`, `nit`");
    expect(rules).toContain("One slice and one backlog item per fix.");
  });

  it.for(CATEGORIES)("fixes-%s has a plan with a parsing Status table", (cat, { skip }) => {
    skip(noPlan(cat), "the plan is kept outside this repository");
    const text = readFileSync(`${plans}fixes-${cat}-plan.md`, "utf8");
    expect(text).toContain("[`plans/fixes-rules.md`](fixes-rules.md)");
    expect(text).toContain(`Topic \`fixes-${cat}\``);
    const status = text.split(/^## Status$/m)[1];
    expect(status).toBeDefined();
    const [rows] = tables(status);
    expect(HEADERS).toContainEqual(rows[0]);
    expect(rows[1].every((c) => /^-+$/.test(c))).toBe(true);
    expect(rows[1]).toHaveLength(rows[0].length);
  });

  it.each(CATEGORIES)(
    "fixes-%s's history, if any, holds only slice and part tables of the same columns",
    (cat) => {
      const file = `${plans}fixes-${cat}-history.md`;
      if (!existsSync(file)) return;
      const found = tables(readFileSync(file, "utf8"));
      expect(found.length).toBeGreaterThan(0);
      for (const rows of found) {
        expect(HEADERS).toContainEqual(rows[0]);
        expect(rows[1].every((c) => /^-+$/.test(c))).toBe(true);
        for (const row of rows.slice(2)) expect(row[0]).toMatch(/^\d+$/);
      }
    },
  );

  it.for(CATEGORIES)(
    "fixes-%s's next number is past every slice and part in the plan and its history",
    (cat, { skip }) => {
      skip(noPlan(cat), "the plan is kept outside this repository");
      const text = readFileSync(`${plans}fixes-${cat}-plan.md`, "utf8");
      const file = `${plans}fixes-${cat}-history.md`;
      const history = existsSync(file) ? readFileSync(file, "utf8") : "";
      const next = nextSlice(text, history);
      const seen = [
        ...`${text}\n${history}`.matchAll(/^(?:#{2,4} (?:Slice|Part) (\d+)\b|\| (\d+) +\|)/gm),
      ].map((m) => Number(m[1] ?? m[2]));
      expect(seen.every((n) => n < next)).toBe(true);
    },
  );
});
