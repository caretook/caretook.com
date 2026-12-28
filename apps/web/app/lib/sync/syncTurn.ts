// Which page of the app syncs, where only one can: on phones and tablets and in
// Safari, PowerSync syncs inside the page, and an exclusive Web Lock lets one
// page read the stream and one upload. A page that the phone put to sleep keeps
// its locks, so the page in front would get nothing new. So the page in front
// asks for them over a broadcast channel: a hidden page lets go, and one that
// doesn't answer is asleep, and its locks are taken. A page in front is never
// taken over from. The page that syncs also replaces a connection that has gone
// quiet, which PowerSync never notices.
//
// A page put to sleep inside a database transaction keeps the file's own lock,
// which no page may take (the woken one would write on and break the file). So
// a hidden page saves nothing more of what comes in, and soon stops syncing.
//
// Where PowerSync syncs in a shared worker (Chrome, Edge and Firefox on
// computers), a page never requests these locks, so nothing here acts.
import type { SyncedStatus } from "./careSynced";
import type { StreamFigures } from "./streamRecord";
import type { SyncStall } from "./syncStall";

import { careSynced } from "./careSynced";
import { streamFigures } from "./streamRecord";
import { syncStall, TurnLostError } from "./syncStall";

/** How long a lock may be waited for before the page in front asks for it. */
export const ASK_AFTER_MS = 1_000;
/** How long an answer may take: a page awake answers in milliseconds. */
export const ANSWER_WITHIN_MS = 2_000;
/** How long a page that lets go may take to be gone. */
export const LET_GO_WITHIN_MS = 5_000;
/** How often a page in front still waiting asks again. */
export const ASK_AGAIN_MS = 5_000;
/** How long an upload in hand may go on once this page stops its sync. It has no limit of its own. */
export const FINISH_UPLOAD_MS = 2_000;
/** How often the page in front checks that its connection isn't quiet. */
export const CHECK_EVERY_MS = 15_000;
/** How long a read of the stream waits before it counts as quiet: the service sends a line about every 20 s. */
export const QUIET_AFTER_MS = 45_000;
/** How long after taking the locks one may be missing before sync counts as stuck. */
export const STALLED_AFTER_MS = 10_000;

/** How long a hidden page holds back what comes in, its own changes going out, before it stops syncing. */
export const REST_AFTER_MS = 5_000;

/**
 * PowerSync's own names for its two locks (web 2.7, shared-internals 1.6:
 * `WebStreamingSyncImplementation.obtainLock`), the database's name following.
 * Recheck on upgrade.
 */
const LOCK_PREFIX = { stream: "streaming-sync-sync-", upload: "streaming-sync-crud-" } as const;
type SyncLock = keyof typeof LOCK_PREFIX;
const SYNC_LOCKS: readonly SyncLock[] = ["stream", "upload"];

type LockCallback = (lock: Lock | null) => unknown;
type LockRequest = {
  lock: SyncLock;
  state: "waiting" | "held" | "done";
  /** This page stopped counting on the lock, though it may still have it. */
  forgotten?: true;
  upload?: AbortController;
};
type LockListener = { changed: () => void; lost: () => void };

/** What comes in held back while the page is hidden. */
type Hold = {
  /** Whether a waiting step may go on (false: this page stops syncing). */
  ended: Promise<boolean>;
  /** Whether the file is someone else's by now: the step then holds the earlier person's line. */
  isTheirs: () => boolean;
};

/** What this page has of PowerSync's locks. */
type PageLocks = {
  waits: (lock: SyncLock) => boolean;
  holds: (lock: SyncLock) => boolean;
  /** The next request of each of these takes the lock from whoever has it (replaces the last call's). */
  take: (locks: readonly SyncLock[]) => void;
  /** Forget the locks held: their loss is no news any more. */
  forget: () => void;
  listener: LockListener | null;
  /** Aborted once the upload's turn is over; a new one with each turn. */
  upload: AbortController;
  /** Whether another page syncs in this one's place, until this one is in front again. */
  givenUp: boolean;
  /** Each step of the sync waits for this one's end, before its transaction. */
  hold: Hold | null;
};

const watched = new WeakMap<LockManager, PageLocks>();

/** This browser's, where it has them (not on the server, nor on an insecure origin). */
const deviceLocks = () => (typeof navigator === "undefined" ? undefined : navigator.locks);
const pageLocks = (locks = deviceLocks()) => locks && watched.get(locks);

/**
 * Wraps `locks.request` so this page knows which of PowerSync's locks it waits
 * for, holds and has lost, and can take one. Every other lock, and a request
 * already aborted, passes as it came. Call it once, before PowerSync opens;
 * later calls do nothing. `pageCache.ts` wraps the same method: the two chain.
 */
export const watchSyncLocks = (locks: LockManager) => {
  if (watched.has(locks)) return;
  const requests = new Set<LockRequest>();
  const taking = new Set<SyncLock>();
  const has = (lock: SyncLock, state: LockRequest["state"]) =>
    [...requests].some((request) => request.lock === lock && request.state === state && !request.forgotten);
  const mine: PageLocks = {
    waits: (lock) => has(lock, "waiting"),
    holds: (lock) => has(lock, "held"),
    take: (wanted) => {
      taking.clear();
      for (const lock of wanted) taking.add(lock);
    },
    forget: () => {
      for (const request of requests) if (request.state === "held") request.forgotten = true;
    },
    listener: null,
    upload: new AbortController(),
    givenUp: false,
    hold: null,
  };
  watched.set(locks, mine);

  const request = locks.request.bind(locks) as (
    name: string,
    options: LockOptions,
    callback: LockCallback,
  ) => Promise<unknown>;

  const wrapped = (
    name: string,
    optionsOrCallback: LockOptions | LockCallback,
    maybeCallback?: LockCallback,
  ) => {
    const callback = typeof optionsOrCallback === "function" ? optionsOrCallback : maybeCallback;
    const options = typeof optionsOrCallback === "function" ? {} : optionsOrCallback;
    if (!callback) throw new TypeError("navigator.locks.request needs a callback");
    const lock = SYNC_LOCKS.find((key) => name.startsWith(LOCK_PREFIX[key]));
    if (!lock || options.signal?.aborted) return request(name, options, callback);

    const entry: LockRequest = { lock, state: "waiting" };
    requests.add(entry);
    // The browser refuses `steal` with a signal. It grants the lock at once, so there's no wait to abort.
    const answer = request(name, taking.delete(lock) ? { steal: true } : options, async (granted) => {
      entry.state = "held";
      if (lock === "upload") mine.upload = entry.upload = new AbortController();
      mine.listener?.changed();
      try {
        return await callback(granted);
      } finally {
        entry.state = "done";
      }
    });
    const ended = () => {
      requests.delete(entry);
      // Over while its callback still runs: another page took the lock. That cuts off the upload even if
      // this page was already letting go: waking up, it may hear the ask before it hears of the loss.
      if (entry.state === "held") {
        (entry.upload ?? mine.upload).abort();
        if (!entry.forgotten) mine.listener?.lost();
      }
      mine.listener?.changed();
    };
    answer.then(ended, ended);
    mine.listener?.changed();
    return answer;
  };
  Object.defineProperty(locks, "request", { value: wrapped, configurable: true, writable: true });
};

/**
 * The turn an upload is sent in: aborted once another page has the uploading,
 * until this one gets it back (as a new signal). Undefined without Web Locks.
 */
export const uploadTurn = (locks?: LockManager): AbortSignal | undefined => pageLocks(locks)?.upload.signal;

/** Refuse an upload whose turn is over: nothing is sent, and nothing acknowledged. */
export const refuseLostTurn = (turn: AbortSignal | undefined) => {
  if (turn?.aborted) throw new TurnLostError();
};

/** The turn for an upload about to be sent. Refused once this page is letting go too: only one in hand may finish. */
export const startUpload = (locks?: LockManager) => {
  if (hasGivenUpTurn(locks)) throw new TurnLostError();
  const turn = uploadTurn(locks);
  refuseLostTurn(turn);
  return turn;
};

/** Whether this page lost the sync or let go of it, and hasn't been in front since: nothing reconnects it. */
export const hasGivenUpTurn = (locks?: LockManager) => !!pageLocks(locks)?.givenUp;

/** This page's id in `locks.query()`, which only a lock of its own tells. */
const ownClientId = async (locks: LockManager): Promise<string | undefined> => {
  const name = `caretook:page:${crypto.randomUUID()}`;
  return await locks.request(name, async () => {
    const { held } = await locks.query();
    return held?.find((lock) => lock.name === name)?.clientId;
  });
};

type Transact = <T>(run: (tx: never) => Promise<T>, options?: { timeoutMs: number }) => Promise<T>;
/** Where PowerSync hands its core each step of the sync (shared-internals 1.6: `SqliteBucketStorage`). */
export type SyncSteps = {
  control: (step: string, payload: never) => Promise<string>;
  writeTransaction: Transact;
};

/** Wait out the page's hold on what comes in, however often it begins again. Refused once the sync is let go. */
const heldBack = async (locks: LockManager) => {
  for (let hold = pageLocks(locks)?.hold; hold; hold = pageLocks(locks)?.hold)
    if (!(await hold.ended) || hold.isTheirs()) throw new TurnLostError();
};

/**
 * Hold back each step of a sync while the page is hidden (`watchTurnOf`), and
 * refuse each whose stream lock isn't this page's any more. A
 * page that slept still has sync lines in hand when it wakes, and PowerSync
 * saves them though its stream is cut: that breaks the copy the new page is
 * syncing, which then drops its stream for 5 s. It asks the browser, as this
 * page may not have heard of the loss yet, and inside the step's transaction:
 * a page that takes the lock after the answer starts from the file once that
 * step is in it. The hold is looked at again there too. Only "stop" always
 * passes, and, with a warning, every step the browser can't answer for: syncing
 * goes before guarding. Nothing here runs where a shared worker syncs: the
 * steps are the worker's.
 */
export const guardSyncSteps = (steps: SyncSteps, locks = deviceLocks()) => {
  if (!locks) return;
  const { control } = steps;
  let me: string | undefined;
  let warned = false;
  const isStreamElsewhere = async () => {
    try {
      me ??= await ownClientId(locks);
      const { held } = await locks.query();
      if (!me || !held) throw new Error("The browser doesn't say whose the locks are");
      return !held.some((lock) => lock.clientId === me && lock.name?.startsWith(LOCK_PREFIX.stream));
    } catch (e) {
      if (!warned) console.warn("Couldn't check which page syncs, so this one saves what it received", e);
      warned = true;
      return false;
    }
  };
  const isHeld = () => !!pageLocks(locks)?.hold;
  // A step may wait for the file, and the page be hidden meanwhile. It then gives the transaction back with
  // nothing written and starts over once shown: waiting inside it would keep the file's lock.
  const HELD = Symbol("held back");
  const writeTransaction: Transact = async <T>(
    run: (tx: never) => Promise<T>,
    options?: { timeoutMs: number },
  ) => {
    for (;;) {
      const done = await steps.writeTransaction<T | typeof HELD>(async (tx) => {
        if (isHeld()) return HELD;
        if (await isStreamElsewhere()) throw new TurnLostError();
        return isHeld() ? HELD : run(tx);
      }, options);
      if (done !== HELD) return done as T;
      await heldBack(locks);
    }
  };
  const guarded = Object.create(steps, { writeTransaction: { value: writeTransaction } }) as SyncSteps;
  steps.control = async (step, payload) => {
    if (step === "stop") return control.call(steps, step, payload);
    await heldBack(locks);
    return control.call(guarded, step, payload);
  };
};

/** One sync of PowerSync's (shared-internals 1.6: `AbstractStreamingSyncImplementation`). */
type OwnStatusSync = {
  syncStatus?: { core: unknown };
  updateSyncStatus?: (core: unknown, jsState?: unknown) => void;
};
/** The database that makes one for each connection (web 2.7: `WebPowerSyncDatabase`). */
export type SyncMaker = { generateSyncStreamImplementation?: (...args: never[]) => OwnStatusSync };

/**
 * Have the page that syncs go by its own status. Every page of the app hears the
 * syncing one's, and a page that lost the sync in its sleep still sends its
 * "not connected" as it wakes, which would stand until this page's own next
 * changes. PowerSync hands its own status on as a core alone, or as the present
 * core with the page's state; one that another page sent is a new core with a
 * state. Recheck on upgrade. Call it before anything connects.
 */
export const keepOwnStatus = (database: SyncMaker, locks = deviceLocks()) => {
  if (!locks) return;
  const moved = () =>
    console.warn("PowerSync's status isn't where it was: the header may show another page's for a while");
  const make = database.generateSyncStreamImplementation;
  if (!make) return moved();
  database.generateSyncStreamImplementation = function (...args) {
    const sync = make.apply(this, args);
    const update = sync.updateSyncStatus;
    if (!update || !sync.syncStatus) {
      moved();
      return sync;
    }
    sync.updateSyncStatus = function (core, jsState) {
      const isOthers = jsState !== undefined && core !== this.syncStatus?.core;
      if (isOthers && pageLocks(locks)?.holds("stream")) return;
      update.call(this, core, jsState);
    };
    return sync;
  };
};

type Message =
  | { type: "ask"; from: string }
  | { type: "inUse"; to: string; locks: SyncLock[]; stalled: boolean }
  | { type: "lettingGo"; to: string; locks: SyncLock[] };

const CHANNEL = "caretook:sync-turn";

type TurnDb = {
  powersync: {
    currentStatus: { connected: boolean } & SyncedStatus;
    registerListener: (listener: { statusChanged: (status: { connected: boolean }) => void }) => () => void;
    disconnect: () => Promise<void>;
  };
  reconnect?: () => Promise<void>;
  /** How many of the person's changes wait to be sent. */
  waiting: () => Promise<number>;
};

type TurnOptions = {
  db: TurnDb;
  /** Whether the device's file is someone else's by now: this page then takes no part. */
  isTheirs: () => boolean;
  /** The browser's parts, so tests can pass fakes. */
  page?: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
  network?: { onLine: () => boolean } & Pick<Window, "addEventListener" | "removeEventListener">;
  channel?: Pick<BroadcastChannel, "postMessage" | "close" | "onmessage">;
  locks?: LockManager;
  stream?: () => Readonly<StreamFigures>;
  stall?: SyncStall;
  now?: () => number;
};

const browserNetwork: NonNullable<TurnOptions["network"]> = {
  onLine: () => navigator.onLine,
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) =>
    window.addEventListener?.(type, listener),
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) =>
    window.removeEventListener?.(type, listener),
};

type Timer = "ask" | "answer" | "taken" | "rest";

/**
 * Keeps `db` syncing while its page is in front (the top of this file).
 * Returns the stop, which closes the channel and leaves no timer.
 */
export const watchTurnOf = ({
  db,
  isTheirs,
  page = document,
  network = browserNetwork,
  locks = deviceLocks(),
  channel = new BroadcastChannel(CHANNEL),
  stream = () => streamFigures(window),
  stall = syncStall,
  now = () => Date.now(),
}: TurnOptions): (() => void) => {
  const id = crypto.randomUUID();
  const mine = pageLocks(locks);
  if (!mine) {
    channel.close();
    return () => undefined;
  }
  const { powersync } = db;
  const inFront = () => page.visibilityState === "visible";
  const send = (message: Message) => channel.postMessage(message);

  const timers = new Map<Timer, ReturnType<typeof setTimeout>>();
  const cancel = (...names: Timer[]) => {
    for (const name of names) {
      clearTimeout(timers.get(name));
      timers.delete(name);
    }
  };
  const after = (name: Timer, ms: number, run: () => void) => {
    cancel(name);
    const fire = () => {
      timers.delete(name);
      run();
    };
    timers.set(name, setTimeout(fire, ms));
  };

  // --- Stuck -------------------------------------------------------------

  /** Why sync counts as stuck: a lock that doesn't come, a quiet stream, or the page that syncs says so. */
  let stuck: "lock" | "quiet" | "told" | null = null;
  const setStuck = (why: typeof stuck) => {
    stuck = why && network.onLine() && inFront() ? why : null;
    stall.setStalled(stuck !== null);
  };

  // --- Connecting again ----------------------------------------------------

  /** Uploads in hand that get a little longer, each with its timer. */
  const finishing = new Map<AbortController, ReturnType<typeof setTimeout>>();
  const cutOff = (upload: AbortController) => {
    clearTimeout(finishing.get(upload));
    finishing.delete(upload);
    upload.abort();
  };
  // Stopping waits for the upload in hand. By its own controller: a later turn has another.
  const cutOffLater = (upload: AbortController) => {
    if (!upload.signal.aborted && !finishing.has(upload))
      finishing.set(upload, setTimeout(cutOff, FINISH_UPLOAD_MS, upload));
  };

  /** Whether the status has said "not connected" since the reconnect began. */
  let dropped = false;
  const reconnect = () => {
    cutOffLater(mine.upload);
    dropped = !powersync.currentStatus.connected;
    if (network.onLine()) stall.startReconnect();
    // Not waited for: it may not resolve while this page only waits for the lock.
    db.reconnect?.().catch((e: unknown) => console.error("Couldn't reconnect the sync", e));
  };

  // --- Asking for the locks --------------------------------------------------

  /** The answers to the ask under way, by lock; null with none. */
  let answers: Map<SyncLock, "inUse" | "lettingGo"> | null = null;
  const endAsk = () => {
    answers = null;
    cancel("ask", "answer");
  };
  /** The locks this page is in front without. */
  const wanted = () =>
    inFront() && !mine.givenUp && !isTheirs() ? SYNC_LOCKS.filter((lock) => mine.waits(lock)) : [];

  const ask = () => {
    if (answers || wanted().length === 0) return;
    cancel("ask");
    answers = new Map();
    after("answer", ANSWER_WITHIN_MS, take);
    send({ type: "ask", from: id });
  };

  /** Take every lock no page in front says it uses. */
  const take = () => {
    const given = answers;
    if (wanted().length === 0) return endAsk();
    mine.take(SYNC_LOCKS.filter((lock) => given?.get(lock) !== "inUse"));
    endAsk();
    after("ask", ASK_AGAIN_MS, ask);
    // Left running by a second take: 10 s from the first.
    if (!timers.has("taken"))
      after("taken", STALLED_AFTER_MS, () => {
        if (!mine.holds("stream") || mine.waits("upload")) setStuck("lock");
      });
    reconnect();
  };

  const onAnswer = (answer: Exclude<Message, { type: "ask" }>) => {
    if (!answers) return;
    for (const lock of answer.locks) answers.set(lock, answer.type);
    const given = wanted().map((lock) => answers?.get(lock));
    if (given.includes(undefined)) return;
    if (given.includes("lettingGo")) return after("answer", LET_GO_WITHIN_MS, take);
    // A page in front syncs: this one shows what that one knows.
    endAsk();
    cancel("taken");
    if (answer.type === "inUse") setStuck(answer.stalled ? "told" : null);
    after("ask", ASK_AGAIN_MS, ask);
  };

  // --- Stopping for another page -----------------------------------------------

  /** Ends the hold on what comes in. Null: nothing is held. */
  let endHold: ((goOn: boolean) => void) | null = null;
  const startHold = () => {
    let end: (goOn: boolean) => void = () => undefined;
    mine.hold = { ended: new Promise<boolean>((resolve) => (end = resolve)), isTheirs };
    endHold = (goOn) => {
      mine.hold = null;
      endHold = null;
      end(goOn);
    };
  };
  /** The look at what waits to be sent, under way, and whether the status changed meanwhile. */
  let looking: { changed: boolean } | null = null;
  /** Whether a look found changes waiting: the sync goes on, and the next status change sets the next look. */
  let sending = false;

  const mayRest = () =>
    !inFront() &&
    !mine.givenUp &&
    // Between two tries to connect it has none, and a shared worker's page never.
    (sending || SYNC_LOCKS.some((lock) => mine.holds(lock) || mine.waits(lock))) &&
    // The first sync has its own recovery (./firstSyncRecovery).
    careSynced(powersync.currentStatus) &&
    !isTheirs();

  /** A hidden page holds back what comes in, then stops syncing. Asked again whenever one of `mayRest`'s may change. */
  const restIfHidden = (statusChanged = false) => {
    if (looking) {
      looking.changed ||= statusChanged;
      return;
    }
    if (timers.has("rest") || (sending && !statusChanged) || !mayRest()) return;
    if (!sending) startHold();
    after("rest", REST_AFTER_MS, () => void look());
  };
  const look = async () => {
    // What waits is someone else's by now, and so is the file: a held step is refused.
    if (isTheirs()) return endHold?.(true);
    const mineNow = (looking = { changed: false });
    const none = await db.waiting().then(
      (waiting) => waiting === 0,
      (e: unknown) => {
        console.warn("Couldn't count the changes waiting, so this hidden page syncs on", e);
        return false;
      },
    );
    // Shown, let go or stopped meanwhile.
    if (looking !== mineNow) return;
    looking = null;
    if (none && !isTheirs()) return giveUp();
    sending = true;
    endHold?.(true);
    if (mineNow.changed) restIfHidden(true);
  };
  const endRest = (goOn: boolean) => {
    cancel("rest");
    looking = null;
    sending = false;
    endHold?.(goOn);
  };

  const giveUp = () => {
    mine.givenUp = true;
    mine.forget();
    mine.take([]);
    endAsk();
    cancel("taken");
    cutOffLater(mine.upload);
    powersync.disconnect().catch((e: unknown) => console.warn("Couldn't stop the sync", e));
    // After the disconnect has begun, which waits for the held step: refused now, it's no error of the sync's.
    endRest(false);
  };
  const joinAgain = () => {
    mine.givenUp = false;
    if (!isTheirs()) reconnect();
  };

  const onAsk = (from: string) => {
    if (from === id || isTheirs()) return;
    const held = SYNC_LOCKS.filter((lock) => mine.holds(lock));
    if (inFront()) {
      if (held.length > 0) send({ type: "inUse", to: from, locks: held, stalled: stuck !== null });
      return;
    }
    if (held.length > 0) send({ type: "lettingGo", to: from, locks: held });
    // One only waiting goes too, or it would get the lock before the page in front.
    if (held.length > 0 || SYNC_LOCKS.some((lock) => mine.waits(lock))) giveUp();
  };

  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.type === "ask") onAsk(data.from);
    else if (data.to === id) onAnswer(data);
  };

  mine.listener = {
    changed: () => {
      restIfHidden();
      if (wanted().length > 0) {
        if (!answers && !timers.has("ask")) after("ask", ASK_AFTER_MS, ask);
        return;
      }
      endAsk();
      if (!mine.holds("stream")) return;
      cancel("taken");
      if (stuck === "lock" || stuck === "told") setStuck(null);
    },
    lost: () => {
      if (mine.givenUp) return;
      giveUp();
      if (inFront()) joinAgain();
    },
  };

  // --- A connection gone quiet ---------------------------------------------------

  /** How many pieces had come when a quiet connection was last replaced (null: not while in front). */
  let piecesThen: number | null = null;
  const noteData = () => {
    if (stuck === "quiet" && stream().pieces !== piecesThen) setStuck(null);
  };
  const isQuiet = () => {
    const { readingSince } = stream();
    if (readingSince === null) return false;
    const waited = now() - readingSince;
    // Below zero: the clock was set back, so how long isn't known.
    return waited > QUIET_AFTER_MS || waited < 0;
  };
  const check = () => {
    noteData();
    if (!inFront() || !network.onLine() || mine.givenUp || isTheirs() || !mine.holds("stream")) return;
    // Before the first sync is done its own recovery acts (./firstSyncRecovery).
    // Not by `connected`: PowerSync's word for it doesn't change when a stream goes quiet.
    if (!careSynced(powersync.currentStatus) || !isQuiet()) return;
    const { pieces } = stream();
    if (pieces === piecesThen) setStuck("quiet");
    piecesThen = pieces;
    reconnect();
  };

  let checks: ReturnType<typeof setInterval> | undefined;
  const onVisibility = () => {
    clearInterval(checks);
    if (!inFront()) {
      endAsk();
      cancel("taken");
      mine.take([]);
      setStuck(null);
      piecesThen = null;
      return restIfHidden();
    }
    endRest(true);
    checks = setInterval(check, CHECK_EVERY_MS);
    if (mine.givenUp) return joinAgain();
    ask();
    check();
  };
  const onOffline = () => {
    setStuck(null);
    stall.endReconnect();
  };

  const stopListening = powersync.registerListener({
    statusChanged: ({ connected }) => {
      if (!connected) dropped = true;
      else if (dropped) stall.endReconnect();
      noteData();
      restIfHidden(true);
    },
  });
  page.addEventListener("visibilitychange", onVisibility);
  network.addEventListener("offline", onOffline);
  if (inFront()) checks = setInterval(check, CHECK_EVERY_MS);
  // PowerSync may have asked for its locks before this began.
  mine.listener.changed();

  return () => {
    stopListening();
    page.removeEventListener("visibilitychange", onVisibility);
    network.removeEventListener("offline", onOffline);
    clearInterval(checks);
    endAsk();
    cancel("taken");
    endRest(true);
    for (const upload of [...finishing.keys()]) cutOff(upload);
    mine.listener = null;
    mine.take([]);
    mine.givenUp = false;
    channel.close();
    stall.setStalled(false);
    stall.endReconnect();
  };
};
