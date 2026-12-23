import type { GroupSetupStep } from "../../../../../lib/app-shell/groupSetup";

import { appUrls } from "../../../../../lib/app-shell/appUrls";
import { SETUP_STEP_SEGMENTS } from "../../../../../lib/app-shell/groupSetupSteps";

// The setup steps that have a page, in flow order (the `setup` catalog's
// `steps` holds their words). Pure, so web:unit tests it. A step without a
// page yet goes to the first (`step/route.tsx`), and the last step's Next goes
// to the install page or the timeline.

/** The steps with a page. Each is a static child in `../routes.ts`. */
export const SETUP_PAGES = [
  "providers",
  "profile",
  "medications",
  "period",
] as const satisfies readonly GroupSetupStep[];
export type SetupPage = (typeof SETUP_PAGES)[number];

/** The page a setup path is on (its last segment), or null for anything else. */
export const setupPageAt = (pathname: string): SetupPage | null => {
  const last = pathname.replace(/\/+$/, "").split("/").pop();
  return SETUP_PAGES.find((page) => SETUP_STEP_SEGMENTS[page] === last) ?? null;
};

/** Whether a setup path is the install page's, after the steps. */
export const onInstall = (pathname: string, groupId: string) =>
  pathname.replace(/\/+$/, "") === appUrls.setupInstall(groupId);

/** The page after this one, or null when it's the last (Next then goes to the install page or the timeline). */
export const nextSetupPage = (page: SetupPage): SetupPage | null => {
  const i = SETUP_PAGES.indexOf(page);
  return SETUP_PAGES[i + 1] ?? null;
};
