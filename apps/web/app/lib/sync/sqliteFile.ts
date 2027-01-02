import sqliteWasm from "@journeyapps/wa-sqlite/dist/wa-sqlite-async.wasm?url";

/** Download SQLite's WASM build (the web's) into the HTTP cache. Throws unless all of it came (before `signal` ends it). */
export const fetchSqlite = async (signal?: AbortSignal): Promise<void> => {
  const response = await fetch(sqliteWasm, { priority: "high", signal });
  await response.body?.pipeTo(new WritableStream());
  if (!response.ok) throw new Error(`SQLite's file answered ${response.status}`);
};
