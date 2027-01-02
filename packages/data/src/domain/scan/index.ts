// Reading printed text into a draft: what a scan looks for (a target), the lines
// it gathers and how sure it is. Pure: no camera, no list, no screen.
export {
  FEW_WORDS,
  type Cued,
  type CueState,
  cueFor,
  cueStep,
  FAR_AFTER_MS,
  hasEnough,
  needsTurn,
  NOT_CUED,
  readOn,
  type ScanCue,
  STOP_AGAIN_AFTER_MS,
  TURN_AFTER_MS,
  TURN_SHOWS_MS,
  turnHelps,
} from "./enough";
export {
  type DrugNames,
  type PanelType,
  drugNames,
  genericOfDrug,
  isOtherForm,
  JOINED,
  matchDrug,
  medicineKey,
  namesMedicine,
  nearDrug,
  nearestDrugs,
  readsNoName,
} from "./drugMatch";
export {
  forgetScanText,
  type Gathered,
  gatheredLines,
  gatherLines,
  lettersApart,
  NOTHING_GATHERED,
  NOTHING_NUMBERED,
  type Numbered,
  type SeenLine,
  rowsApart,
  scanMemo,
  withIds,
} from "./gatherLines";
export { guessMedicationType, type TypeEvidence } from "./guessMedicationType";
export { type ListedField } from "./medicationListRules";
export { type AmountRead, amountsMended, type LineRead, type PanelSigns } from "./factsPanel";
export { pairedLines } from "./joinScans";
export { medicationListTarget, weighList } from "./medicationListTarget";
export {
  medicationTarget,
  PANEL_TYPES,
  type ScannedField,
  type ScannedMedication,
  weighLabel,
} from "./medicationTarget";
export { type FoodName, type FoodNamer, foodNamer } from "./foodNamed";
export { type NutritionValue, servingVolume } from "./nutritionFacts";
export {
  isNutritionPanel,
  joinFood,
  nutritionTarget,
  type NutritionField,
  packageVolume,
  type ScannedNutrition,
  volumeGuesses,
  weighNutrition,
} from "./nutritionTarget";
export { type PageRow, pageRows } from "./pageRows";
export { dosesOf, momentsTyped, type PaperField, type PaperLists, saysStop } from "./paperMedicines";
export {
  isWholeMoment,
  momentText,
  paperMoment,
  type PaperMoment,
  paperStay,
  type PaperStay,
} from "./paperMoment";
export {
  paperPages,
  type PaperPart,
  type PaperPartKind,
  paperParts,
  type PaperSaid,
  weighPaper,
} from "./paperParts";
export { PAPER_STAY_KINDS, type PaperFindField, type PaperFindPart, type PaperStayKind } from "./paperEvents";
export { paperOf, type PaperRead, paperTarget, type ScannedPaperRow } from "./paperTarget";
export { stopPrinted } from "./stopPrinted";
export { PASTED_MAX, pastedText, shortRows } from "./pastedText";
export { directionsInDoubt, printedDay } from "./medicationRules";
export { fieldsToAsk, keepRead } from "./provenance";
export { type ProposedSchedule, proposedSchedule } from "./directionsSchedule";
export { type ScanLanguage, scanLanguagesFor } from "./words";
export {
  type CutEnds,
  cutEnds,
  cutParts,
  FILL_FIRST,
  isNumber,
  type KnowsWord,
  level,
  type ScanBarcode,
  type ScanBox,
  type ScanCandidate,
  type ScanLine,
  scanLinesText,
  type ScanText,
  scanTokens,
  withEdges,
} from "./scanText";
export {
  fill,
  type Filled,
  filledReading,
  finalReading,
  settle,
  type Settled,
  settledReading,
} from "./settle";
export type { Reading, ScanField, ScanListTarget, ScanRow, ScanTarget } from "./target";
export {
  type FactsCount,
  NOT_TURNED,
  type PanelKind,
  type TurnLook,
  type TurnHandover,
  type TurnReading,
  turnAgain,
  turnReading,
  type TurnSpec,
  type TurnState,
  turnStep,
} from "./turn";
export { type FileKind, fileKind } from "./fileKind";
export { type ScanKind, type ScanReader, whatIsIt } from "./whatIsIt";
export {
  bareContactName,
  type ContactField,
  type ContactKind,
  isJobTitle,
  placeKindOf,
} from "./contactRules";
export {
  contactsTarget,
  isContactKind,
  isPlaceContact,
  type ScannedContact,
  weighContacts,
} from "./contactsTarget";
export { joinStrips, type ScanStrip } from "./joinStrips";
export { fitsContact, isContactOf, isOneContact, type LabelContact } from "./labelContacts";
export { type DateWay, daysOf, labDaySaid, type LabKey, readLabReport } from "./labRules";
export { type AskedSpecimen, askedSpecimen, specimensApart } from "./specimenAsked";
export { labTarget, type ScannedLabValue, weighLabs } from "./labTarget";
export { columnAt, columnsOf, type Heads, type PageColumn } from "./pageColumns";
export {
  DISPLAY_FIELDS,
  DISPLAY_RANGES,
  DISPLAY_TEMPERATURES,
  DISPLAY_WEIGHTS,
  type DisplayField,
  type DisplayKind,
  type DisplayUnit,
  DISPLAY_ASKS,
  DISPLAY_ASKS_KEPT,
  displayKind,
  kindAnswersAgree,
  displayReadings,
  nameAnswer,
  nameDisplay,
  thirdListOwed,
} from "./displayNamer";
export {
  isDevicePhoto,
  isDeviceWord,
  type PhotoTaken,
  saysDevice,
  deviceKindSaid,
  scanWords,
  showsName,
  WORDY_PHOTO,
} from "./deviceWords";
