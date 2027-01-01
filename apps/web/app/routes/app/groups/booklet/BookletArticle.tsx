import type { CSSProperties, ReactNode } from "react";
import type { TypeStep } from "~/lib/booklet/typeStep";

import { scaleOf } from "~/lib/booklet/typeStep";
import { sheetType } from "~/components/print/sheetType";

type DataAttributes = { [key: `data-${string}`]: string | undefined };

/** A booklet page's sheet: a card on screen, the bare paper in print. Its type is the sheets' one scale. */
export function BookletArticle({
  headingId,
  step,
  className = "",
  style,
  children,
  ...data
}: DataAttributes & {
  headingId: string;
  /** How large it prints (`lib/booklet/typeStep.ts`); without one, at the sheets' own sizes. */
  step?: TypeStep;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <article
      className={`rounded-box border-base-300 bg-base-100 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0 ${sheetType.body} ${className}`}
      style={step ? ({ ...style, "--type": scaleOf(step) } as CSSProperties) : style}
      data-type-step={step}
      aria-labelledby={headingId}
      {...data}
    >
      {children}
    </article>
  );
}
