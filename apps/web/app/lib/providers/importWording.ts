import type { ImportResult } from "./providerImport";

import { ENGLISH, importText, listWords, type Words } from "@caretook/data/i18n";

// What importing providers from another group says, in one place (the
// import sheet, and later the provider page's copy and the pickers'
// sections). Pure; unit-tested in web:unit.

/** A section of another group's providers (the pickers) or the sheet's list. */
export const fromGroupHeading = (groupName: string, words: Words = ENGLISH) =>
  words.of(importText)("fromGroup", { group: groupName });

/** What a copy leaves behind. */
export const notesStayIn = (groupName: string, words: Words = ENGLISH) =>
  words.of(importText)("notesStayIn", { group: groupName });

/** The import button: how many are ticked. */
export const importButtonLabel = (count: number, words: Words = ENGLISH) =>
  words.of(importText)("button", { number: count });

/**
 * The status after an import: how many were added (and places copied
 * along with their people), and how many were skipped as already here.
 */
export const importSummary = (results: readonly ImportResult[], words: Words = ENGLISH) => {
  const t = words.of(importText);
  const added = results.filter((r) => r.status === "added");
  const skipped = results.length - added.length;
  const addedIds = new Set(added.map((r) => r.id));
  const places = new Set(
    added.flatMap((r) =>
      r.places.filter((p) => p.status === "copied" && !addedIds.has(p.id)).map((p) => p.id),
    ),
  ).size;
  if (added.length === 0) return skipped ? t("nothingSkipped", { count: skipped }) : t("nothing");
  const items: string[] = [t("providers", { count: added.length })];
  if (places) items.push(t("places", { count: places }));
  const addedText = t("imported", { count: added.length + places, items: listWords(items, words) });
  // Two whole sentences, one after the other.
  return skipped ? `${addedText} ${t("skipped", { count: skipped })}` : addedText;
};

/** The provider page's copy dialog. */
export const copyTitle = (providerName: string, words: Words = ENGLISH) =>
  words.of(importText)("copy.title", { name: providerName });

/** The status after copying one provider to a group. */
export const copiedTo = (groupName: string, words: Words = ENGLISH) =>
  words.of(importText)("copy.done", { group: groupName });
export const alreadyIn = (groupName: string, words: Words = ENGLISH) =>
  words.of(importText)("copy.alreadyIn", { group: groupName });
