// The deployed environments (`APP_ENV`), one list for every reader: the deploy
// checks, the file store, the key service and link tokens. Client-safe, and no
// imports, so Node runs this file directly (type stripping) from the deploy
// scripts through apps/web/app/.server/deployEnv.ts.

export const DEPLOYED_ENVS = ["staging", "production", "demo"] as const;
export type DeployedEnv = (typeof DEPLOYED_ENVS)[number];

/** Whether `appEnv` (trimmed) names a deployed environment. */
export const isDeployedEnv = (appEnv: string | undefined): appEnv is DeployedEnv =>
  (DEPLOYED_ENVS as readonly string[]).includes(appEnv?.trim() ?? "");

/** Whether `appEnv` (trimmed) names the demo, where invites, uploads and outside connections are locked. */
export const isDemoEnv = (appEnv: string | undefined) => appEnv?.trim() === "demo";
