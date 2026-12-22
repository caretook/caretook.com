import type { Tool } from "../registry";

import { addMedication } from "./addMedication";
import { addCarePeriod, listCarePeriods, removeCarePeriod, updateCarePeriod } from "./carePeriods";
import { addProvider } from "./addProvider";
import { cancelEvent } from "./cancelEvent";
import { removeCondition, setConditionProviders } from "./conditionWrites";
import { listFiles, viewFile } from "./files";
import { groupOverview } from "./groupOverview";
import { importRecords } from "./importRecords";
import { listImports, undoImport } from "./imports";
import { listGroups } from "./listGroups";
import { addLabResults } from "./labResults";
import { latestVitals } from "./latestVitals";
import { listLabResults } from "./listLabResults";
import { listMedications } from "./listMedications";
import { listProviders } from "./listProviders";
import { listTags } from "./listTags";
import { listTodos } from "./listTodos";
import { listTimeline } from "./listTimeline";
import { addMedTime, listMedTimes, removeMedTime, restoreMedTime, updateMedTime } from "./medTimes";
import { logNutrition } from "./nutrition";
import { logPastDoses } from "./logPastDoses";
import {
  addAllergy,
  markNoKnownAllergies,
  removeAllergy,
  updateAllergy,
  updateRecipientProfile,
} from "./profileWrites";
import { recipientProfile } from "./recipientProfile";
import { search } from "./search";
import { taggedItems } from "./taggedItems";
import { tagRecord, untagRecord } from "./tagWrites";
import { doseSchedule } from "./doseSchedule";
import {
  addOutsideContact,
  listOutsideContacts,
  removeOutsideContact,
  updateOutsideContact,
} from "./outsideContacts";
import { emergencyContacts, setEmergencyContacts } from "./emergencyContacts";
import { pastDoses } from "./pastDoses";
import { removeProvider, updateProvider } from "./providerWrites";
import { todaysDoses } from "./todaysDoses";
import { upcoming } from "./upcoming";
import { updateMedication } from "./updateMedication";
import {
  addCondition,
  addEvent,
  addNote,
  addTodo,
  appendToEntry,
  givePass,
  logDose,
  logSymptom,
  logVitals,
  resolveCondition,
  updateCondition,
  updateEntry,
} from "./writes";

// Every connector tool, in the order tools/list shows them. Reads first,
// then writes; a new tool adds one line at the end of its group.
export const CONNECTOR_TOOLS: readonly Tool[] = [
  // Reads
  listGroups,
  groupOverview,
  listTimeline,
  latestVitals,
  listLabResults,
  search,
  listMedications,
  todaysDoses,
  doseSchedule,
  pastDoses,
  upcoming,
  listTodos,
  listProviders,
  recipientProfile,
  listTags,
  taggedItems,
  listOutsideContacts,
  listMedTimes,
  listCarePeriods,
  emergencyContacts,
  listImports,
  listFiles,
  viewFile,
  // Writes
  logVitals,
  logSymptom,
  logNutrition,
  logDose,
  givePass,
  logPastDoses,
  addNote,
  addLabResults,
  addEvent,
  addTodo,
  appendToEntry,
  updateEntry,
  addCondition,
  updateCondition,
  resolveCondition,
  addProvider,
  addMedication,
  updateMedication,
  tagRecord,
  untagRecord,
  updateRecipientProfile,
  addAllergy,
  updateAllergy,
  removeAllergy,
  markNoKnownAllergies,
  updateProvider,
  removeProvider,
  removeCondition,
  setConditionProviders,
  addOutsideContact,
  updateOutsideContact,
  removeOutsideContact,
  addMedTime,
  updateMedTime,
  cancelEvent,
  addCarePeriod,
  updateCarePeriod,
  removeCarePeriod,
  setEmergencyContacts,
  removeMedTime,
  restoreMedTime,
  importRecords,
  undoImport,
];
