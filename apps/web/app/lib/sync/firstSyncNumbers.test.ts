import type { FirstSyncFacts } from "./firstSyncNumbers";

import { describe, expect, it } from "vitest";
import { firstSyncLine, NUMBERS_AFTER_MS, showsFirstSyncNumbers } from "./firstSyncNumbers";
import { FIRST_SYNC_RECONNECT_AFTER_MS } from "./firstSyncRecovery";

const NOW = 1_800_000_000_000;
const line = (facts: Partial<FirstSyncFacts> = {}) =>
  firstSyncLine(NOW, {
    openMs: 12_400,
    reload: false,
    stream: { pieces: 14, readingSince: NOW - 9_000 },
    connected: true,
    operations: { downloaded: 980, total: 1000 },
    database: { state: "answered", tookMs: 3.6 },
    ...facts,
  });

describe("firstSyncLine", () => {
  it("says a stream has gone quiet, and since when", () => {
    expect(line()).toBe(
      "Open 12 s · 14 pieces, waiting 9 s · connected · 980 of 1000 operations · database answers in 4 ms",
    );
  });

  it("says a piece is still being saved, and a page that reloaded", () => {
    expect(line({ stream: { pieces: 14, readingSince: null }, reload: true })).toMatch(
      /^Open 12 s \(a reload\) · 14 pieces, not waiting for one · /,
    );
  });

  it("says the connection is lost, or never began", () => {
    expect(line({ connected: false })).toContain(" · not connected · ");
    expect(line({ connected: null, operations: null, database: { state: "closed" } })).toMatch(
      / · sync not started · no operation count · database not open$/,
    );
  });

  it("says the database doesn't answer, and for how long", () => {
    expect(line({ database: { state: "asked", at: NOW - 7_000 } })).toMatch(/database no answer for 7 s$/);
    expect(line({ database: { state: "failed" } })).toMatch(/database failed$/);
    expect(line({ database: { state: "unasked" } })).toMatch(/database not asked yet$/);
  });
});

describe("showsFirstSyncNumbers", () => {
  it("is a native staging build's alone", () => {
    expect(showsFirstSyncNumbers("native", "staging")).toBe(true);
    for (const [target, env] of [
      ["web", "staging"],
      [undefined, "staging"],
      ["native", "production"],
      ["native", undefined],
    ] as const)
      expect(showsFirstSyncNumbers(target, env), `${target} ${env}`).toBe(false);
  });

  it("shows before the first reconnect changes what it says", () => {
    expect(NUMBERS_AFTER_MS).toBeLessThan(FIRST_SYNC_RECONNECT_AFTER_MS);
  });
});
