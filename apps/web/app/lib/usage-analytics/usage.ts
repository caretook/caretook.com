import type { UsageEvent, UsageEventName, UsageFields } from "@caretook/data/domain";

import { USAGE_BATCH_MAX, usageEventZSchema } from "@caretook/data/domain";
import { ORPCError } from "@orpc/client";
import { isFlagOn } from "../app-shell/flags";
import { pageVersion } from "../app-shell/reportDetails";
import { sessionEpoch } from "../auth/sessionEpoch";
import { withTimeout } from "../auth/sessionRules";
import { rpc } from "../core/rpc";
import { isNetworkError } from "~/lib/sync/networkError";

// The device's usage recorder: `track` adds an event to a per-user queue in
// localStorage and returns at once; the queue goes to the server in batches
// (`usage.record`), and what a send didn't deliver stays for the next one.
// Recording never blocks or fails what the person is doing: nothing here
// throws, and storage that is missing, full or malformed leaves a queue in
// memory. Nothing records while the `usageCounts` flag is off.

/** The most events kept on the device; past it the oldest go. */
export const USAGE_QUEUE_MAX = 200;
/** How often a non-empty queue is sent while online. */
export const USAGE_FLUSH_MS = 30_000;
/** The longest wait between sends while each one comes back to retry. */
export const USAGE_RETRY_MAX_MS = 5 * 60_000;
/** How long a send may go unanswered before it counts as a retry. */
const SEND_ANSWER_MS = 15_000;

const KEY_PREFIX = "caretook:usage-queue:";
export const usageQueueKey = (userId: string) => `${KEY_PREFIX}${userId}`;

/** What became of a batch: delivered, worth sending again later, or refused for good. */
export type SendOutcome = "sent" | "retry" | "drop";
export type UsageSend = (events: UsageEvent[]) => Promise<SendOutcome>;
type UsageStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type Recorder = {
  track: <N extends UsageEventName>(name: N, fields: UsageFields<N>, groupId?: string) => void;
  flush: () => Promise<void>;
  forget: () => void;
  /** How many events wait to be sent. */
  size: () => number;
  /**
   * Whether a timed send should go now: something waits and the wait after a
   * retry is over. It doubles from `USAGE_FLUSH_MS` with each retry in a row,
   * up to `USAGE_RETRY_MAX_MS`, and a send that gets through ends it.
   */
  due: () => boolean;
};

type Warn = (kind: string, message: string, error?: unknown) => void;

/**
 * A console trace for a failure recording swallows: once per kind for the
 * warner's life (a page load's recorder or sender), so a failing send every
 * `USAGE_FLUSH_MS` doesn't fill the console; a kind that must show each time
 * carries a count. Never field values or typed text.
 * `info` for what's expected (no connection), so it isn't a warning (B-2775).
 */
const warner = (level: "warn" | "info" = "warn"): Warn => {
  const warned = new Set<string>();
  return (kind, message, error) => {
    if (warned.has(kind)) return;
    warned.add(kind);
    console[level](`Usage counts (usage.ts): ${message}`, ...(error === undefined ? [] : [error]));
  };
};

/** A refusal's code and status, or what was thrown. */
const describeFailure = (e: unknown) =>
  e instanceof ORPCError ? `${String(e.code)} (${e.status})` : e instanceof Error ? e.name : typeof e;

const readQueue = (storage: UsageStorage | undefined, key: string, warn: Warn): UsageEvent[] => {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
    if (!Array.isArray(parsed)) {
      warn("read", `${key} isn't a list; starting with an empty queue`);
      return [];
    }
    const events = parsed.flatMap((event) => {
      const valid = usageEventZSchema.safeParse(event);
      return valid.success ? [valid.data] : [];
    });
    if (events.length < parsed.length)
      warn(
        "stored-invalid",
        `discarded ${parsed.length - events.length} stored event(s) in ${key} outside the catalog`,
      );
    return events;
  } catch (error) {
    // Unreadable or malformed: an empty queue.
    warn("read", `couldn't read ${key}; starting with an empty queue`, error);
    return [];
  }
};

export function createRecorder({
  userId,
  send,
  storage,
  now = () => new Date(),
  enabled,
  release = pageVersion,
}: {
  userId: string;
  send: UsageSend;
  storage: UsageStorage | undefined;
  now?: () => Date;
  enabled: () => boolean;
  release?: () => string;
}): Recorder {
  const key = usageQueueKey(userId);
  const warn = warner();
  let queue = readQueue(storage, key, warn);
  let sending: Promise<void> | null = null;
  // Ids this recorder sent or dropped, so a write doesn't take them back from storage.
  const done = new Set<string>();
  // The wait after the last retry (0: none in a row), from when that send began.
  let retryGap = 0;
  let retryFrom = 0;
  // Each drop is its own trace (a refused batch leaves the queue, so they can't repeat forever).
  let drops = 0;

  // Other tabs for the user share the key: a write keeps their stored, unsent
  // events (oldest first) along with this one's, so closing a tab loses none.
  // An event another tab already sent may be sent again; the server counts it once.
  const save = () => {
    try {
      const mine = new Set(queue.map((event) => event.id));
      const others = readQueue(storage, key, warn).filter(
        (event) => !mine.has(event.id) && !done.has(event.id),
      );
      queue = [...others, ...queue].slice(-USAGE_QUEUE_MAX);
      if (queue.length === 0) storage?.removeItem(key);
      else storage?.setItem(key, JSON.stringify(queue));
    } catch (error) {
      // Storage refusing or full: the queue stays in memory.
      warn("write", `couldn't write ${key}; the queue stays in memory`, error);
    }
  };

  const track: Recorder["track"] = (name, fields, groupId) => {
    try {
      if (!enabled()) return;
      const event = usageEventZSchema.safeParse({
        id: crypto.randomUUID(),
        name,
        at: now().toISOString(),
        ...(groupId === undefined ? {} : { groupId }),
        release: release(),
        fields,
      });
      // An event outside the catalog would get its whole batch refused: it is never queued.
      if (!event.success) {
        warn(`invalid:${name}`, `discarded a ${name} event outside the catalog`);
        return;
      }
      queue = [...queue, event.data].slice(-USAGE_QUEUE_MAX);
      save();
    } catch (error) {
      // Recording never fails the caller.
      warn("track", `couldn't record a ${name} event`, error);
    }
  };

  const sendAll = async () => {
    const began = now().getTime();
    while (queue.length > 0) {
      const batch = queue.slice(0, USAGE_BATCH_MAX);
      let outcome: SendOutcome;
      try {
        outcome = await send(batch);
      } catch (error) {
        warn("send-threw", "the send failed; the batch stays for the next one", error);
        outcome = "retry";
      }
      if (outcome === "retry") {
        retryGap = Math.min(retryGap === 0 ? USAGE_FLUSH_MS : retryGap * 2, USAGE_RETRY_MAX_MS);
        retryFrom = began;
        return;
      }
      retryGap = 0;
      if (outcome === "drop") {
        drops += 1;
        warn(`drop:${drops}`, `dropped ${batch.length} event(s) the server refused (drop ${drops})`);
      }
      for (const event of batch) done.add(event.id);
      queue = queue.filter((event) => !done.has(event.id));
      save();
    }
  };

  const flush = () => {
    sending ??= sendAll().finally(() => {
      sending = null;
    });
    return sending;
  };

  const forget = () => {
    queue = [];
    try {
      storage?.removeItem(key);
    } catch (error) {
      // Storage refusing: the stored queue may stay.
      warn("forget", `couldn't remove ${key}`, error);
    }
  };

  const due = () => queue.length > 0 && now().getTime() >= retryFrom + retryGap;

  return { track, flush, forget, size: () => queue.length, due };
}

/** A refusal worth sending again: rate-limited, signed out, or the server failing. */
const retries = (status: number) => status === 429 || status === 401 || status >= 500;

/**
 * One batch through `usage.record`, as the signed-in `userId`. Each 401 for
 * `userId` tells the session check to ask the server again (`sessionChanged`,
 * in `lib/core/rpc.ts`), so after one the sender waits, answering retry
 * without asking, until someone signs in on this page (the session epoch moves).
 */
export const sendUsage = (userId: string): UsageSend => {
  const warn = warner();
  const note = warner("info");
  // The session epoch a 401 left, while sends wait for it to move.
  let refusedAt: number | null = null;
  return async (events) => {
    if (refusedAt !== null) {
      if (sessionEpoch() === refusedAt) return "retry";
      refusedAt = null;
    }
    const abort = new AbortController();
    try {
      const answer = rpc.usage
        .record({ events }, { signal: abort.signal, context: { forUser: userId } })
        .then(() => "sent" as const);
      const outcome = await withTimeout(answer, SEND_ANSWER_MS, () => "retry" as const);
      if (outcome === "retry") {
        abort.abort();
        // An unanswered send reads as a slow or missing connection: an info line.
        note("timeout", `the send went unanswered for ${SEND_ANSWER_MS / 1000} s; retrying later`);
      }
      return outcome;
    } catch (e) {
      // `isNetworkError` reads any TypeError as no connection; the trace names it, so another shows.
      // No connection is expected (offline), so it's an info line, not a warning.
      if (isNetworkError(e)) {
        note("network", `the send didn't reach the server (${describeFailure(e)}); retrying later`, e);
        return "retry";
      }
      if (e instanceof ORPCError && !retries(e.status)) {
        warn(
          `drop:${e.status}`,
          `the server refused ${events.length} event(s): ${describeFailure(e)}; dropped`,
          e,
        );
        return "drop";
      }
      if (e instanceof ORPCError && e.status === 401) refusedAt = sessionEpoch();
      warn(`retry:${describeFailure(e)}`, `the send failed (${describeFailure(e)}); retrying later`, e);
      return "retry";
    }
  };
};

const browserStorage = (): Storage | undefined => {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

let started: Recorder | null = null;

/**
 * Starts recording for `userId`: sends what waits now, every `USAGE_FLUSH_MS`
 * while there is something and the device is online (less often while sends
 * keep coming back to retry: `Recorder.due`), when it comes online and when
 * the page is hidden. Returns the stop.
 */
export function startUsage(userId: string): () => void {
  // store-build: return () => {};
  const recorder = createRecorder({
    userId,
    send: sendUsage(userId),
    storage: browserStorage(),
    enabled: () => isFlagOn("usageCounts"),
  });
  started = recorder;
  const flush = () => void recorder.flush();
  const tick = () => {
    if (recorder.due() && navigator.onLine) flush();
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") flush();
  };
  flush();
  const timer = setInterval(tick, USAGE_FLUSH_MS);
  window.addEventListener("online", flush);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    clearInterval(timer);
    window.removeEventListener("online", flush);
    document.removeEventListener("visibilitychange", onVisibility);
    if (started === recorder) started = null;
  };
  // store-build end
}

/** Records an event for the started user; nothing before `startUsage`. Returns at once, never throws. */
// store-build: export const track = () => {};
export const track: Recorder["track"] = (name, fields, groupId) => started?.track(name, fields, groupId);
// store-build end

/** Forgets every user's queue on this device, and the started recorder's. */
export function forgetUsageQueue() {
  // store-build:
  started?.forget();
  // No storage (a server render): nothing was kept there.
  const storage = browserStorage();
  if (storage === undefined) return;
  try {
    for (const key of Object.keys(storage)) if (key.startsWith(KEY_PREFIX)) storage.removeItem(key);
  } catch (error) {
    // Storage refusing: the stored queues may stay.
    warner()("forget", "couldn't remove the stored usage queues", error);
  }
  // store-build end
}
