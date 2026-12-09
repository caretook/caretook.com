// @ts-check
// The text guard's lists (`textGuard`, plugin.mjs): eslint-plugin-i18next's rule on the files whose
// words are in the catalogs. It says nothing inside an ALL_CAPS variable, so don't name a component so.
import entries from "./translated/entries.mjs";
import events from "./translated/events.mjs";
import todos from "./translated/todos.mjs";
import medications from "./translated/medications.mjs";
import frame from "./translated/frame.mjs";
import providers from "./translated/providers.mjs";
import profile from "./translated/profile.mjs";
import settings from "./translated/settings.mjs";
import medicationPages from "./translated/medicationPages.mjs";
import jot from "./translated/jot.mjs";
import timeline from "./translated/timeline.mjs";
import entryPage from "./translated/entryPage.mjs";
import timelineForms from "./translated/timelineForms.mjs";
import planner from "./translated/planner.mjs";
import members from "./translated/members.mjs";
import joining from "./translated/joining.mjs";
import search from "./translated/search.mjs";
import booklet from "./translated/booklet.mjs";
import entryWords from "./translated/entryWords.mjs";
import carePeriods from "./translated/carePeriods.mjs";
import providerParts from "./translated/providerParts.mjs";
import profilePages from "./translated/profilePages.mjs";
import medicationPrint from "./translated/medicationPrint.mjs";
import timelineToday from "./translated/timelineToday.mjs";
import todoPages from "./translated/todoPages.mjs";
import groupSettings from "./translated/groupSettings.mjs";
import setup from "./translated/setup.mjs";
import connections from "./translated/connections.mjs";
import groupPages from "./translated/groupPages.mjs";
import accountSettings from "./translated/accountSettings.mjs";
import marketing from "./translated/marketing.mjs";
import entrySections from "./translated/entrySections.mjs";
import timelineFilters from "./translated/timelineFilters.mjs";
import connectPage from "./translated/connectPage.mjs";
import publicForms from "./translated/publicForms.mjs";
import bookletLogs from "./translated/bookletLogs.mjs";
import emergencySheet from "./translated/emergencySheet.mjs";
import visitPrepSheet from "./translated/visitPrepSheet.mjs";
import jotHelp from "./translated/jotHelp.mjs";
import emails from "./translated/emails.mjs";

/** The files that are translated: their words come from the catalogs. An area adds its own to its list in translated/. */
export const TRANSLATED_FILES = [
  "apps/web/app/components/ui/**/*.{ts,tsx}",
  "apps/web/app/components/i18n/**/*.{ts,tsx}",
  "apps/web/app/routes/sign-in.tsx",
  "apps/web/app/routes/sign-out.tsx",
  "apps/web/app/routes/account/AuthCard.tsx",
  "apps/web/app/routes/account/TwoFactorStep.tsx",
  ...entries,
  ...events,
  ...todos,
  ...medications,
  ...frame,
  ...providers,
  ...profile,
  ...settings,
  ...medicationPages,
  ...jot,
  ...timeline,
  ...entryPage,
  ...timelineForms,
  ...planner,
  ...members,
  ...joining,
  ...search,
  ...booklet,
  ...entryWords,
  ...carePeriods,
  ...providerParts,
  ...profilePages,
  ...medicationPrint,
  ...timelineToday,
  ...todoPages,
  ...groupSettings,
  ...setup,
  ...connections,
  ...groupPages,
  ...accountSettings,
  ...marketing,
  ...entrySections,
  ...timelineFilters,
  ...connectPage,
  ...publicForms,
  ...bookletLogs,
  ...emergencySheet,
  ...visitPrepSheet,
  ...jotHelp,
  ...emails,
];

/** The attributes that hold words people read or hear. */
export const WORD_ATTRIBUTES = [
  "aria-label",
  "aria-description",
  "placeholder",
  "title",
  "alt",
  "label",
  "busyLabel",
  "description",
];
