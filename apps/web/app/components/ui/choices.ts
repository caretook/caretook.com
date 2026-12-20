import type { ReactNode } from "react";

/** One option in a `ChoiceGroup`: what it posts, and what it's called. */
export type ChoiceOption<T extends string = string> = {
  value: T;
  label: string;
  /** The text drawn in a box layout, where `label` is too long for it; `label` still names the option. */
  short?: string;
  /** Drawn before the text in a box layout. Decorative: hide it from screen readers (`label` names the option). */
  icon?: ReactNode;
};
