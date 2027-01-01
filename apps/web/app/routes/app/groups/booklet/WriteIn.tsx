// The booklet's write-in parts, shared by every page meant to be marked by
// hand: the marks line under the header, the tick box and blank lines to
// write on. Each carries a `data-` hook, so tests (and anything reading a
// photographed sheet back) find the same marks on every page.

import type { ReactNode } from "react";

type DataAttributes = { [key: `data-${string}`]: string };

/**
 * A sheet's table, which can be wider than a phone: on screen it scrolls
 * sideways in its own box rather than the whole page; printed, it's the
 * paper's width as before. Every booklet table sits in one.
 */
export function SheetTable({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto print:overflow-visible">{children}</div>;
}

/** How a page is marked, printed under its header. */
export function MarksLine({ marks }: { marks: string }) {
  return (
    <p className="text-sm" data-booklet-marks="">
      {marks}
    </p>
  );
}

/** An empty square to tick by hand; its `data-` attributes name what it ticks. */
export function TickBox(props: DataAttributes) {
  return (
    <span
      className="border-base-content inline-block size-6 shrink-0 border-2 align-middle"
      aria-hidden="true"
      {...props}
    />
  );
}

/** `count` blank ruled lines to write on. */
export function WriteInLines({ count }: { count: number }) {
  return (
    <div data-booklet-write-lines="" aria-hidden="true">
      {Array.from({ length: count }, (_, n) => (
        <div key={n} className="border-base-content/60 h-9 border-b" data-booklet-write-line="" />
      ))}
    </div>
  );
}
