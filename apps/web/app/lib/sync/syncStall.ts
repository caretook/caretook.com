// What the turn at syncing (./syncTurn) tells the header: that the app is
// reconnecting by itself, and that sync is stuck. Apart from it, so the frame
// reads both without loading PowerSync.

/** The longest a reconnect the app makes itself hides that the device isn't connected. */
export const RECONNECT_HIDDEN_MS = 5_000;

type Stall = { reconnecting: boolean; stalled: boolean };

/** One page's store (a factory, so tests can have a page each). */
export const createSyncStall = () => {
  let state: Readonly<Stall> = { reconnecting: false, stalled: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const set = (next: Partial<Stall>) => {
    const { reconnecting, stalled } = { ...state, ...next };
    if (reconnecting === state.reconnecting && stalled === state.stalled) return;
    state = { reconnecting, stalled };
    for (const listener of [...listeners]) listener();
  };
  return {
    get: () => state,
    setStalled: (stalled: boolean) => set({ stalled }),
    /** A reconnect has begun; it ends by itself after `RECONNECT_HIDDEN_MS`. */
    startReconnect: () => {
      clearTimeout(timer);
      timer = setTimeout(() => set({ reconnecting: false }), RECONNECT_HIDDEN_MS);
      set({ reconnecting: true });
    },
    endReconnect: () => {
      clearTimeout(timer);
      set({ reconnecting: false });
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
};

export type SyncStall = ReturnType<typeof createSyncStall>;

export const syncStall = createSyncStall();

/** Why an upload was refused or cut off: another page syncs now. Nothing failed, so no screen says so. */
export class TurnLostError extends Error {
  constructor() {
    super("Sync: another page of the app syncs now");
    this.name = "TurnLostError";
  }
}

export const isTurnLost = (error: Error) => error.name === "TurnLostError";
