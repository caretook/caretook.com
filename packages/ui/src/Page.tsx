import type { ComponentPropsWithoutRef, ReactNode } from "react";

type PageProps = Omit<ComponentPropsWithoutRef<"main">, "children"> & {
  /**
   * The column's width, with `bands` too (the bands' columns). `frame` is a
   * main page's: the default column, and from `lg` the one wide column those
   * pages share, so nothing moves sideways between them. `wide` is for a page
   * that needs more than one column's width (settings: a list beside the open
   * page); from `lg` it is `frame`'s.
   */
  width?: "default" | "frame" | "wide";
  /**
   * A banded page (the detail pages): no column of its own; its children are
   * `Section`s, full-width bands that alternate surfaces and hold the column.
   */
  bands?: boolean;
  children: ReactNode;
};

/** The column with its `px-4` in it, as `--page-column`, which a banded page's `Section`s read (`frame`: 1024px of content). */
const COLUMN = {
  default: "[--page-column:42rem]",
  frame: "[--page-column:42rem] lg:[--page-column:66rem]",
  wide: "[--page-column:56rem] lg:[--page-column:66rem]",
};

/**
 * A page's one `main`: a centred column with the app's page padding and
 * spacing. `data-*` hooks, `id` and `className` (extra print classes) pass
 * through. A page names itself with a `PageHeader` as its first child.
 *
 * With `bands`, every child is a `Section` (the first holds the page's
 * header): the bands alternate by their rendered position, so a part that
 * renders nothing leaves no band and the rest still alternate.
 */
export function Page({ width = "default", bands = false, className = "", children, ...rest }: PageProps) {
  if (bands) {
    return (
      <main {...rest} data-bands="" className={`${COLUMN[width]} ${className}`.trim()}>
        {children}
      </main>
    );
  }
  return (
    <main
      {...rest}
      className={`mx-auto ${COLUMN[width]} max-w-(--page-column) space-y-4 px-4 py-5 ${className}`.trim()}
    >
      {children}
    </main>
  );
}
