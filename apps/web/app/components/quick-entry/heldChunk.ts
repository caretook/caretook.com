/**
 * Jot's lines, a chunk of their own. This file, itself loaded lazily (`QuickEntryHeld`), imports nothing: the
 * build lists every chunk a lazy import needs beside the import, and every /app page would carry that list
 * (as `routes/app/layout/lazyChunks.ts`).
 */
export const lines = () => import("./QuickEntryLines").then((m) => m.default);
