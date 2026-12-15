import { collectPages } from "~/lib/booklet/booklet";

// Every booklet page, in order: each file in `pages/` exports its `page`.
// Found here, never listed by hand; a duplicate id or order throws on load.
export const BOOKLET_PAGES = collectPages(
  import.meta.glob(["./pages/*.tsx", "!./pages/*.test.tsx"], { eager: true }),
);
