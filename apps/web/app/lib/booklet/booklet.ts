import type { Words } from "@caretook/data/i18n";
import type { ComponentType } from "react";
import type { GroupContext } from "../app-shell/groupContext";
import type { SyncDb } from "../sync";

import { ENGLISH } from "@caretook/data/i18n";

// The care booklet's page contract, and the pure rules over its pages: which
// pages there are (each page file's `page` export, in order) and which a
// member gets and has ticked (`?pages=`). No React or router here beyond
// types; unit-tested in web:unit.

/** A page's id: its `?pages=` token (lowercase, no commas). */
export type BookletPageId = string;

/** What a page says about itself to other pages: the parts of its descriptor a cover can list. */
export type BookletPageSummary = { id: BookletPageId; title: string; purpose: string; marks: string | null };

/** What a page says about itself, in a language: its checklist entry, header and cover line. */
export type BookletPageText = { title: string; purpose: string; marks: string | null };

/**
 * What a page's `Sheet` is given: its starting rows, the moment the booklet
 * opened and, from the booklet, the pages being printed (ticked), in print
 * order, itself included.
 */
export type BookletSheetProps<T> = {
  groupId: string;
  initial: T;
  now: Date;
  pages?: readonly BookletPageSummary[];
};

/** One booklet page: a descriptor exported as `page` from a file in the booklet's `pages/` folder. */
export type BookletPage<T> = {
  id: BookletPageId;
  /** Its place in the booklet (lower first); each page has its own. */
  order: number;
  /** Its name in the checklist and its header (English; `text` says it in another language). */
  title: string;
  /** One line: what the page is for (English). */
  purpose: string;
  /** How to mark it by hand, or null for a read-only page (English). */
  marks: string | null;
  /** The three above in the words given; a page without it says them in English. */
  text?: (words: Words) => BookletPageText;
  orientation: "portrait" | "landscape";
  /** Whether a member with this role gets the page (and so has its data on their device). */
  visible: (role: GroupContext["role"]) => boolean;
  /** The starting rows, from the device's local database. */
  load: (db: SyncDb, groupId: string, now: Date) => Promise<T>;
  /** The page itself, kept live from `initial`. */
  Sheet: ComponentType<BookletSheetProps<T>>;
};

/** A page's title, purpose and marks as `words` say them. */
export const pageText = (
  page: BookletPageText & Pick<AnyBookletPage, "text">,
  words: Words,
): BookletPageText => page.text?.(words) ?? { title: page.title, purpose: page.purpose, marks: page.marks };

/** A page's descriptor fields from its text: English in the fields, the words-taking function in `text`. */
export const describedPage = (text: (words: Words) => BookletPageText) => ({ ...text(ENGLISH), text });

/**
 * A page with its rows' type erased: the booklet hands each page's own `load`
 * result to that page's own `Sheet`, so the rows never cross pages.
 */
export type AnyBookletPage = BookletPage<unknown>;

const isPage = (value: unknown): value is AnyBookletPage => {
  if (typeof value !== "object" || value === null) return false;
  const page = value as Record<string, unknown>;
  return (
    typeof page.id === "string" &&
    page.id !== "" &&
    !page.id.includes(",") &&
    typeof page.order === "number" &&
    typeof page.visible === "function" &&
    typeof page.load === "function" &&
    page.Sheet !== undefined
  );
};

/**
 * Every page from the page files' modules (`import.meta.glob(…, { eager: true })`),
 * sorted by order. Throws on a module without a `page`, or two pages sharing
 * an id or an order.
 */
export const collectPages = (modules: Record<string, unknown>): AnyBookletPage[] => {
  const pages = Object.entries(modules).map(([path, module]) => {
    const page = (module as { page?: unknown } | null)?.page;
    if (!isPage(page)) throw new Error(`Booklet page file ${path} has no valid \`page\` export.`);
    return page;
  });
  const ids = new Set<string>();
  const orders = new Set<number>();
  for (const page of pages) {
    if (ids.has(page.id)) throw new Error(`Two booklet pages have the id "${page.id}".`);
    if (orders.has(page.order)) throw new Error(`Two booklet pages have the order ${page.order}.`);
    ids.add(page.id);
    orders.add(page.order);
  }
  return pages.sort((a, b) => a.order - b.order);
};

/** A page the member gets, and whether it's ticked to print. */
export type BookletSelection<P extends AnyBookletPage = AnyBookletPage> = { page: P; selected: boolean };

/** The ids in a `?pages=` value; null (no `?pages=`) is every page. */
const parsePagesParam = (value: string | null) =>
  value === null
    ? null
    : new Set(
        value
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean),
      );

/**
 * The pages a member with `role` gets, in order, each with whether it's
 * ticked: no `?pages=` (null) ticks every one, an empty one none; unknown ids
 * are ignored. Pages the role doesn't get are left out entirely.
 */
export const bookletSelection = <P extends AnyBookletPage>(
  pages: readonly P[],
  role: GroupContext["role"],
  pagesParamValue: string | null,
): BookletSelection<P>[] => {
  const ticked = parsePagesParam(pagesParamValue);
  return pages
    .filter((page) => page.visible(role))
    .map((page) => ({ page, selected: ticked === null || ticked.has(page.id) }));
};

export { BOOKLET_PAGES_PARAM, pagesParam } from "./urls";
