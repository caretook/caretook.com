import type { ReactNode } from "react";

import { Plus } from "lucide-react";

/** The look of a form's add-a-row button, spread on a `Button` or a `Menu`. */
export const ADD_ROW_LOOK = { variant: "outlined", size: "md", icon: Plus } as const;

/**
 * The place of a form's add-a-row button: at the left, under a rule like the
 * one between rows when `ruled` (there are rows above).
 */
export function AddRow({ ruled, children }: { ruled: boolean; children: ReactNode }) {
  return <div className={ruled ? "border-base-300 border-t pt-3" : undefined}>{children}</div>;
}
