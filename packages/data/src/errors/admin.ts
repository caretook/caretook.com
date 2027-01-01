import { STAFF_REFUSAL_MESSAGES } from "../constants/staffRefusals";

export const ADMIN_ERRORS = {
  "staffGroupService:staffOnly": {
    message: "Only Caretook staff can do that",
    statusCode: 403,
  },
  "adminAuditService:invalid": {
    message: "The audit entry is invalid",
    statusCode: 400,
  },
  "staff:notAllowed": {
    message: "Your staff role doesn't allow that",
    statusCode: 403,
  },
  "adminGrant:unknownAddress": {
    message: "No account has that email address",
    statusCode: 404,
  },
  "adminGrant:noPasskey": {
    message: "The account needs a passkey first: add one in Account settings, Sign-in, then run this again",
    statusCode: 409,
  },
  "adminGrant:invalidRole": {
    message: "The role must be admin or support",
    statusCode: 400,
  },
  // `pnpm admin:first-account`, run by the team only: no screen shows these.
  "firstAccount:demo": {
    message: "Refusing: the demo needs no access code (its start page makes accounts)",
  },
  "firstAccount:staffExists": {
    message: "Refusing: a staff account exists, so staff make access codes in /admin",
  },
  "firstAccount:noAddress": {
    message: "Set FIRST_ACCOUNT_EMAIL: who gets the code",
  },
  "firstAccount:noAppUrl": {
    message: "Set APP_URL: the email's link is built from it",
  },
  "firstAccount:lock": {
    message: "Failed to lock the first account's code",
  },
  // `pnpm admin:remove-passkeys`, run by the team only: no screen shows these.
  "passkeyRecovery:noReason": {
    message: "Say why: the audit log keeps it",
  },
  "passkeyRecovery:unknownAddress": {
    message: "No account has that email address",
  },
  "passkeyRecovery:notStaff": {
    message: "Refusing: only for staff accounts. Anyone else signs in with an emailed link",
  },
  "passkeyRecovery:noPasskey": {
    message:
      "The account has no passkey, no session signed in with one and no assistant connected: nothing changed",
  },
  "passkeyRecovery:notClean": {
    message: "The passkeys are off, but the later looks failed or kept finding more: run it again",
  },
  "passkeyRecovery:noAppUrl": {
    message: "Set APP_URL: the email's link is built from it",
  },
  "passkeyRecovery:noSupportEmail": {
    message: "Set SUPPORT_EMAIL: the email says to write to it",
  },
  "accountAdmin:invalid": {
    message: "Check the form and try again",
    statusCode: 400,
  },
  "accountAdmin:notFound": {
    message: "No account has that id",
    statusCode: 404,
  },
  "accountAdmin:sessionNotFound": {
    message: "That session has already ended",
    statusCode: 404,
  },
  "accountAdmin:alreadyVerified": {
    message: "That address is already confirmed",
    statusCode: 409,
  },
  "accountAdmin:query": {
    message: "Failed to read the account",
  },
  // 409, not 403: the page shows the message as it is.
  "accountAdmin:self": {
    message: STAFF_REFUSAL_MESSAGES.self,
    statusCode: 409,
  },
  "accountAdmin:lastAdmin": {
    message: STAFF_REFUSAL_MESSAGES.lastAdmin,
    statusCode: 409,
  },
  "accountAdmin:unknownRole": {
    message: STAFF_REFUSAL_MESSAGES.unknownRole,
    statusCode: 400,
  },
  "accountAdmin:unchanged": {
    message: STAFF_REFUSAL_MESSAGES.unchanged,
    statusCode: 409,
  },
  "accountAdmin:noPasskey": {
    message: STAFF_REFUSAL_MESSAGES.noPasskey,
    statusCode: 409,
  },
  "accountAdmin:alreadyDisabled": {
    message: "That account is already disabled",
    statusCode: 409,
  },
  "accountAdmin:notDisabled": {
    message: "That account isn't disabled",
    statusCode: 409,
  },
  "accountAdmin:disabled": {
    message: "That account is disabled. Re-enable it first.",
    statusCode: 409,
  },
  "staffDeletionService:staffAccount": {
    message: "That's a staff account. Remove its staff role first.",
    statusCode: 409,
  },
  "staffDeletionService:wrongEmail": {
    message: "Type the account's email to delete it",
    statusCode: 400,
  },
  "staffDeletionService:notDeleted": {
    message: "That account hasn't been deleted",
    statusCode: 409,
  },
  "staffDeletionService:tryAgain": {
    message: "Someone was changing the same records, so nothing was deleted. Run it again.",
    statusCode: 409,
  },
  "staffDeletionService:db": {
    message: "Failed to read whether the account was deleted",
  },
  "groupAdminService:notFound": {
    message: "Care group not found",
    statusCode: 404,
  },
  "groupAdminService:notMember": {
    message: "That person isn't in this care group",
    statusCode: 404,
  },
  "groupAdminService:invalid": {
    message: "Check the form and try again",
    statusCode: 400,
  },
  "groupAdminService:hasOwner": {
    message: "This care group already has an owner. Staff can invite an owner only into a group with none.",
    statusCode: 409,
  },
  "groupAdminService:unchanged": {
    message: "They already have that role.",
    statusCode: 409,
  },
  // 409, not 403: the page shows the message as it is.
  "groupAdminService:staffMember": {
    message: "Staff accounts can't be made a group's owner or admin here",
    statusCode: 409,
  },
  "settings:signupClosed": {
    message: "This isn't available right now. Try again later.",
    statusCode: 403,
  },
  "settings:unknownKey": {
    message: "There's no such setting",
    statusCode: 404,
  },
  "settings:invalid": {
    message: "Check the setting's value",
    statusCode: 400,
  },
  "settings:noReason": {
    message: "Say why you're changing it",
    statusCode: 400,
  },
  "dbAccess:unknownAddress": {
    message: "No account has that email address",
    statusCode: 404,
  },
  "dbAccess:notStaff": {
    message: "Only an enabled staff account can get database access",
    statusCode: 403,
  },
  "dbAccess:invalidHours": {
    message: "Database access lasts 1 to 24 hours",
    statusCode: 400,
  },
  "dbAccess:invalidReason": {
    message: "Database access needs a reason, 1 to 500 characters",
    statusCode: 400,
  },
  "dbAccess:invalidCaseId": {
    message: "Database access needs a case id, 1 to 100 characters on one line",
    statusCode: 400,
  },
  "dbAccess:failed": {
    message: "Failed to change database access",
  },
  "jobRunModel:record": {
    message: "Failed to record the job's run",
  },
  "jobRunModel:list": {
    message: "Failed to read the job runs",
  },
  "serverErrorCountModel:record": {
    message: "Failed to count the server error",
  },
  "serverErrorCountModel:since": {
    message: "Failed to read the server error counts",
  },
  "healthReadsModel:replicationSlot": {
    message: "Failed to read the replication slot",
  },
  "problemReportService:invalid": {
    message: "Check the report and try again",
    statusCode: 400,
  },
  "problemReportService:pictureTooLarge": {
    message: "This picture is too large",
    statusCode: 400,
  },
  // No key to seal or open it with.
  "problemReportService:pictureUnavailable": {
    message: "Pictures can't be sent or opened right now",
    statusCode: 409,
  },
  "problemReportService:query": {
    message: "Failed to read or write the problem reports",
  },
  "problemReportStaffService:invalid": {
    message: "Check the form and try again",
    statusCode: 400,
  },
  "problemReportStaffService:notFound": {
    message: "No problem report has that id",
    statusCode: 404,
  },
  "problemReportStaffService:noPicture": {
    message: "That report has no picture",
    statusCode: 404,
  },
  "usageEventService:query": {
    message: "Failed to store the usage events",
  },
  "usageReportService:query": {
    message: "Failed to read the usage report",
  },
  "pageCountService:record": {
    message: "Failed to count the page view",
  },
  "pageCountService:summary": {
    message: "Failed to read the page view counts",
  },
  "databaseCountService:summary": {
    message: "Failed to read the database counts",
  },
  "pushSubscriptionService:invalid": {
    message: "This device can't get notifications",
    statusCode: 400,
  },
  "pushSubscriptionService:query": {
    message: "Failed to read or write the device's notifications",
  },
  "adminAuditLogModel:insert": {
    message: "Failed to record the audit entry",
  },
  "adminAuditLogModel:search": {
    message: "Failed to search the audit log",
  },
  "adminAuditLogModel:actors": {
    message: "Failed to list the audit log's staff",
  },
  "groupDirectoryModel:search": {
    message: "Failed to search care groups",
  },
  "groupDirectoryModel:owners": {
    message: "Failed to list the care groups' owners",
  },
  "groupDirectoryModel:list": {
    message: "Failed to look up the care groups",
  },
  "groupDirectoryModel:get": {
    message: "Failed to look up the care group",
  },
  "groupDirectoryModel:members": {
    message: "Failed to list the care group's members",
  },
  "groupDirectoryModel:activity": {
    message: "Failed to count the care group's activity",
  },
  "appSettingModel:all": {
    message: "Failed to read the settings",
  },
  "appSettingModel:get": {
    message: "Failed to read the setting",
  },
  "appSettingModel:put": {
    message: "Failed to save the setting",
  },
} as const;
