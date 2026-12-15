import { groupHome } from "../core/urls";

// The booklet's url builders. Kept free of the page contract's imports: the
// api package composes `appUrls` and type-checks everything it reaches.

/** The booklet's search param: the ticked pages' ids, comma-joined. */
export const BOOKLET_PAGES_PARAM = "pages";

/** The `?pages=` value for these ticked ids ("" ticks none). */
export const pagesParam = (selectedIds: readonly string[]) => selectedIds.join(",");

export const bookletUrls = {
  /**
   * The group's printable care booklet. With `pages`, only those are ticked
   * (`?pages=a,b`; an empty list ticks none); without, every page is.
   */
  booklet: (groupId: string, pages?: readonly string[]) =>
    `${groupHome(groupId)}/booklet${
      pages === undefined
        ? ""
        : `?${BOOKLET_PAGES_PARAM}=${pagesParam(pages.map((id) => encodeURIComponent(id)))}`
    }`,
} as const;
