import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { To } from "react-router";
import type { Accent } from "./accents";

import { Button } from "./Button";
import { IconChip } from "./IconChip";

type ActionLook = {
  label: string;
  /** Its accessible name, when the label needs more ("Add refill details" for "Add"). */
  name?: string;
  icon?: LucideIcon;
};

/** The way to add the first one: a link, or a callback (opening a sheet). `state` is the link's history state. */
export type EmptyStateAction =
  | (ActionLook & { to: To; state?: unknown; onAction?: never })
  | (ActionLook & { onAction: () => void; to?: never; state?: never });

/**
 * A list with nothing in it: one quiet line ("No one is waiting."), and an
 * action to add the first one where the viewer may, outlined so it keeps an
 * edge on the tinted page. With `icon` (a section's
 * main list), a soft decorative circle in `accent` sits above the line.
 */
export function EmptyState({
  children,
  action,
  icon,
  accent,
  className = "",
  ...data
}: {
  children: ReactNode;
  action?: EmptyStateAction;
  icon?: LucideIcon;
  accent?: Accent;
  /** Classes for the outer element (a margin), never its look. */
  className?: string;
  /** Data hooks (`data-*`). */
  [attr: `data-${string}`]: string | undefined;
}) {
  return (
    <div {...data} className={`space-y-2 ${className}`.trim()}>
      {icon && (
        <div className="flex">
          <IconChip icon={icon} accent={accent} size="lg" />
        </div>
      )}
      <p className="text-muted text-sm">{children}</p>
      {action &&
        (action.to !== undefined ? (
          <Button
            to={action.to}
            state={action.state}
            variant="outlined"
            size="sm"
            icon={action.icon}
            aria-label={action.name}
          >
            {action.label}
          </Button>
        ) : (
          <Button
            variant="outlined"
            size="sm"
            icon={action.icon}
            aria-label={action.name}
            onClick={action.onAction}
          >
            {action.label}
          </Button>
        ))}
    </div>
  );
}
