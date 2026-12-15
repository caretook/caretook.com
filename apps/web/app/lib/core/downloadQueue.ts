// A background queue of jobs by key, run one at a time and only while the
// browser says it is online (`navigator.onLine`). A run goes through every
// job once; going online (the `online` event) or adding a job starts one. A
// job that throws is logged by its key and stays queued for the next run;
// one that resolves leaves the queue. The newest job under a key wins: it
// replaces a job still waiting, and one added while its key runs goes once
// more after it. Removing a key drops its waiting job; a job already running
// finishes (its caller rechecks what it still wants).
// Generic over jobs, so any area's background downloads can share it.

export type DownloadQueue = {
  /** Queue `job` under `key` (the newest job under a key wins: it replaces a waiting one, or runs again after a running one) and start a run. */
  add: (key: string, job: () => Promise<void>) => void;
  /** Drop `key`'s waiting job. */
  remove: (key: string) => void;
  /** The keys queued, running or waiting. */
  keys: () => string[];
  /** Start a run now, if online and none is running. */
  run: () => void;
  /** Resolves when no run is going. */
  idle: () => Promise<void>;
  /** Stop: no job starts after this, and going online starts nothing. */
  stop: () => void;
};

/** A queue of background jobs; `label` names it in the log of a failed job. */
export const downloadQueue = (label: string): DownloadQueue => {
  const jobs = new Map<string, () => Promise<void>>();
  let running: Promise<void> | null = null;
  let stopped = false;

  const runOnce = async () => {
    // Keys that failed in this run wait for the next one.
    const failed = new Set<string>();
    for (;;) {
      if (stopped || !navigator.onLine) return;
      const next = [...jobs].find(([key]) => !failed.has(key));
      if (!next) return;
      const [key, job] = next;
      try {
        await job();
        if (jobs.get(key) === job) jobs.delete(key);
      } catch (error) {
        failed.add(key);
        console.warn(`${label}: ${key} failed; it waits for the next run`, error);
      }
    }
  };

  const run = () => {
    if (running || stopped || !navigator.onLine) return;
    running = runOnce().finally(() => {
      running = null;
    });
  };

  const onOnline = () => run();
  window.addEventListener("online", onOnline);

  return {
    add: (key, job) => {
      if (stopped) return;
      jobs.set(key, job);
      run();
    },
    remove: (key) => {
      jobs.delete(key);
    },
    keys: () => [...jobs.keys()],
    run,
    idle: async () => {
      while (running) await running;
    },
    stop: () => {
      stopped = true;
      jobs.clear();
      window.removeEventListener("online", onOnline);
    },
  };
};
