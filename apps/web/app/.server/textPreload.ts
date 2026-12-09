// A page's text in another language, named in its response: a browser starting
// in that language fetches it beside the entry, not after the entry asks for it
// (lib/i18n/language.ts's start waits for it). English has no chunks: its text
// comes with the screens.
import { TEXT_CHUNKS } from "./textChunks";

/** The addresses of `language`'s text chunks for a page's groups (`groupsOf`). */
export const textPreloads = (
  language: string,
  groups: readonly string[],
  chunks: Readonly<Record<string, readonly string[]>> = TEXT_CHUNKS,
): string[] => [...new Set(groups.flatMap((group) => chunks[`text-${language}-${group}`] ?? []))];

/** A `Link` header's value preloading the addresses as modules, or null for none. */
export const preloadLink = (addresses: readonly string[]): string | null =>
  addresses.length ? addresses.map((address) => `<${address}>; rel=modulepreload`).join(", ") : null;
