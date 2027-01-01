// A slow first sync's numbers, in staging only, its web app and phone apps (B-3187): the words of
// the one line `shell/FirstSyncNumbers` shows at the bottom of the loading
// screen, for a screenshot that narrows down why it stalls. Temporary: it goes
// once the cause is found. Times, counts and states only, never an id or what a
// piece holds; they stay on the screen, never stored or sent.

import type { StreamFigures } from "./streamRecord";

/** How long after the page opened the line shows: before the first reconnect (`FIRST_SYNC_RECONNECT_AFTER_MS`). */
export const NUMBERS_AFTER_MS = 8_000;

/** Does this build show the line? Staging's only, web and native; never production's. */
export const showsFirstSyncNumbers = (appEnv: string | undefined): boolean => appEnv?.trim() === "staging";

/** The one read out to the local database at a time. Times are the wall clock's (`Date.now()`). */
export type DatabaseAnswer =
  | { state: "closed" | "unasked" | "failed" }
  | { state: "asked"; at: number }
  | { state: "answered"; tookMs: number };

export type FirstSyncFacts = {
  /** How long the page has been open. */
  openMs: number;
  reload: boolean;
  stream: Readonly<StreamFigures>;
  /** PowerSync's own status (null: no database open to ask). */
  connected: boolean | null;
  /** When the reconnect under way began (null: none is). One that goes on is held up on the device, or waits for the service or another page. */
  reconnectingSince: number | null;
  /** PowerSync's count of the download's operations (null: it gives none). */
  operations: { downloaded: number; total: number } | null;
  database: DatabaseAnswer;
};

const seconds = (ms: number) => `${Math.max(0, Math.round(ms / 1000))} s`;

const databaseWords = (now: number, database: DatabaseAnswer) => {
  switch (database.state) {
    case "closed":
      return "not open";
    case "unasked":
      return "not asked yet";
    case "failed":
      return "failed";
    case "asked":
      return `no answer for ${seconds(now - database.at)}`;
    case "answered":
      return `answers in ${Math.round(database.tookMs)} ms`;
  }
};

/** The line's text at `now` (`Date.now()`). */
export const firstSyncLine = (now: number, facts: FirstSyncFacts): string => {
  const { stream, operations } = facts;
  // No wait: the last piece is still being saved, or no stream is open.
  const wait =
    stream.readingSince === null ? "not waiting for one" : `waiting ${seconds(now - stream.readingSince)}`;
  return [
    `Open ${seconds(facts.openMs)}${facts.reload ? " (a reload)" : ""}`,
    `${stream.pieces} pieces, ${wait}`,
    facts.connected === null ? "sync not started" : facts.connected ? "connected" : "not connected",
    ...(facts.reconnectingSince === null
      ? []
      : [`reconnecting for ${seconds(now - facts.reconnectingSince)}`]),
    operations ? `${operations.downloaded} of ${operations.total} operations` : "no operation count",
    `database ${databaseWords(now, facts.database)}`,
  ].join(" · ");
};
