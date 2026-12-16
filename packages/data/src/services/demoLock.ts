import { newError } from "../errors";
import { isDemoEnv } from "../utils/deployedEnvs";

// The demo (`APP_ENV=demo`) refuses what would reach outside a visitor's own
// made-up copy: invites, Google Calendar, calendar feeds, connecting an AI
// assistant and uploads. Each such service call returns this first.

/** `demo:locked` on the demo, else null. */
export const demoLocked = (env: NodeJS.ProcessEnv = process.env) =>
  isDemoEnv(env.APP_ENV) ? newError({ code: "demo:locked" }) : null;
