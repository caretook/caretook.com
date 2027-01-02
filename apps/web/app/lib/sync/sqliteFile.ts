import sqliteWasm from "@journeyapps/wa-sqlite/dist/wa-sqlite-async.wasm?url";

/** Download SQLite's WASM build (the web's) into the HTTP cache. Resolves whether all of it came. */
export const fetchSqlite = async (): Promise<boolean> => {
  try {
    const response = await fetch(sqliteWasm, { priority: "high" });
    await response.body?.pipeTo(new WritableStream());
    return response.ok;
  } catch {
    return false;
  }
};
