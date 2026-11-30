import { defineNamespace } from "../../namespace";
import { role, roleChanges, roleDescription, roleGroup, roleInProse, roleSees } from "./roles";
import { medicationType, medicationTypeBadge, medicationTypeGroup } from "./medicationTypes";
import { medicationForm, medicationStatus, stopReason, medicationField, doseStatus } from "./medications";
import { vital, vitalShort, vitalField, bristol } from "./vitals";
import { entryKind, entryKinds } from "./timeline";
import { quickEntryKind } from "./assistant";
import { searchKind, searchCount } from "./search";
import { conditionStatus, conditionField, conditionChange } from "./conditions";
import { allergySeverity } from "./allergies";
import { codeStatus, insuranceRank, sharedField } from "./profiles";
import { providerType, providerTypes } from "./providers";
import { periodType, periodTypeShort, periodTypeNow } from "./carePeriods";
import { repeatPreset, repeatUnit } from "./appointments";
import { reminderLead } from "./calendars";
import { filterAny, filterName, todoView, todoViewChip, todoWho } from "./filters";

// What the fixed values are called: one map per enum, keyed by the value, so a label's key is
// `<map>.<value>` (`t("medicationForm.tablet")`). Each area's maps are plain values in a module of their own,
// which is what code reads (`@caretook/data/labels/<area>`, `labelWords`): this brings every one, so only the
// server, the tests and the Spanish chunk import it. The English maps elsewhere (`FORM_LABELS`, `GROUP_ROLES`,
// `KIND_META`) read the modules, for what stays English: staff pages, the connector, audits.
export const labels = defineNamespace("labels", {
  role,
  roleDescription,
  roleGroup,
  roleInProse,
  roleSees,
  roleChanges,
  medicationType,
  medicationTypeBadge,
  medicationTypeGroup,
  medicationForm,
  medicationStatus,
  stopReason,
  medicationField,
  doseStatus,
  vital,
  vitalShort,
  vitalField,
  bristol,
  entryKind,
  entryKinds,
  quickEntryKind,
  searchKind,
  searchCount,
  conditionStatus,
  conditionField,
  conditionChange,
  allergySeverity,
  codeStatus,
  insuranceRank,
  sharedField,
  providerType,
  providerTypes,
  periodType,
  periodTypeShort,
  periodTypeNow,
  repeatPreset,
  repeatUnit,
  reminderLead,
  filterName,
  filterAny,
  todoWho,
  todoView,
  todoViewChip,
});
