// The Spanish the app's screens need besides: one lazy chunk, named after this file.
import { labels as labelsEnglish } from "../en/labels";
import labels from "./labels";
import planText from "./planText";
import passText from "./passText";
import medicationText from "./medicationText";
import conditionText from "./conditionText";
import vitalText from "./vitalText";
import nutritionText from "./nutritionText";
import visitText from "./visitText";
import careText from "./careText";
import shellText from "./shellText";
import importText from "./importText";
import tallyText from "./tallyText";
import findText from "./findText";
import entries from "./entries";
import events from "./events";
import todos from "./todos";
import tags from "./tags";
import medications from "./medications";
import frame from "./frame";
import shellPages from "./shellPages";
import providers from "./providers";
import profile from "./profile";
import settings from "./settings";
import medicationPages from "./medicationPages";
import jot from "./jot";
import timeline from "./timeline";
import entryPage from "./entryPage";
import entryMembers from "./entryMembers";
import timelineForms from "./timelineForms";
import planner from "./planner";
import members from "./members";
import search from "./search";
import booklet from "./booklet";
import entryWords from "./entryWords";
import entryShell from "./entryShell";
import carePeriods from "./carePeriods";
import periodShell from "./periodShell";
import providerParts from "./providerParts";
import providerShell from "./providerShell";
import profilePages from "./profilePages";
import medicationPrint from "./medicationPrint";
import timelineToday from "./timelineToday";
import todoPages from "./todoPages";
import groupSettings from "./groupSettings";
import setup from "./setup";
import connections from "./connections";
import scan from "./scan";
import groupPages from "./groupPages";
import accountSettings from "./accountSettings";
import visitPrepSheet from "./visitPrepSheet";
import jotHelp from "./jotHelp";
import entrySections from "./entrySections";
import timelineFilters from "./timelineFilters";
import bookletLogs from "./bookletLogs";
import emergencySheet from "./emergencySheet";
import problemReport from "./problemReport";

export default [
  { ...labels, english: labelsEnglish },
  planText,
  passText,
  medicationText,
  conditionText,
  vitalText,
  nutritionText,
  visitText,
  careText,
  shellText,
  importText,
  tallyText,
  findText,
  entries,
  events,
  todos,
  tags,
  medications,
  frame,
  shellPages,
  providers,
  profile,
  settings,
  medicationPages,
  jot,
  timeline,
  entryPage,
  entryMembers,
  timelineForms,
  planner,
  members,
  search,
  booklet,
  entryWords,
  entryShell,
  carePeriods,
  periodShell,
  providerParts,
  providerShell,
  profilePages,
  medicationPrint,
  timelineToday,
  todoPages,
  groupSettings,
  setup,
  connections,
  scan,
  groupPages,
  accountSettings,
  visitPrepSheet,
  jotHelp,
  entrySections,
  timelineFilters,
  bookletLogs,
  emergencySheet,
  problemReport,
];
