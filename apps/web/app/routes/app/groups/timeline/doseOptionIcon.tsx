import type { LucideIcon } from "lucide-react";
import type { ChoiceOption } from "~/components/ui";
import type { DoseOption } from "./doseFormData";

import { Clock, Plus } from "lucide-react";
import { MedicationTypeIcon } from "~/components/medications";
import { asNeededPassOf, NEW_MEDICATION_OPTION } from "./doseFormData";

/** A glyph in the circle medications' icons have, in the plain tint. */
const Circle = ({ icon: Icon, large }: { icon: LucideIcon; large: boolean }) => (
  <span
    className={`bg-primary/15 text-primary-ink grid ${large ? "size-8" : "size-6"} place-items-center rounded-full`}
  >
    <Icon className={large ? "size-4" : "size-3.5"} />
  </span>
);

/**
 * The Dose sheet's options as its picker draws them: a medication (or its
 * slot) with its type's icon, an as-needed Med time with Med times' clock,
 * and "+ New medication" with a plus, so its text drops its own. `large` is
 * easy mode's size.
 */
export const doseChoiceOptions = (options: readonly DoseOption[], large: boolean): ChoiceOption[] =>
  options.map(({ value, label, type }) => {
    if (value === NEW_MEDICATION_OPTION)
      return { value, label, short: label.replace(/^\+\s*/, ""), icon: <Circle icon={Plus} large={large} /> };
    if (asNeededPassOf(value)) return { value, label, icon: <Circle icon={Clock} large={large} /> };
    return {
      value,
      label,
      icon: <MedicationTypeIcon decorative type={type} size={large ? "size-8" : "size-6"} />,
    };
  });
