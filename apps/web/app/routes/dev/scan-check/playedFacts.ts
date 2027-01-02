import type { ScannedMedication, ScannedNutrition, ScanTarget } from "@caretook/data/domain";
import type { RecordedNames, ScanRecording } from "~/lib/scan/recording";
import type { MedicationNameLists } from "~/lib/medications/drugNames";
import type { TargetAt } from "~/lib/scan/replay";

import { scanLanguagesFor } from "@caretook/data/domain";
import { parseLanguage } from "@caretook/data/language";
import { labelRow, scannedKeys } from "~/lib/medications/labelCheck";
import { liveRuns, replayFacts } from "~/lib/scan/replayFacts";
import { foodList } from "~/lib/timeline/foodList";
import { foodRow } from "~/lib/timeline/nutritionCheck";
import { nutritionReader } from "~/lib/timeline/nutritionReader";
import { OF_THE_MEAL } from "./recordSession";
import { checkTarget } from "./scanCheck";

// A recording played to the check the app opens for its kind (replayFacts.ts), for the local replay.

/** A food's reader as the recorder had it: the listed foods in its language, and none of a group's. */
export const foodTarget = ({ header }: Pick<ScanRecording, "header">) =>
  nutritionReader(foodList(parseLanguage(header?.language) === "es")).target;

/**
 * The names a recording's scan was read with, from each time on: its last live run's, for a photo that ended it is a
 * run with none. With no live view at all, those there were last. None where it was saved before one said them.
 */
export function namesOf(recording: ScanRecording): (RecordedNames & { at: number })[] {
  const { runs, last } = liveRuns(recording);
  if (runs[last]) return runs[last].names ?? [];
  const told = (recording.events ?? []).filter(({ what }) => what === "names").at(-1);
  return told ? [{ at: 0, medicines: Number(told.medicines), supplements: Number(told.supplements) }] : [];
}

/**
 * What a recording's medicines were read with at each time, as far as it says: an older one says nothing. `live`: its
 * views, by their run's clock. `photo`: its photos, by the events'. `listsOf`: the lists that held so many names.
 */
export function labelTargets(
  recording: ScanRecording,
  listsOf: (names: RecordedNames) => MedicationNameLists,
) {
  const { day, mode, header, events = [] } = recording;
  if (!mode) {
    const target = checkTarget(day);
    return { live: () => target, photo: () => target };
  }
  const language = parseLanguage(header?.language);
  const over = (names: readonly (RecordedNames & { at: number })[]) => {
    const had = names.map(({ at, ...counts }) => ({
      from: at,
      target: checkTarget(
        day,
        { contacts: [] },
        listsOf(counts),
        language ? scanLanguagesFor(language) : undefined,
      ),
    }));
    return (at: number) => (had.filter(({ from }) => from <= at).at(-1) ?? had[0]!).target;
  };
  const live = over(namesOf(recording));
  const told = events.flatMap(({ at, what, medicines, supplements }) =>
    what === "names" ? [{ at, medicines: Number(medicines), supplements: Number(supplements) }] : [],
  );
  return { live, photo: told.length ? over(told) : () => live(Number.MAX_SAFE_INTEGER) };
}

/** `label`: what its medicines are read with, and its photos where that is another. */
export function playedFacts(
  recording: ScanRecording,
  label: { live: TargetAt<unknown>; photo?: TargetAt<unknown> },
) {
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
    ...replayFacts(recording, label.live as TargetAt<ScanTarget<string, unknown>>, {
      photoTarget: label.photo as TargetAt<ScanTarget<string, unknown>> | undefined,
      rowOf: (draft) => labelRow(draft as ScannedMedication, []).reading,
      stateKey: (key) => scannedKeys(key as Parameters<typeof scannedKeys>[0])[0] ?? null,
    }),
  };
}
