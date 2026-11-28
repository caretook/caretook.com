// @ts-check
// The lists of `caretook/no-role-names` (plugin.mjs). Paths are relative to the repo root.

import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The group role names, as the role module lists them (`GROUP_ROLE_NAMES`; rules.test.mjs ties the two). */
export const GROUP_ROLE_NAMES = ["owner", "admin", "caretaker", "viewer", "easy_helper", "easy_viewer"];

/** The role module: the one place a role's name decides what it may do. */
export const ROLE_MODULE = "packages/data/src/constants/roles.ts";

/**
 * Files that may compare a role's name, by exact path, each with its reason: "staff roles" (an account's
 * staff role, `admin` or `support`, for good) or "swept by code-health-5" (until that topic moves it to
 * the role module's checks).
 * @type {readonly { path: string; reason: "staff roles" | "swept by code-health-5" }[]}
 */
export const ROLE_NAMES_ALLOWED = [
  { path: "apps/web/app/routes/admin/accountDisplay.ts", reason: "staff roles" },
  { path: "apps/web/app/routes/admin/user/accountActions.ts", reason: "staff roles" },
  { path: "packages/data/src/db/schema/admin/staffRules.ts", reason: "staff roles" },
  { path: "packages/data/src/models/user/userModel.ts", reason: "staff roles" },
  { path: "packages/data/src/services/accountAdminService.ts", reason: "staff roles" },
  { path: "packages/data/src/utils/adminGrantArgs.ts", reason: "staff roles" },
  { path: "apps/web/app/routes/app/groups/settings/details/route.tsx", reason: "swept by code-health-5" },
  { path: "packages/api/src/connectors/connect.ts", reason: "swept by code-health-5" },
  { path: "packages/api/src/connectors/tools/groupOverview.ts", reason: "swept by code-health-5" },
  { path: "packages/data/src/services/assistantRequestService.ts", reason: "swept by code-health-5" },
  { path: "packages/data/src/services/calendarSettingService.ts", reason: "swept by code-health-5" },
  { path: "packages/data/src/services/careGroupInviteService.ts", reason: "swept by code-health-5" },
  { path: "packages/data/src/services/careGroupMemberService.ts", reason: "swept by code-health-5" },
  { path: "packages/data/src/services/careGroupService.ts", reason: "swept by code-health-5" },
  { path: "packages/data/src/services/groupAdminService.ts", reason: "swept by code-health-5" },
];

const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");

/** The path from the repo root, with forward slashes. */
export const repoPath = (/** @type {string} */ filename) => {
  const path = filename.replaceAll("\\", "/");
  return path.startsWith("/") || /^[a-z]:\//i.test(path)
    ? relative(ROOT, filename).replaceAll("\\", "/")
    : path;
};

/** Tests, browser-check specs, the test worlds and harness, and seeds: fixtures name roles as data. */
const isTestOrSeed = (/** @type {string} */ path) =>
  /\.test\.[cm]?[jt]sx?$/.test(path) ||
  /World\.tsx?$/.test(path) ||
  path.startsWith("scripts/browser-checks/") ||
  path.startsWith("apps/web/test/") ||
  path.startsWith("packages/data/test/") ||
  path.startsWith("packages/data/src/db/seeds/");

/** Whether the rule skips this file: the role module, a test or seed, or on the list. */
export function isRoleNameExempt(/** @type {string} */ filename) {
  const path = repoPath(filename);
  return (
    path === ROLE_MODULE || isTestOrSeed(path) || ROLE_NAMES_ALLOWED.some((entry) => entry.path === path)
  );
}
