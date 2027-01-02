import type { ScannedMedication, ScannedNutrition, ScanTarget } from "@caretook/data/domain";
import type { ScanRecording } from "~/lib/scan/recording";
import type { TargetAt } from "~/lib/scan/replay";

import { parseLanguage } from "@caretook/data/language";
import { labelRow, scannedKeys } from "~/lib/medications/labelCheck";
import { replayFacts } from "~/lib/scan/replayFacts";
import { foodList } from "~/lib/timeline/foodList";
import { foodRow } from "~/lib/timeline/nutritionCheck";
import { nutritionReader } from "~/lib/timeline/nutritionReader";
import { OF_THE_MEAL } from "./recordSession";

// A recording played to the check the app opens for its kind (replayFacts.ts), for the local replay.

/** A food's reader as the recorder had it: the listed foods in its language, and none of a group's. */
export const foodTarget = ({ header }: Pick<ScanRecording, "header">) =>
  nutritionReader(foodList(parseLanguage(header?.language) === "es")).target;

/** `label`: what its medicines are read with. */
export function playedFacts(recording: ScanRecording, label: TargetAt<unknown>) {
  const photos = recording.photos?.length ?? 0;
  if (recording.of === "nutritionLabel") {
    const day = new Date(`${recording.day}T12:00:00`);
    return {
      kind: "food",
      photos,
      ...replayFacts(recording, foodTarget(recording), {
        rowOf: (draft) => foodRow(draft as ScannedNutrition, day).reading,
        skips: OF_THE_MEAL,
      }),
    };
  }
  return {
    kind: "medicine or supplement",
    photos,
    ...replayFacts(recording, label as TargetAt<ScanTarget<string, unknown>>, {
      rowOf: (draft) => labelRow(draft as ScannedMedication, []).reading,
      stateKey: (key) => scannedKeys(key as Parameters<typeof scannedKeys>[0])[0] ?? null,
    }),
  };
}
