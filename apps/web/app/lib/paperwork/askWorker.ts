/** How long a worker may take: one that neither answers nor fails mustn't hold a check for ever. */
const ANSWER_WAIT_MS = 180_000;

/**
 * One question to a worker of its own, ended once it has answered or failed. One that can't load or throws rejects,
 * and nothing is tried a second way.
 */
export async function askWorker<Answer>(worker: Worker, question: unknown): Promise<Answer> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<Answer>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Answer>) => resolve(data);
      // The event's own words may hold a line of the paper: only that it failed is said.
      worker.onerror = () => reject(new Error("A long paper couldn't be sorted"));
      worker.onmessageerror = () => reject(new Error("A long paper's rows couldn't be handed over"));
      timer = setTimeout(() => reject(new Error("A long paper wasn't sorted in time")), ANSWER_WAIT_MS);
      worker.postMessage(question);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}
