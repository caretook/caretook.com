// A slow first sync's timings, on staging only (B-2849): what the sync stream
// brought and when, and the words of the line that shows it at the bottom of
// the loading screen (`brand/FirstSyncTimings`). Temporary: B-2955 takes it
// out. Times, counts, sizes and states only, never what a piece holds; they
// stay in memory and on the screen, never stored or sent.
//
// It imports nothing from ./index, so the start-up screen can ask `showsTimings`.

import type { StreamFigures } from "./streamRecord";

/** Does this build show the timings? Staging's only. */
export const showsTimings = (appEnv: string | undefined): boolean => appEnv?.trim() === "staging";

/** The one question out to the local database at a time: how many changes wait to upload. */
export type DatabaseAnswer =
  | { state: "closed" | "unasked" | "failed" }
  | { state: "asked"; at: number }
  | { state: "answered"; tookMs: number; waiting: number };

/** `failed`: the browser refused to say. */
export type WorkerState = "none" | "installing" | "waiting" | "active" | "failed";

/** A registration's state; one installing (its files downloading) counts before the one it replaces. */
export const workerState = (
  registration: Partial<Record<"installing" | "waiting" | "active", unknown>> | undefined,
): WorkerState =>
  registration?.installing
    ? "installing"
    : registration?.waiting
      ? "waiting"
      : registration?.active
        ? "active"
        : "none";

export type TimingFacts = {
  /** Whether this page load is a reload. */
  reload: boolean;
  stream: Readonly<StreamFigures>;
  /** PowerSync's own status (null: no database open to ask). */
  connected: boolean | null;
  database: DatabaseAnswer;
  /** Null until the browser has said. */
  worker: WorkerState | null;
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const streamWords = (now: number, { openedAt, answered, latestAt, pieces, bytes }: StreamFigures) => {
  if (openedAt === null) return "none seen";
  const latest = latestAt === null ? "no data yet" : `latest data ${seconds(now - latestAt)} ago`;
  const opened = `opened ${seconds(now - openedAt)} ago${answered ? "" : ", not answered yet"}`;
  return `${latest}, ${pieces} pieces, ${bytes} bytes, ${opened}`;
};

const databaseWords = (now: number, database: DatabaseAnswer) => {
  switch (database.state) {
    case "closed":
      return "not open yet";
    case "unasked":
      return "open, not asked yet";
    case "failed":
      return "couldn't answer";
    case "asked":
      return `no answer for ${seconds(now - database.at)}`;
    case "answered":
      return `answered in ${Math.round(database.tookMs)} ms, ${database.waiting} changes waiting`;
  }
};

const workerWords = (worker: WorkerState | null) =>
  worker === null ? "not known yet" : worker === "failed" ? "couldn't be read" : worker;

/** The line's text at `now` (`performance.now()`, so since the page opened). */
export const timingsLine = (now: number, facts: TimingFacts): string =>
  [
    `Page: open ${seconds(now)}${facts.reload ? " (a reload)" : ""}`,
    `Stream: ${streamWords(now, facts.stream)}`,
    `Sync: ${facts.connected === null ? "not started" : facts.connected ? "connected" : "not connected"}`,
    `Database: ${databaseWords(now, facts.database)}`,
    `Service worker: ${workerWords(facts.worker)}`,
  ].join(" · ");
