import type { ReactNode } from "react";

import { useId } from "react";
import { FIELD_LABEL } from "./styles";

/**
 * One of a form's rows under Save: a rule above, the title in a field label's
 * look at the left edge, then what it holds (or `none`), and its control at
 * the right edge. Title and content wrap on a narrow screen; the control stays
 * at the right. The row is a group named by its title.
 */
export function FormRow({
  title,
  none,
  children,
  control,
  className = "",
}: {
  title: ReactNode;
  /** Said in place of `children` while the row holds nothing. */
  none?: ReactNode;
  children?: ReactNode;
  /** The row's action; none for whoever can't act. */
  control?: ReactNode;
  /** Classes for the outer element. */
  className?: string;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className={`border-base-300 flex items-center gap-3 border-t pt-3 ${className}`.trim()}
    >
      <div className="flex min-h-8 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <span id={id} className={`${FIELD_LABEL} m-0 text-xs`}>
          {title}
        </span>
        {children ? (
          <div className="min-w-0">{children}</div>
        ) : (
          none && <span className="text-muted text-sm">{none}</span>
        )}
      </div>
      {control && <div className="shrink-0">{control}</div>}
    </div>
  );
}
