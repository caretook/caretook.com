import { ADMIN_ERRORS } from "./admin";
import { APPOINTMENTS_ERRORS } from "./appointments";
import { APPS_ERRORS } from "./apps";
import { AUTH_ERRORS } from "./auth";
import { BOOKLET_ERRORS } from "./booklet";
import { CALENDARS_ERRORS } from "./calendars";
import { CARE_GROUPS_ERRORS } from "./care-groups";
import { CARE_PERIODS_ERRORS } from "./care-periods";
import { CONNECTORS_ERRORS } from "./connectors";
import { CORE_ERRORS } from "./core";
import { DOCUMENTS_ERRORS } from "./documents";
import { LIVE_NOTES_ERRORS } from "./live-notes";
import { MARKETING_ERRORS } from "./marketing";
import { MEDICATIONS_ERRORS } from "./medications";
import { NOTIFICATIONS_ERRORS } from "./notifications";
import { PROFILES_ERRORS } from "./profiles";
import { PROVIDERS_ERRORS } from "./providers";
import { SEARCH_ERRORS } from "./search";
import { SYNC_ERRORS } from "./sync";
import { TAGS_ERRORS } from "./tags";
import { TODOS_ERRORS } from "./todos";
import { TIMELINE_ERRORS } from "./timeline";

// Each area's errors are in its own part (`./<area>.ts`); this file only joins them, and defines none of an area's.
// Codes must be unique across parts (errors.test.ts).
export const ERRORS = {
  error: {
    message: "An error occurred",
  },
  ...ADMIN_ERRORS,
  ...APPOINTMENTS_ERRORS,
  ...APPS_ERRORS,
  ...AUTH_ERRORS,
  ...BOOKLET_ERRORS,
  ...CALENDARS_ERRORS,
  ...CARE_GROUPS_ERRORS,
  ...CARE_PERIODS_ERRORS,
  ...CONNECTORS_ERRORS,
  ...CORE_ERRORS,
  ...DOCUMENTS_ERRORS,
  ...LIVE_NOTES_ERRORS,
  ...MARKETING_ERRORS,
  ...MEDICATIONS_ERRORS,
  ...NOTIFICATIONS_ERRORS,
  ...PROFILES_ERRORS,
  ...PROVIDERS_ERRORS,
  ...SEARCH_ERRORS,
  ...SYNC_ERRORS,
  ...TAGS_ERRORS,
  ...TODOS_ERRORS,
  ...TIMELINE_ERRORS,
} as const;

export const ERROR_KEYS = Object.keys(ERRORS) as (keyof typeof ERRORS)[];
