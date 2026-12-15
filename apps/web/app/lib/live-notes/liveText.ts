import type { LiveDocument } from "./liveNow";

import { ENGLISH, listWords, shellText, type Words } from "@caretook/data/i18n";

// Who is writing, in words: apart from `liveNow`, which every app page loads.

/** "Maria", "Maria and Sam", "Maria, Sam and Lee". */
export const listNames = (names: string[], words: Words = ENGLISH) => listWords(names, words);

/** "Maria is writing", "Maria and Sam are writing". */
export const writingLabel = (names: string[], words: Words = ENGLISH) =>
  words.of(shellText)("writing", { count: names.length, names: listNames(names, words) });

/** The live dot's screen-reader label: "Being written now by Maria". */
export const liveDotLabel = (names: string[], words: Words = ENGLISH) =>
  words.of(shellText)("liveDot", { count: names.length, names: listNames(names, words) });

/** The editors' avatars, named: "Maria is editing", "Maria and Sam are editing". */
export const editingLabel = (names: string[], words: Words = ENGLISH) =>
  words.of(shellText)("editing", { count: names.length, names: listNames(names, words) });

/** What the banner announces for a document, once: "Maria is writing: PT visit". */
export const announcementText = (
  doc: LiveDocument,
  nameOf: (userId: string) => string,
  words: Words = ENGLISH,
) => {
  const names = doc.editors.map((e) => nameOf(e.userId));
  return words.of(shellText)("writingIn", {
    count: names.length,
    names: listNames(names, words),
    title: doc.title,
  });
};
