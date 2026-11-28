import type { BookletPageId } from "./booklet";

import { groupHome } from "../core/urls";
import { pagesParam } from "./booklet";

/** The booklet's search param: the ticked pages' ids, comma-joined. */
export const BOOKLET_PAGES_PARAM = "pages";

export const bookletUrls = {
  /**
   * The group's printable care booklet. With `pages`, only those are ticked
   * (`?pages=a,b`; an empty list ticks none); without, every page is.
   */
  booklet: (groupId: string, pages?: readonly BookletPageId[]) =>
    `${groupHome(groupId)}/booklet${
      pages === undefined
        ? ""
        : `?${BOOKLET_PAGES_PARAM}=${pagesParam(pages.map((id) => encodeURIComponent(id)))}`
    }`,
} as const;
