/**
 * The frame's lazy parts, each a chunk of its own. This file, itself loaded
 * lazily (`layoutChunk.ts`), imports nothing: the build lists every chunk a
 * lazy import needs beside the import, and the /app shell would carry those lists.
 */
export const installTip = () => import("./InstallTip").then((m) => m.InstallTip);
export const stuckNotice = () => import("./useStuckNotice").then((m) => m.StuckNotice);
export const pullToRefresh = () => import("./PullToRefreshView").then((m) => m.PullToRefreshView);
export const setupMenuStep = () => import("./SetupMenuStep").then((m) => m.SetupMenuStep);
export const searchFullNotice = () => import("./SearchFullNotice").then((m) => m.SearchFullNotice);
export const groupMenuPeriod = () => import("./GroupMenuPeriod").then((m) => m.GroupMenuPeriod);
export const reportSender = () => import("./ReportSender").then((m) => m.ReportSender);
export const usageRecorder = () => import("./UsageRecorder").then((m) => m.UsageRecorder);
export const keptFilesRunner = () => import("./KeptFilesRunner").then((m) => m.KeptFilesRunner);
export const drugNameLoader = () => import("./DrugNameLoader").then((m) => m.DrugNameLoader);
