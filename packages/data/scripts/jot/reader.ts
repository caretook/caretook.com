import type { Reader } from "./score";

import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { parseQuickEntry } from "../../src/db/schema/assistant/quickEntry";
import { CAST_CONTEXT } from "./phrases";
import { entriesOf } from "./score";
import { readingThreads, yieldToChecks } from "./threads";

// Jot as the suite's reader. Reading is nearly all of a run's time, so the
// lines known at the start are read by a few threads, each running this file:
// fewer on a busy machine, all at a lower priority.

type Read = ReturnType<Reader>;

const readLine: Reader = (line) => entriesOf(parseQuickEntry(line, CAST_CONTEXT));

/** What each line reads as, less the ones that crash: whoever reads those next sees the crash. */
const readAll = (lines: readonly string[]) =>
  lines.flatMap((line): [string, Read][] => {
    try {
      return [[line, readLine(line)]];
    } catch {
      return [];
    }
  });

if (!isMainThread) parentPort?.postMessage(readAll(workerData as string[]));

const readApart = (lines: readonly string[]) =>
  new Promise<[string, Read][]>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: lines });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => reject(new Error(`A reading thread ended with ${code} and no answer`)));
  });

/** Jot's reader, having read `lines`. It reads any line once: shrinking and the checks come back to the same ones. */
export const jotReader = async (lines: readonly string[]): Promise<Reader> => {
  yieldToChecks();
  const threads = readingThreads();
  const distinct = [...new Set(lines)];
  const shares = Array.from({ length: threads }, (_, i) => distinct.filter((_, at) => at % threads === i));
  const known = new Map((await Promise.all(shares.map(readApart))).flat());
  return (line) => {
    const read = known.get(line) ?? readLine(line);
    known.set(line, read);
    return read;
  };
};
