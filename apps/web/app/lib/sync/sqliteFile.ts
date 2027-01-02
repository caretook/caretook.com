import sqliteWasm from "@journeyapps/wa-sqlite/dist/wa-sqlite-async.wasm?url";

/**
 * Download SQLite's WASM build (the web's) into the HTTP cache. Throws unless all of it came. With `stallMs` it gives
 * up once nothing has arrived for that long; a slow link that still brings some may take its time.
 */
export const fetchSqlite = async (stallMs?: number): Promise<void> => {
  const stalled = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(timer);
    if (stallMs) timer = setTimeout(() => stalled.abort(new Error("SQLite's download stalled")), stallMs);
  };
  heard();
  try {
    const response = await fetch(sqliteWasm, { priority: "high", signal: stalled.signal });
    await response.body?.pipeTo(new WritableStream({ write: heard }), { signal: stalled.signal });
    if (!response.ok) throw new Error(`SQLite's file answered ${response.status}`);
  } finally {
    clearTimeout(timer);
  }
};
