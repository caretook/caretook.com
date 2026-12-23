import type { ComponentPropsWithoutRef, ReactNode } from "react";

/** A record's facts, label above value, short ones two to a row. */
export function Facts({ children, ...data }: ComponentPropsWithoutRef<"dl">) {
  return (
    <dl {...data} className="grid grid-cols-2 gap-3">
      {children}
    </dl>
  );
}

/**
 * One fact. A `wide` one (long or free text) takes the whole row, at normal
 * weight, and keeps its line breaks; one takes the row too while a person is being
 * picked in it (`FillNeed`), at its own weight. `data-*` goes on the fact's box.
 */
export function Fact({
  label,
  wide,
  children,
  ...data
}: { label: string; wide?: boolean; children: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <div {...data} className={wide ? "col-span-2 min-w-0" : "min-w-0 has-[[data-person-picker]]:col-span-2"}>
      <dt className="text-muted text-sm">{label}</dt>
      <dd className={wide ? "wrap-break-word whitespace-pre-line" : "font-medium wrap-break-word"}>
        {children}
      </dd>
    </div>
  );
}
