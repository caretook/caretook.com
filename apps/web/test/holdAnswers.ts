import { PowerSyncDatabase } from "@powersync/web";
import { onTestFinished, vi } from "vitest";

type Handler = { onResult: (result: unknown) => void; onError?: (error: unknown) => void };
type Watch = (sql: string, params: unknown[], handler: Handler, options: unknown) => unknown;

/**
 * Keeps the answers of watches whose SQL contains `sqlPart` from the screen
 * until the returned function is called, which says how many it held. It sits above the test device's
 * tracking, so `settle` still sees those queries as answered.
 */
export const holdAnswers = (sqlPart: string) => {
  const proto = PowerSyncDatabase.prototype as unknown as { watch: Watch };
  const real = proto.watch;
  let held: (() => void)[] | null = [];
  const spy = vi.spyOn(proto, "watch").mockImplementation(function (
    this: unknown,
    sql,
    params,
    handler,
    options,
  ) {
    if (!sql.includes(sqlPart)) return real.call(this, sql, params, handler, options);
    const onResult = (result: unknown) => {
      if (held) held.push(() => handler.onResult(result));
      else handler.onResult(result);
    };
    return real.call(this, sql, params, { ...handler, onResult }, options);
  });
  onTestFinished(() => spy.mockRestore());
  return () => {
    const answers = held ?? [];
    held = null;
    for (const answer of answers) answer();
    return answers.length;
  };
};
