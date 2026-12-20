import type { ChoiceOption } from "~/components/ui";
import type { DoseOption } from "./doseFormData";

import { Clock, Plus } from "lucide-react";
import { MedicationIcon, MedicationTypeIcon } from "~/components/medications";
import { asNeededPassOf, NEW_MEDICATION_OPTION } from "./doseFormData";

/**
 * The Dose sheet's options as its picker draws them: a medication (or its
 * slot) with its type's icon, an as-needed Med time with Med times' clock,
 * and "+ New medication" with a plus, so its text drops its own. `large` is
 * easy mode's size.
 */
export const doseChoiceOptions = (options: readonly DoseOption[], large: boolean): ChoiceOption[] =>
  options.map(({ value, label, type }) => {
    const size = large ? "size-8" : "size-6";
    if (value === NEW_MEDICATION_OPTION)
      return {
        value,
        label,
        short: label.replace(/^\+\s*/, ""),
        icon: <MedicationIcon glyph={Plus} size={size} />,
      };
    if (asNeededPassOf(value)) return { value, label, icon: <MedicationIcon glyph={Clock} size={size} /> };
    return {
      value,
      label,
      icon: <MedicationTypeIcon decorative type={type} size={size} />,
    };
  });
