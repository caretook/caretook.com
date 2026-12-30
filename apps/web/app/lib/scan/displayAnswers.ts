import type { DisplayField } from "@caretook/data/domain";
import type { CheckValues } from "./displayCheck";
import type { QueuedDisplay } from "./displayQueue";

import { nameDisplay } from "@caretook/data/domain";
import { checkRefusal, numberOf } from "./displayCheck";

/** The most values offered for one number. */
const MOST = 3;

/**
 * The values to tap for a number of a device's photo the check asks about: the one read, then each other the
 * model's answers named for it by themselves, then what the person has typed, each once. None the row would
 * refuse beside its other numbers (`values`: those that stand). Empty where nothing named one: it is typed.
 */
export function displayAnswers(
  one: QueuedDisplay | undefined,
  field: DisplayField,
  values: CheckValues,
): string[] {
  if (one?.state !== "read") return [];
  const said = [
    one.named.values[field],
    ...one.answers.map((answer) =>
      answer === null ? undefined : nameDisplay(one.kind, [answer]).values[field],
    ),
    numberOf(values[field]),
  ];
  return [...new Set(said)]
    .flatMap((value) => (value === undefined ? [] : [String(value)]))
    .filter((value) => !checkRefusal(field, value, { ...values, [field]: value }))
    .slice(0, MOST);
}

/**
 * A device whose numbers were read with no heart rate among them, by any of the answers: it may show none (many
 * cuffs don't), so the check asks for none. A photo nothing was read of asks for every number.
 */
export const showsNoHeartRate = (one: QueuedDisplay | undefined): boolean =>
  one?.state === "read" &&
  Object.keys(one.named.values).length > 0 &&
  !displayAnswers(one, "heartRate", {}).length;
