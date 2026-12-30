import { NETWORK_ANSWER_MS, withTimeout } from "./sessionRules";

// The device's turn: the Web Lock a sign-out, an ended session and a kept
// copy's limit each hold from their check of whose the device is to their end,
// so no other tab's sign-in opens the local database meanwhile, nor another
// wipe begins. Not reentrant: `run` never waits for this turn itself. It may wait
// for the file's (sync/client.ts), which is always the inner one.

const DEVICE_TURN = "caretook:device";

/**
 * Wait for this device's turn and keep it while `run` runs. Without Web Locks,
 * or with no turn within a few seconds, `run` goes on as if it had one. `lock`
 * names another turn than the device's.
 */
export const inTurn = async <T>(run: () => T | Promise<T>, lock = DEVICE_TURN): Promise<T> => {
  let release = () => undefined as void;
  const kept = new Promise<void>((resolve) => (release = resolve));
  const waiting = new AbortController();
  const granted = new Promise<void>((resolve) => {
    if (!navigator.locks) return resolve();
    const turn = () => {
      resolve();
      return kept;
    };
    // Aborted, or refused: on without it.
    navigator.locks.request(lock, { signal: waiting.signal }, turn).catch(() => resolve());
  });
  await withTimeout(granted, NETWORK_ANSWER_MS, () => waiting.abort());
  try {
    return await run();
  } finally {
    release();
  }
};

/**
 * As `inTurn`, but waits for the turn as long as it takes (`signal` gives up):
 * for a request that mustn't land inside a sign-out, rather than one that must run.
 */
export const onlyInTurn = async <T>(run: () => Promise<T>, signal: AbortSignal): Promise<T> =>
  navigator.locks ? navigator.locks.request(DEVICE_TURN, { signal }, run) : run();
