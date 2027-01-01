// A send over a connection that hangs gives no error by itself, and the outbox sends one file at a time: one that
// never ended would hold up every other. So each has a limit, and past it counts as no connection.

/** How long the server has to answer a call about a file. */
export const ANSWER_MS = 60_000;

/** The slowest upload still waited for, in bytes a second. */
const SLOWEST = 8 * 1024;

/** How long an upload of `bytes` may take: an answer's time, and the bytes at the slowest pace. */
export const uploadMs = (bytes: number) => ANSWER_MS + (bytes / SLOWEST) * 1000;

/** What `work` gives; past `ms` it is called off by its signal, and throws as a call with no connection does. */
export const inTime = async <T>(work: (signal: AbortSignal) => Promise<T>, ms = ANSWER_MS): Promise<T> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new TypeError(`No answer within ${Math.round(ms / 1000)} s`));
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([work(controller.signal), late]);
  } finally {
    clearTimeout(timer);
  }
};
