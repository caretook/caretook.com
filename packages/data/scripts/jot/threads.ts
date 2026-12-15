import { availableParallelism, constants, loadavg, setPriority } from "node:os";

// How hard a run of the suite works the machine. Several runs at once, each
// with all its threads, pushed the load past the point where checks wait for
// it; on a busy machine a run takes fewer threads and a lower priority.

/** The most threads a run reads with: past four, a run is no faster. */
export const MOST_THREADS = 4;

/**
 * The threads to read with on `cores` cores at 1-minute load `load`: all of them up to a load of the cores, then
 * fewer, down to one at a load of twice the cores.
 */
export const threadsFor = (cores: number, load: number) => {
  const spare = Math.floor(((2 * cores - load) * MOST_THREADS) / cores);
  return Math.min(MOST_THREADS, Math.max(1, Number.isFinite(spare) ? spare : 1));
};

/** The threads for this machine now. */
export const readingThreads = () => threadsFor(availableParallelism(), loadavg()[0] ?? 0);

/** Lowers this process's priority, threads and all, so a check running beside it is served first. */
export const yieldToChecks = () => {
  try {
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // Not allowed here: run at the usual priority.
  }
};
