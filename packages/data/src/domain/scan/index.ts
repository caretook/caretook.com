// Reading printed text into a draft: what a scan looks for (a target), the lines
// it gathers and how sure it is. Pure: no camera, no list, no screen.
export { type DrugNames, drugNames, matchDrug, nearDrug, nearestDrugs, readsNoName } from "./drugMatch";
export {
  type Gathered,
  gatheredLines,
  gatherLines,
  NOTHING_GATHERED,
  NOTHING_NUMBERED,
  type Numbered,
  type SeenLine,
  rowsApart,
  withIds,
} from "./gatherLines";
export {
  medicationTarget,
  type ScannedField,
  type ScannedMedication,
  type ScannedProduct,
} from "./medicationTarget";
export { directionsInDoubt, printedDay } from "./medicationRules";
export { fieldsToAsk, keepRead } from "./provenance";
export {
  type CutEnds,
  cutEnds,
  cutParts,
  FILL_FIRST,
  type KnowsWord,
  level,
  type ScanBarcode,
  type ScanBox,
  type ScanCandidate,
  type ScanLine,
  scanLinesText,
  type ScanText,
  scanTokens,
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
export type { Reading, ScanField, ScanTarget } from "./target";
