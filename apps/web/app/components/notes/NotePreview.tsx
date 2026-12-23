import type { NoteBlock } from "~/lib/live-notes/noteRichText";
import type { NoteDocParts } from "~/lib/live-notes/notes.sync";

import { entryWords } from "@caretook/data/i18n";
import { useMemo } from "react";
import { NoteRichText } from "~/components/entry/NoteRichText";
import { EmptyState } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { previewRichText } from "~/lib/live-notes/notes.sync";
import { BAR, BOX, ROUNDED, TEXT_LINES, textRoom } from "./noteFrame";

const NO_MARKS = () => undefined;

/** Empty as the editor reads it: no blocks, or one empty paragraph. */
const isEmptyNote = (blocks: readonly NoteBlock[] | null) => {
  if (!blocks?.length) return true;
  const [only] = blocks;
  return blocks.length === 1 && only?.kind === "paragraph" && only.content.length === 0;
};

/**
 * What stands in for `LiveNotesEditor` while its code loads: the note's text
 * from the loader's `initial` parts (formatting and mentions as on a card),
 * read-only, in the editor's look for this member, so the page neither
 * looks empty nor moves when the editor arrives. A writer sees the editor's
 * box and size, its bar's room above the text; a viewer, the plain text
 * (with the full-screen button's room above it when `fullScreen` and there
 * is text), or the editor's "No text yet" line. It takes no typing: the text
 * is a read-only textbox named as the editor is.
 */
export function NotePreview({
  label,
  initial,
  canWrite,
  fullScreen,
}: {
  label: string;
  initial: NoteDocParts;
  canWrite: boolean;
  /** The editor offers full screen: a taller box, and its button above a viewer's text. */
  fullScreen: boolean;
}) {
  const t = useText(entryWords);
  const blocks = useMemo(
    () =>
      previewRichText({
        id: "",
        snapshot: initial.snapshot,
        text: null,
        updates: JSON.stringify(initial.updates.map((u) => u.data)),
      }),
    [initial],
  );
  const empty = isEmptyNote(blocks);
  const text = (
    <div
      role="textbox"
      aria-label={label}
      aria-multiline="true"
      aria-readonly="true"
      // A viewer's text has no room of its own, as the editor's plain look.
      className={canWrite ? `${textRoom(fullScreen)} ${TEXT_LINES}` : TEXT_LINES}
      hidden={!canWrite && empty}
    >
      <NoteRichText blocks={blocks ?? []} marks={NO_MARKS} />
    </div>
  );

  if (canWrite)
    return (
      <div className={BOX} data-note-preview="">
        <div className={`${BAR} ${ROUNDED}`} aria-hidden="true">
          <div className="h-8" />
        </div>
        {text}
      </div>
    );
  return (
    <div data-note-preview="">
      {fullScreen && !empty && <div className="h-8" aria-hidden="true" />}
      {empty && <EmptyState>{t("editor.empty")}</EmptyState>}
      {text}
    </div>
  );
}
