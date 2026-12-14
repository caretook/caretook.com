/**
 * Imports nothing itself: the build lists every chunk a lazy import needs beside
 * the import, and the app's frame, which holds the hook, would carry that list.
 */
export default () => import("./ReportSheet");
