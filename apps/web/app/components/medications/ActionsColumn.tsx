import type { ReactNode } from "react";

/**
 * A dose's or a round's controls (Give, Given all, its menu) with its state
 * pill (Later, Due, Overdue, Given…) centered under them (B-2501): the one
 * place a Schedule row, a Schedule pass card and a Med times row show their
 * state. Either may be missing (a viewer has no controls; a given dose, no
 * Give); with neither it renders nothing.
 */
export function ActionsColumn({
  actions,
  status,
  className = "",
}: {
  actions?: ReactNode;
  status?: ReactNode;
  className?: string;
}) {
  if (!actions && !status) return null;
  return (
    <div className={`relative z-10 flex shrink-0 flex-col items-center gap-1 self-center ${className}`}>
      {actions && (
        <div className="flex items-center gap-1" data-card-actions="">
          {actions}
        </div>
      )}
      {status}
    </div>
  );
}
