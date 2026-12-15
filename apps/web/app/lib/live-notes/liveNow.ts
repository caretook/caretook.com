import type { RecentEditor } from "@caretook/data/domain";

// The timeline's "being written now" signals (the Live now banner and the
// live dot; their words are `liveText`), as pure functions over each document's recent editors (from
// `toRecentEditors`, so the viewer is already left out).

/** A note or event that other members are writing in now. */
export type LiveDocument = { id: string; title: string; editors: RecentEditor[] };

const lastEdit = (doc: LiveDocument) => Date.parse(doc.editors[0]?.lastEditAt ?? "") || 0;

/** The documents with other recent editors, the most recently edited first. */
export const liveDocuments = (docs: LiveDocument[]): LiveDocument[] =>
  docs
    .filter((d) => d.editors.length > 0)
    .sort((a, b) => lastEdit(b) - lastEdit(a) || (a.id < b.id ? -1 : 1));
