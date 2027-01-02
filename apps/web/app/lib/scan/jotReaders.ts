import type { ScanKind } from "@caretook/data/domain";
import type { TFunction } from "i18next";
import type { GuideKind } from "~/components/scan/ScanStartGuide";
import type { medicationReaders } from "~/lib/medications/medicationReaders";
import type { ManyReader, OneReader, ScreenReader } from "./scanFound";

import { contactReaderBesideOthers } from "../providers/contactReader";
import { labReader } from "../timeline/labScan";

// What Jot's scanner is given: its readers, the kinds its opening shows and its words. The label check's recorder
// (routes/dev/scan-check) is given the same, so what it records is the scan people have.

/** Which kinds are let out. */
type Kinds = { papers: boolean; labelScan: boolean; labScan: boolean; foodScan: boolean };

/** Jot's readers, in the order it asks them. `food`: a food's, where it is read. */
export const jotReaders = (
  readers: ReturnType<typeof medicationReaders>,
  food: OneReader<"nutritionLabel"> | null,
  { papers, labelScan, labScan }: Omit<Kinds, "foodScan">,
): ScreenReader<ScanKind>[] => [
  ...(papers ? [readers.paper] : []),
  ...(labelScan ? [readers.label] : []),
  ...(food ? [food] : []),
  readers.list,
  contactReaderBesideOthers,
  ...(labScan ? [labReader as ManyReader<ScanKind>] : []),
];

/** Each kind the opening screen shows, in its order. */
export const jotGuide = ({ papers, labelScan, labScan, foodScan }: Kinds): GuideKind[] => [
  ...(labelScan ? (["label"] as const) : []),
  "device",
  // store-build:
  ...(foodScan ? (["food"] as const) : []),
  // store-build end
  "list",
  ...(labScan ? (["labs"] as const) : []),
  ...(papers ? (["paper"] as const) : []),
];

/** The scanner's words in Jot. */
export const jotWords = (t: TFunction<"scan">, foodScan: boolean) => ({
  title: t("jot.title"),
  sheet: t("jot.sheet"),
  // store-build: how: t("jot.how"),
  how: t(foodScan ? "jot.howFood" : "jot.how"),
  // store-build end
  nothing: t("jot.nothing"),
  loading: t("medication.loading"),
});
