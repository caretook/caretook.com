// The ceiling of ONE question a page: "These lines aren't part of a medicine. Does any of them stop or change
// one?" / "No, tick them". For each made-up page: what a "No, tick them" would tick, by kind of row, and the
// lines the person would have seen. Two reaches: U = lines nothing read (unread, aside, heading); S = those and
// the lines the rules took as a word of state. A row held for the order of directions has no line and stays held.
// Run: VITEST_SCRATCH=1 SETS=meds8,... BLIND=<folder of sets> OUT=<file> vitest run --project scratch <this file>
import { genericOfDrug, level, matchDrug, medicationListTarget, nearDrug, nearestDrugs, scanTokens } from "@caretook/data/domain";
import { CORPUS, FRESH, HELDOUT } from "@caretook/data/scan-corpus";
import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { reviewRows } from "~/lib/scan/reviewRows";
import { listedNames, nameLists } from "./drugNames";
import { fitListed, sameMedication } from "./scannedMedications";

const { names } = nameLists(listedNames(readFileSync(new URL("./data/drugNames.txt", import.meta.url), "utf8")));
const lists = {
  matchName: (text: string) => matchDrug(text, names),
  nearestNames: (text: string) => nearestDrugs(text, names),
  nearName: (text: string) => nearDrug(text, names),
  genericOf: (name: string) => genericOfDrug(name, names),
};
const target = medicationListTarget({ ...lists, ...(process.env.ASK === "1" && { ask: true as const }), passes: [], now: () => new Date("2026-12-23T18:00:00Z") });
const rules = { name: "name", isHere: () => false, same: sameMedication } as any;
const said = (t?: string) => scanTokens(t ?? "").join(" ");
const tight = (t?: string) => said(t).replace(/\s+/g, "");
const either = (t: string) => { const o = t.split("||"); return o.length > 1 ? [...o, o.join(" "), [...o].reverse().join(" ")] : o; };
const REACH = process.env.ASK === "1" ? ({ U: ["ask"], S: ["ask"] } as const) : ({ U: ["unread", "aside", "heading"], S: ["unread", "aside", "heading", "state"] } as const);
/** The rows as a "No, tick them" leaves them: the lines of these kinds hold nobody any more. */
const answered = (read: readonly any[], kinds: readonly string[]) =>
  read.map((f) => {
    if (!f.why || !kinds.includes(f.why.kind) || f.why.order) return f;
    const { why: _why, ...rest } = f;
    return f.doubt === "page" ? { ...rest, doubt: undefined } : rest;
  });
it("one question", { timeout: 3_000_000 }, async () => {
  const pages: { set: string; p: any; change: any }[] = [];
  if (!process.env.ONLY_SETS) for (const p of [...CORPUS, ...HELDOUT, ...FRESH]) pages.push({ set: "corpus", p, change: undefined });
  for (const set of (process.env.SETS ?? "").split(",").filter(Boolean)) {
    const mod = await import(/* @vite-ignore */ `${process.env.BLIND}/${set}/unseen.frozen.mts`);
    for (const p of mod.UNSEEN) pages.push({ set, p, change: (mod.CHANGE ?? {})[p.id] });
  }
  const lines: string[] = [];
  for (const { set, p, change } of pages) {
    const read = fitListed(target.readRows({ lines: level(p.lines), barcodes: [] }));
    const opened = reviewRows(read, rules);
    const after = Object.fromEntries(Object.entries(REACH).map(([k, kinds]) => [k, reviewRows(answered(read, kinds), rules)])) as any;
    const shown = (kinds: readonly string[]) => [...new Set(read.flatMap((f: any) => (f.why && kinds.includes(f.why.kind) && !f.why.order ? f.why.lines : [])))];
    const left = read.map((f: any, i: number) => ({ f, v: f.reading.values as any, open: opened[i]!.ticked, U: after.U[i]!.ticked, S: after.S[i]!.ticked }));
    const touched = new Set((change?.touches ?? []).map((n: string) => said(n)));
    const out = (kind: string, name: string, x: any) =>
      lines.push([set, p.id, name, kind, x.open ? "open" : x.U ? "U" : x.S ? "S" : "held", x.f.doubt ?? "", x.f.why?.kind ?? "", x.f.why?.order ? "order" : "", JSON.stringify(shown(REACH.U)), JSON.stringify(shown(REACH.S)), x.f.source.replace(/\n/g, " / "), JSON.stringify(x.v)].join("\t"));
    for (const row of p.rows) {
      const n = row.name.split("|").map((x: string) => said(x.replace(/^\?/, "")));
      const i = left.findIndex((x) => n.some((one: string) => one === said(x.v.name) || one === said(x.v.nameRead)));
      if (i < 0) { lines.push([set, p.id, row.name, row.stopped ? "stopped" : "right", "missed", "", "", "", "[]", "[]", "", "{}"].join("\t")); continue; }
      const [x] = left.splice(i, 1);
      const v = x!.v;
      const ok =
        row.name.split("|").some((o: string) => (o.startsWith("?") ? !v.name && said(v.nameRead) === said(o.slice(1)) : said(v.name) === said(o) || (!v.name && said(v.nameRead) === said(o)))) &&
        (row.strength === "*" ? !!v.strength : row.strength.split("|").some((o: string) => tight(v.strength) === tight(o))) &&
        either(row.directions).some((o: string) => said(v.directions) === said(o)) &&
        (x!.f.doubt === "stopped") === !!row.stopped;
      out(row.stopped ? "stopped" : touched.has(said(row.name.split("|")[0])) ? "touched" : ok ? "right" : "wrong", row.name, x);
    }
    for (const x of left) out("invented", x.v.name ?? x.v.nameRead ?? "", x);
  }
  writeFileSync(process.env.OUT!, `PAGES ${pages.length}\n` + lines.join("\n") + "\n");
});
