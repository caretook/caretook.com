import { describe, expect, it } from "vitest";

import { showsTimings, timingsLine, workerState, type TimingFacts } from "./firstSyncTimings";
import { streamFigures } from "./streamRecord";

describe("showsTimings", () => {
  it("is for staging only", () => {
    expect(["staging", "production", "demo", "", undefined].filter(showsTimings)).toEqual(["staging"]);
  });
});

describe("timingsLine", () => {
  const facts: TimingFacts = {
    reload: false,
    stream: streamFigures({}),
    connected: null,
    database: { state: "closed" },
    worker: null,
  };

  it("says what isn't there: no stream seen, no database open", () => {
    const line = timingsLine(12_000, facts);
    expect(line).toContain("Stream: none seen");
    expect(line).toContain("Database: not open yet");
  });

  it("gives times as ages, and how long a question has gone unanswered", () => {
    const line = timingsLine(30_000, {
      ...facts,
      reload: true,
      connected: true,
      stream: {
        openedAt: 5_000,
        answered: true,
        latestAt: 18_000,
        pieces: 7,
        bytes: 2048,
        readingSince: null,
      },
      database: { state: "asked", at: 10_500 },
    });
    for (const part of ["30.0 s", "reload", "12.0 s ago", "7 pieces", "2048 bytes", "25.0 s ago", "19.5 s"])
      expect(line).toContain(part);
  });

  it("gives an answer's time and count", () => {
    const line = timingsLine(12_000, { ...facts, database: { state: "answered", tookMs: 41.6, waiting: 3 } });
    expect(line).toContain("42 ms");
    expect(line).toContain("3 changes waiting");
  });

  it("names the service worker's state, one installing before the one it replaces", () => {
    const states = [undefined, { active: {}, installing: {} }, { active: {}, waiting: {} }, { active: {} }];
    expect(states.map(workerState)).toEqual(["none", "installing", "waiting", "active"]);
    for (const worker of states.map(workerState))
      expect(timingsLine(12_000, { ...facts, worker })).toContain(`Service worker: ${worker}`);
  });

  it("tells a service worker that couldn't be read from one not known yet", () => {
    expect(timingsLine(12_000, { ...facts, worker: "failed" })).toContain("Service worker: couldn't be read");
    expect(timingsLine(12_000, facts)).toContain("Service worker: not known yet");
  });
});
