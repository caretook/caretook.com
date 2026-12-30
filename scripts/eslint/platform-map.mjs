// @ts-check
// The platform map: which side is this file on? Platform (people and sign-in, the care group core,
// permissions, registered apps, the UI kit, the AI queue), shared (plumbing anyone may use, which
// imports neither side), assembly (joins every area by design, so it is left outside the check) or
// a product by name. The longest matching entry wins: a folder ends in `/`, anything else is one
// file. A file with no entry is the product's, so new things start there.
// The rule that reads it: platform-boundary.mjs. What the sides mean: docs/domain/platform.md.
//
// Adding to PLATFORM, SHARED or ASSEMBLY, or taking a file off the platform side, is the user's
// decision. A moved file's new path isn't an addition.
//
// A file on the platform list is not proof that everything in it is platform. Known tangles, which
// an import check can't see:
// - `careRecipient.ts` holds health details; the core is only the name, preferred name and time zone.
// - `careGroup.ts`, `careGroupMember.ts` and `userPreferences.ts` hold product columns.
// - `constants/roles.ts` holds the product's lower roles and what they may do.
// - `errors/constants.ts` joins every area's errors, but also defines messages of its own, product
//   ones among them (`MODEL_ERRORS`). A new message goes in its area's `errors/<area>.ts`.
// Each waits for its own plan. Nobody adds another product column, role or meaning to a platform file.
//
// This module imports nothing: a test loads an earlier commit's copy of it on its own.
// Tests: platformMap.test.mjs.

/** A side: "platform", "shared", "assembly", or a product's name. */
/** @typedef {string} Side */

/** The product of every file with no entry. */
export const DEFAULT_PRODUCT = "caretook";

/** The platform's files. It never knows a product. */
export const PLATFORM = [
  // People and sign-in
  "apps/web/app/.server/accounts.ts",
  "apps/web/app/.server/auth.ts",
  "apps/web/app/lib/auth/",
  "apps/web/app/lib/native/passkeyHandback.ts",
  "apps/web/app/lib/native/passkeySignIn.ts",
  "apps/web/app/lib/native/tokenStore.ts",
  "apps/web/app/routes/account/",
  "apps/web/app/routes/accounts/",
  "apps/web/app/routes/api/auth.ts",
  "apps/web/app/routes/sign-in.tsx",
  "apps/web/app/routes/sign-out.tsx",
  "packages/api/src/app-shell/account.ts",
  "packages/api/src/app-shell/me.ts",
  "packages/auth/src/",
  "packages/data/src/db/schema/app-shell/avatar.ts",
  "packages/data/src/db/schema/app-shell/userPreferences.ts",
  "packages/data/src/db/schema/auth/",
  "packages/data/src/domain/auth/",
  "packages/data/src/errors/auth.ts",
  "packages/data/src/models/accessCode/",
  "packages/data/src/models/accessCodeRedemption/",
  "packages/data/src/models/legalAcceptance/",
  "packages/data/src/models/user/",
  "packages/data/src/services/accessCodeService.ts",
  "packages/data/src/services/authKeysService.ts",
  "packages/data/src/services/legalAcceptanceService.ts",
  "packages/data/src/services/linkSignUpUses.ts",
  "packages/data/src/services/userService.ts",
  "packages/notifications/src/templates/accessCodeExistingAccount.tsx",
  "packages/notifications/src/templates/emailChange.tsx",
  "packages/notifications/src/templates/firstAccountCode.tsx",
  "packages/notifications/src/templates/passkeyChanged.tsx",
  "packages/notifications/src/templates/passkeyOnlySignIn.tsx",
  "packages/notifications/src/templates/resetPassword.tsx",
  "packages/notifications/src/templates/signInEmail.tsx",
  "packages/notifications/src/templates/twoFactorChanged.tsx",
  "packages/notifications/src/templates/verifyEmail.tsx",

  // The care group core
  "apps/web/app/components/groups/",
  "apps/web/app/components/members/MemberAvatar.tsx",
  "apps/web/app/lib/care-groups/",
  "packages/api/src/care-groups/",
  "packages/data/src/db/schema/care-groups/",
  "packages/data/src/db/schema/profiles/careRecipient.ts",
  "packages/data/src/errors/care-groups.ts",
  "packages/data/src/models/careGroup/",
  "packages/data/src/models/careGroupConsent/",
  "packages/data/src/models/careGroupInvite/",
  "packages/data/src/models/careGroupJoinRequest/",
  "packages/data/src/models/careGroupMember/",
  "packages/data/src/models/careRecipient/",
  "packages/data/src/services/careGroupConsentService.ts",
  "packages/data/src/services/careGroupInviteService.ts",
  "packages/data/src/services/careGroupMemberService.ts",
  "packages/data/src/services/careGroupService.ts",
  "packages/data/src/services/careRecipientService.ts",
  "packages/data/src/services/groupLimitService.ts",
  "packages/data/src/services/groupNames.ts",
  "packages/data/src/services/inviteMaker.ts",
  "packages/data/src/services/joinRequestService.ts",
  "packages/notifications/src/templates/groupInvite.tsx",
  "packages/notifications/src/templates/joinRequests.tsx",
  "packages/notifications/src/templates/ownerInvite.tsx",

  // Permissions
  "packages/data/src/constants/roles.ts",
  "packages/data/src/permissions/apps.ts",
  "packages/data/src/permissions/auth.ts",
  "packages/data/src/permissions/blocks.ts",
  "packages/data/src/permissions/care-groups.ts",
  "packages/data/src/permissions/types.ts",

  // Registered apps and devices
  "apps/web/app/.server/appApi.ts",
  "apps/web/app/routes/apps/",
  "packages/api/src/apps/",
  "packages/data/src/db/schema/apps/",
  "packages/data/src/errors/apps.ts",
  "packages/data/src/models/appInvite/",
  "packages/data/src/models/registeredAppGroup/",
  "packages/data/src/services/appCallerService.ts",
  "packages/data/src/services/appGroupService.ts",
  "packages/data/src/services/appInviteService.ts",
  "packages/data/src/services/registeredAppService.ts",
  "packages/notifications/src/templates/appInvite.tsx",

  // The UI kit
  "apps/web/app/components/ui/",
  "packages/ui/src/",

  // AI queue: no code yet; its files go here when built
];

/** Plumbing anyone may use. It imports neither the platform nor a product. */
export const SHARED = [
  "apps/web/app/.server/text.ts",
  "apps/web/app/.server/textChunks.ts",
  "apps/web/app/.server/textPreload.ts",
  "apps/web/app/lib/core/",
  "apps/web/app/lib/i18n/",
  "packages/api/src/callLimits.ts",
  "packages/api/src/dto.ts",
  "packages/api/src/errors.ts",
  "packages/api/src/handler.ts",
  "packages/api/src/inviteTokens.ts",
  "packages/api/src/procedures.ts",
  "packages/api/src/rateLimit.ts",
  "packages/data/src/config.ts",
  "packages/data/src/constants/",
  "packages/data/src/db/",
  "packages/data/src/db/schema/admin/adminAudit.ts",
  "packages/data/src/db/schema/app-shell/language.ts",
  "packages/data/src/db/schema/core/",
  "packages/data/src/db/schema/notifications/",
  "packages/data/src/domain/core/",
  "packages/data/src/domain/documents/fileSeal.ts",
  "packages/data/src/errors/core.ts",
  "packages/data/src/errors/errors.ts",
  "packages/data/src/errors/notifications.ts",
  "packages/data/src/i18n/create.ts",
  "packages/data/src/i18n/labelWords.ts",
  "packages/data/src/i18n/messageKey.ts",
  "packages/data/src/i18n/messageText.ts",
  "packages/data/src/i18n/namespace.ts",
  "packages/data/src/i18n/plainLimit.ts",
  "packages/data/src/i18n/server.ts",
  "packages/data/src/i18n/types.ts",
  "packages/data/src/i18n/words.ts",
  "packages/data/src/logging.ts",
  "packages/data/src/models/adminAuditLog/",
  "packages/data/src/models/base/",
  "packages/data/src/permissions/core.ts",
  "packages/data/src/permissions/notifications.ts",
  "packages/data/src/services/adminAuditService.ts",
  "packages/data/src/services/baseService.ts",
  "packages/data/src/services/emailSuppressionService.ts",
  "packages/data/src/services/invalid.ts",
  "packages/data/src/services/rateLimitService.ts",
  "packages/data/src/services/rateLimiter.ts",
  "packages/data/src/services/removeAll.ts",
  "packages/data/src/services/retryOnDeadlock.ts",
  "packages/data/src/services/types.ts",
  "packages/data/src/services/uploadReceiptService.ts",
  "packages/data/src/services/upserted.ts",
  "packages/data/src/utils/",
  "packages/notifications/src/",
];

const RE_EXPORTS = "an index file: it only re-exports";
const EVERY_TABLE = "walks every table";

/**
 * Files that join every area by design, left outside the check, each with its reason.
 * @type {{ path: string; reason: string }[]}
 */
export const ASSEMBLY = [
  { path: "apps/web/app/.server/", reason: "the server doors join every area" },
  { path: "apps/web/app/lib/app-shell/appUrls.ts", reason: "the link list joins every area's URLs" },
  { path: "apps/web/app/lib/sync/", reason: "the sync engine: its device schema lists every table" },
  { path: "apps/web/app/routes.ts", reason: "the page route list joins every area's routes" },
  { path: "packages/api/src/index.ts", reason: RE_EXPORTS },
  { path: "packages/api/src/router.ts", reason: "the API route list joins every area's procedures" },
  { path: "packages/api/src/sync.ts", reason: "the sync engine: uploads write every synced table" },
  { path: "packages/api/src/syncRegistry.ts", reason: "the sync engine: the list of every synced table" },
  { path: "packages/auth/src/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/constants/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/db/clear.ts", reason: `clearing ${EVERY_TABLE}` },
  { path: "packages/data/src/db/deleteOrder.ts", reason: `the order of deletion ${EVERY_TABLE}` },
  { path: "packages/data/src/db/resetStaging.ts", reason: `the staging reset ${EVERY_TABLE}` },
  { path: "packages/data/src/db/roles/", reason: "the database grants list every table" },
  { path: "packages/data/src/db/schema/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/db/types.ts", reason: "the database's types list every table" },
  { path: "packages/data/src/domain/index.ts", reason: RE_EXPORTS },
  {
    path: "packages/data/src/errors/constants.ts",
    reason:
      "joins every area's errors; a known mix, as it also defines database, model, permission and notification messages of both sides",
  },
  { path: "packages/data/src/errors/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/i18n/en/", reason: "the catalogs hold every area's words" },
  { path: "packages/data/src/i18n/es/", reason: "the catalogs hold every area's words" },
  { path: "packages/data/src/i18n/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/models/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/permissions/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/permissions/permissions.ts", reason: "the table of every area's permissions" },
  { path: "packages/data/src/services/accountDeletionService.ts", reason: `deletion ${EVERY_TABLE}` },
  { path: "packages/data/src/services/databaseCountService.ts", reason: `the count ${EVERY_TABLE}` },
  { path: "packages/data/src/services/demoCopyRegistry.ts", reason: `the demo copy ${EVERY_TABLE}` },
  { path: "packages/data/src/services/demoCopyService.ts", reason: `the demo copy ${EVERY_TABLE}` },
  { path: "packages/data/src/services/exportService.ts", reason: `the export ${EVERY_TABLE}` },
  { path: "packages/data/src/services/index.ts", reason: RE_EXPORTS },
  { path: "packages/data/src/services/recordsDeletionService.ts", reason: `deletion ${EVERY_TABLE}` },
  { path: "packages/data/src/services/retentionService.ts", reason: `retention ${EVERY_TABLE}` },
  { path: "packages/notifications/src/cron.ts", reason: "the scheduled jobs join every area's" },
  { path: "packages/notifications/src/index.ts", reason: RE_EXPORTS },
  { path: "packages/notifications/src/jobs.ts", reason: "the job list joins every area's jobs" },
  { path: "packages/notifications/src/registry.ts", reason: "the mail list joins every area's emails" },
];

/**
 * A product's files inside a platform or shared folder; everywhere else a file is the default
 * product's with no entry.
 * @type {Record<string, string[]>}
 */
export const PRODUCTS = {
  caretook: [
    "packages/auth/src/connectorAuthorize.ts",
    "packages/auth/src/connectorToken.ts",
    "packages/auth/src/connectors.ts",
    // An area's tables are its own, though `db/` around them is shared.
    "packages/data/src/db/schema/",
    "packages/notifications/src/calendarCron.ts",
    "packages/notifications/src/dosePush.ts",
    "packages/notifications/src/firstAccount.ts",
    "packages/notifications/src/health.ts",
    "packages/notifications/src/push/dosePushDue.ts",
    "packages/notifications/src/reminders.ts",
    "packages/notifications/src/removePasskeys.ts",
    "packages/notifications/src/staffPush.ts",
    "packages/notifications/src/templates/assistantsRequested.tsx",
    "packages/notifications/src/templates/contactMessage.tsx",
    "packages/notifications/src/templates/demoLink.tsx",
    "packages/notifications/src/templates/problemReport.tsx",
    "packages/notifications/src/templates/reminders.tsx",
    "packages/notifications/src/templates/staffGroupChange.tsx",
    "packages/notifications/src/templates/waitlistInvite.tsx",
  ],
};

/**
 * Every entry with its side.
 * @type {{ path: string; side: Side }[]}
 */
export const ENTRIES = [
  ...PLATFORM.map((path) => ({ path, side: "platform" })),
  ...SHARED.map((path) => ({ path, side: "shared" })),
  ...ASSEMBLY.map(({ path }) => ({ path, side: "assembly" })),
  ...Object.entries(PRODUCTS).flatMap(([side, paths]) => paths.map((path) => ({ path, side }))),
];

const SIDES = new Map(ENTRIES.map(({ path, side }) => [path, side]));

/**
 * The side a file is on.
 * @param {string} path from the repo root, with forward slashes
 * @returns {Side}
 */
export function sideOf(path) {
  const exact = SIDES.get(path);
  if (exact) return exact;
  for (let end = path.lastIndexOf("/"); end > 0; end = path.lastIndexOf("/", end - 1)) {
    const side = SIDES.get(path.slice(0, end + 1));
    if (side) return side;
  }
  return DEFAULT_PRODUCT;
}

/**
 * Whether a file on one side may import a file on another.
 * @param {Side} from the importer's
 * @param {Side} to
 */
export function mayImport(from, to) {
  if (from === to || from === "assembly" || to === "assembly") return true;
  if (from === "shared") return false;
  // The platform and the products use shared; only a product uses the platform.
  return to === "shared" || (from !== "platform" && to === "platform");
}

/** Whether a path is app or package source, whichever side it is on. */
export const isSource = (/** @type {string} */ path) =>
  /^(packages\/[^/]+\/src|apps\/web\/app)\//.test(path) && !path.includes("/node_modules/");

/** Whether a file's imports are checked: source, but no test, test world or helper, `.d.ts` or seed. */
export const isChecked = (/** @type {string} */ path) =>
  isSource(path) &&
  !/\.test\.tsx?$|World\.tsx?$|\.d\.ts$|\/(testing|filesTesting)\.ts$/.test(path) &&
  !path.startsWith("packages/data/src/db/seeds/");
