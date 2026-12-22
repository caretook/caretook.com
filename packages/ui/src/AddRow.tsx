import type { ReactNode } from "react";

import { Plus } from "lucide-react";

/** The look of a form's add-a-row button, spread on a `Button` or a `Menu`. */
export const ADD_ROW_LOOK = { variant: "outlined", size: "md", icon: Plus } as const;

/**
 * The place of a form's add-a-row button: at the left, under a rule like the
 * one between rows when `ruled` (there are rows above). `className` is for the outer element.
 */
export function AddRow({
  ruled,
  className = "",
  children,
}: {
  ruled: boolean;
  className?: string;
  children: ReactNode;
}) {
  const look = `${ruled ? "border-base-300 border-t pt-3" : ""} ${className}`.trim();
  return <div className={look || undefined}>{children}</div>;
}
