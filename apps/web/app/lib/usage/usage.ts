import type { UsageEvent, UsageEventName, UsageFields } from "@caretook/data/domain";

import { USAGE_BATCH_MAX, usageEventZSchema } from "@caretook/data/domain";
import { ORPCError } from "@orpc/client";
import { isFlagOn } from "../app-shell/flags";
import { pageVersion } from "../app-shell/reportDetails";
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
};

const readQueue = (storage: UsageStorage | undefined, key: string): UsageEvent[] => {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((event) => {
      const valid = usageEventZSchema.safeParse(event);
      return valid.success ? [valid.data] : [];
    });
  } catch {
    // Unreadable or malformed: an empty queue.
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
  let queue = readQueue(storage, key);
  let sending: Promise<void> | null = null;

  const save = () => {
    try {
      if (queue.length === 0) storage?.removeItem(key);
      else storage?.setItem(key, JSON.stringify(queue));
    } catch {
      // Storage refusing or full: the queue stays in memory.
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
      if (!event.success) return;
      queue = [...queue, event.data].slice(-USAGE_QUEUE_MAX);
      save();
    } catch {
      // Recording never fails the caller.
    }
  };

  const sendAll = async () => {
    while (queue.length > 0) {
      const batch = queue.slice(0, USAGE_BATCH_MAX);
      let outcome: SendOutcome;
      try {
        outcome = await send(batch);
      } catch {
        outcome = "retry";
      }
      if (outcome === "retry") return;
      const done = new Set(batch.map((event) => event.id));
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
    } catch {
      // Storage unavailable: nothing was kept there.
    }
  };

  return { track, flush, forget, size: () => queue.length };
}

/** A refusal worth sending again: rate-limited, signed out, or the server failing. */
const retries = (e: ORPCError<string, unknown>) => e.status === 429 || e.status === 401 || e.status >= 500;

/** One batch through `usage.record`, as the signed-in `userId`. */
export const sendUsage =
  (userId: string): UsageSend =>
  async (events) => {
    const abort = new AbortController();
    try {
      const answer = rpc.usage
        .record({ events }, { signal: abort.signal, context: { forUser: userId } })
        .then(() => "sent" as const);
      const outcome = await withTimeout(answer, SEND_ANSWER_MS, () => "retry" as const);
      if (outcome === "retry") abort.abort();
      return outcome;
    } catch (e) {
      if (isNetworkError(e)) return "retry";
      if (e instanceof ORPCError) return retries(e) ? "retry" : "drop";
      return "retry";
    }
  };

const browserStorage = (): UsageStorage | undefined => {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
};

let started: Recorder | null = null;

/**
 * Starts recording for `userId`: sends what waits now, every `USAGE_FLUSH_MS`
 * while there is something and the device is online, when it comes online and
 * when the page is hidden. Returns the stop.
 */
export function startUsage(userId: string): () => void {
  const recorder = createRecorder({
    userId,
    send: sendUsage(userId),
    storage: browserStorage(),
    enabled: () => isFlagOn("usageCounts"),
  });
  started = recorder;
  const flush = () => void recorder.flush();
  const tick = () => {
    if (recorder.size() > 0 && navigator.onLine) flush();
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
}

/** Records an event for the started user; nothing before `startUsage`. Returns at once, never throws. */
export const track: Recorder["track"] = (name, fields, groupId) => started?.track(name, fields, groupId);

/** Forgets every user's queue on this device, and the started recorder's. */
export function forgetUsageQueue() {
  started?.forget();
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(KEY_PREFIX)) localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing was kept there.
  }
}
