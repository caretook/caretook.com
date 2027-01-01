import * as baseService from "./baseService";
export { baseService };

import * as userService from "./userService";
export { userService };

import * as careGroupService from "./careGroupService";
export { careGroupService };

import * as careGroupMemberService from "./careGroupMemberService";
export { careGroupMemberService };

import * as careRecipientService from "./careRecipientService";
export { careRecipientService };

import * as careGroupInviteService from "./careGroupInviteService";
export { careGroupInviteService };
export type { InviteEmail, InviteMailer } from "./careGroupInviteService";

import * as timelineEntryService from "./timelineEntryService";
export { timelineEntryService };

import * as noteDocumentService from "./noteDocumentService";
export { noteDocumentService };

import * as undoAddService from "./undoAddService";
export { undoAddService };
export type { UndoAddKind } from "./undoAddService";

import * as providerService from "./providerService";
export { providerService };

import * as entryProviderService from "./entryProviderService";
export { entryProviderService };

import * as legalAcceptanceService from "./legalAcceptanceService";
export { legalAcceptanceService };

import * as careGroupConsentService from "./careGroupConsentService";
export { careGroupConsentService };

import * as joinRequestService from "./joinRequestService";
export { joinRequestService };
export type { JoinMailer, JoinNotice, JoinRecipient } from "./joinRequestService";
import * as accessCodeService from "./accessCodeService";
export { accessCodeService };

import * as staffGroupService from "./staffGroupService";
export { staffGroupService };
export type { StaffGroupInput } from "./staffGroupService";
import * as medicationService from "./medicationService";
export { medicationService };
export type { MedicationCreateOptions, MedicationWriteOptions } from "./medicationService";

import * as waitlistService from "./waitlistService";
export { waitlistService };
export type { JoinResult, WaitlistInviteEmail, WaitlistInviteMailer } from "./waitlistService";

import * as contactMessageService from "./contactMessageService";
export { contactMessageService };
export type { ContactMailer, SendResult } from "./contactMessageService";

import * as careRecipientDetailsService from "./careRecipientDetailsService";
export { careRecipientDetailsService };

import * as careRecipientHomeService from "./careRecipientHomeService";
export { careRecipientHomeService };
export { careRecipientHomeZSchema } from "./careRecipientHomeService";

import * as emergencyContactService from "./emergencyContactService";
export { emergencyContactService };
import * as emergencyListService from "./emergencyListService";
export { emergencyListService };

import * as userContactService from "./userContactService";
export { userContactService };

import * as memberSharingService from "./memberSharingService";
export { memberSharingService };
import * as medicationPassService from "./medicationPassService";
export { medicationPassService };
export type { PassWriteOptions } from "./medicationPassService";

import * as recipientAllergyService from "./recipientAllergyService";
export { recipientAllergyService };

// Not in `services` below: it reads several tables and has no model of its own.
import * as searchService from "./searchService";
export { searchService };
export type { SearchHit, SearchOptions, SearchResult } from "./searchService";
import * as carePeriodService from "./carePeriodService";
export { carePeriodService };

import * as adminAuditService from "./adminAuditService";
export { adminAuditService };
export type { AuditEntryInput } from "./adminAuditService";
export { auditActorId, staffRefusal } from "./staffAccess";
import * as adminGrantService from "./adminGrantService";
export { adminGrantService };
import * as firstAccountService from "./firstAccountService";
export { firstAccountService };
import * as passkeyRecoveryService from "./passkeyRecoveryService";
export { passkeyRecoveryService };
// Not in `services` below: it reads several tables and has no model of its own.
import * as accountAdminService from "./accountAdminService";
export { accountAdminService };
export type { AccountMailer, AccountMailUser } from "./accountAdminService";

import * as groupAdminService from "./groupAdminService";
export type { StaffGroupChange, StaffGroupMailer, StaffGroupNotice } from "./groupAdminService";
export { groupAdminService };
import * as appSettingService from "./appSettingService";
export { appSettingService };
// Not in `services` below: `pnpm db:access` only (database roles, not a table).
import * as dbAccessService from "./dbAccessService";
export { dbAccessService };
export type { GrantResult as DbAccessGrant, PersonalRole } from "./dbAccessService";
// Not in `services`: `pnpm auth:rotate-jwks` only (Better Auth's jwks table).
import * as authKeysService from "./authKeysService";
export { authKeysService };

// Not in `services`: no model behind it (shared rate limits).
import * as rateLimitService from "./rateLimitService";
export { rateLimitService };
export type { RateLimiter, RateLimitStore } from "./rateLimiter";
export { createRateLimiter, defaultStore, memoryStore, postgresStore } from "./rateLimiter";
// Not in `services`: no model behind it (Better Auth's expired sessions, tokens and clients).
import * as retentionService from "./retentionService";
export { retentionService };
// Not in `services`: no model behind it (which uploaded changes were applied).
import * as uploadReceiptService from "./uploadReceiptService";
export { uploadReceiptService };
export type { RetentionPurged } from "./retentionService";
// Not in `services`: no model behind it (suppressed addresses).
import * as emailSuppressionService from "./emailSuppressionService";
export { emailSuppressionService };

export type * from "./types";

import * as todoService from "./todoService";
export { todoService };

import * as connectorGrantService from "./connectorGrantService";
export { connectorGrantService };
export type {
  ConnectorConnectionView,
  ConnectorGrantView,
  GrantGroup,
  ValidateToken,
  ValidatedToken,
  VerifiedConnection,
  VerifiedGroup,
} from "./connectorGrantService";

import * as appCallerService from "./appCallerService";
export { appCallerService };
export type { AppCaller } from "./appCallerService";

import * as assistantRequestService from "./assistantRequestService";
export { assistantRequestService };
export type {
  AssistantRequestMailer,
  AssistantRequestNotice,
  AssistantRequestView,
} from "./assistantRequestService";

import * as connectorImportService from "./connectorImportService";
export { connectorImportService };
export type {
  ImportAnswer as ConnectorImportAnswer,
  ImportItem as ConnectorImportItem,
  ImportLink as ConnectorImportLink,
  ImportOptions as ConnectorImportOptions,
  ImportResult as ConnectorImportResult,
  ImportWritten as ConnectorImportWritten,
} from "./connectorImportService";

// Not in `services`: it deletes records of many kinds through their own services.
import * as connectorImportUndoService from "./connectorImportUndoService";
export { connectorImportUndoService };
export type {
  UndoAnswer as ConnectorImportUndoAnswer,
  UndoKeptReason as ConnectorImportUndoKeptReason,
  UndoResult as ConnectorImportUndoResult,
  UndoableImport as ConnectorUndoableImport,
} from "./connectorImportUndoService";

// Not in `services`: no model of its own (assistant actions through connectors).
import * as assistantActionService from "./assistantActionService";
export { assistantActionService };
export type {
  RunOptions as AssistantRunOptions,
  RunResult as AssistantRunResult,
} from "./assistantActionService";

import * as recipientConditionService from "./recipientConditionService";
export { recipientConditionService };

import * as medicationConditionService from "./medicationConditionService";
export { medicationConditionService };
export type { SetMedicationConditionsInput } from "./medicationConditionService";
export type { SetConditionManagersInput } from "./recipientConditionService";

import * as appointmentSeriesService from "./appointmentSeriesService";
export { appointmentSeriesService };
export type { SeriesWriteOptions } from "./appointmentSeriesService";
import * as seriesEditService from "./seriesEditService";
export { seriesEditService };
export type { SeriesEditInput, SeriesEditResult } from "./seriesEditService";

import * as calendarSettingService from "./calendarSettingService";
export { calendarSettingService };
export type { CalendarSettingsView } from "./calendarSettingService";

import * as calendarFeedService from "./calendarFeedService";
export { calendarFeedService };
export type { CalendarFeed } from "./calendarFeedService";
import * as reminderOverrideService from "./reminderOverrideService";
export { reminderOverrideService };
export type { ReminderChoice } from "./reminderOverrideService";
// Not in `services`: no model behind it (a group's due doses, read from several).
import * as dueDosesService from "./dueDosesService";
export { dueDosesService };
import * as calendarReminderService from "./calendarReminderService";
export { calendarReminderService };
export type { DosePushGroup, ReminderGroupInputs } from "./calendarReminderService";
export { retryOnDeadlock } from "./retryOnDeadlock";
// Google Calendar: no model (system-only tables).
import * as googleConnectionService from "./googleConnectionService";
export { googleConnectionService };
import * as googleCleanupService from "./googleCleanupService";
export { googleCleanupService };
export type { CleanupSummary } from "./googleCleanupService";
import * as calendarSyncService from "./calendarSyncService";
export { calendarSyncService };
export type { PushResult, SyncRunSummary, SyncTarget } from "./calendarSyncService";
// Google Calendar pull: applies members' changes through the services.
import * as calendarPullService from "./calendarPullService";
export { calendarPullService };
export type { PullResult, PullSweepSummary } from "./calendarPullService";
import * as symptomTypeService from "./symptomTypeService";
export { symptomTypeService };
export type { BackfillSummary as SymptomBackfillSummary } from "./symptomTypeService";

import * as entryTodoService from "./entryTodoService";
export { entryTodoService };

import * as tagService from "./tagService";
export { tagService };
import * as recordTagService from "./recordTagService";
export { recordTagService };

import * as groupLimitService from "./groupLimitService";
export { groupLimitService };
import * as demoCopyService from "./demoCopyService";
export { demoCopyService };

// Not in `services`: it reads many tables and has no model of its own.
import * as exportService from "./exportService";
export { exportService };
export type { AccountExport } from "./exportService";

// Not in `services`: it works across several tables and has no model of its own.
import * as accountDeletionService from "./accountDeletionService";
export { accountDeletionService };
export * as recordsDeletionService from "./recordsDeletionService";
export * as staffDeletionService from "./staffDeletionService";

import * as entryMemberService from "./entryMemberService";
export { entryMemberService };

import * as entryNeedService from "./entryNeedService";
export { entryNeedService };

import * as groupRoleService from "./groupRoleService";
export { groupRoleService };

import * as seriesRoleService from "./seriesRoleService";
export { seriesRoleService };

import * as documentService from "./documentService";
export { documentService };
export type {
  AssistantFile,
  DocumentBeginInput,
  DocumentTextInput,
  DocumentUpdateInput,
} from "./documentService";
export { documentBeginZSchema, documentTextZSchema, documentUpdateZSchema } from "./documentService";

// Not in `services`: the daily purge, across every group as the system.
import * as documentPurgeService from "./documentPurgeService";
export { documentPurgeService };
export type { PurgeResult as DocumentPurgeResult } from "./documentPurgeService";

// Not in `services`: no model behind it (problem reports, the system's only).
import * as problemReportService from "./problemReportService";
export { problemReportService };
export type { ProblemReportMailer } from "./problemReportService";

// Not in `services`: the same reports, as staff reach them.
import * as problemReportStaffService from "./problemReportStaffService";
export { problemReportStaffService };

// Not in `services`: no model behind it (apps that sign people in with Caretook, the system's only).
import * as registeredAppService from "./registeredAppService";
export { registeredAppService };
export type { AppClientIssuer, PublicRegisteredApp, RegisteredAppSummary } from "./registeredAppService";

// Not in `services`: invites to make an account in an app's name (the system's only).
import * as appInviteService from "./appInviteService";
export { appInviteService };
export type { AppInviteEmail, AppInviteMailer } from "./appInviteService";

// Not in `services`: care groups as a registered app sees them, and roles there (the system's only).
import * as appGroupService from "./appGroupService";
export { appGroupService };
export type { AppGroupPerson, AppGroupView, AppRole } from "./appGroupService";

// Not in `services`: usage events, recorded for the signed-in person (the system's only).
import * as usageEventService from "./usageEventService";
export { usageEventService };
// Not in `services`: the usage report, as staff read it.
import * as usageReportService from "./usageReportService";
export { usageReportService };
export type { UsageReport } from "./usageReportService";
// Not in `services`: no model behind it (daily totals of public page views, the system's only).
import * as databaseCountService from "./databaseCountService";
export { databaseCountService };
export type { DatabaseCounts } from "./databaseCountService";

import * as pageCountService from "./pageCountService";
export { pageCountService };
export type { PageCountReport } from "./pageCountService";
// Not in `services`: no model behind it (the devices staff turned notifications on for, the system's only).
import * as pushSubscriptionService from "./pushSubscriptionService";
export { pushSubscriptionService };

import * as entryEventService from "./entryEventService";
export { entryEventService };

import * as entryMedicationService from "./entryMedicationService";
export { entryMedicationService };

import * as printedSheetService from "./printedSheetService";
export { printedSheetService };

import * as sheetChoiceService from "./sheetChoiceService";
export { sheetChoiceService };

import * as contactMemberService from "./contactMemberService";
export { contactMemberService };
import * as providerPlaceService from "./providerPlaceService";
export { providerPlaceService };
