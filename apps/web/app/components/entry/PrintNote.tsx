import type { ReactNode } from "react";
import type { DocumentRow, LocalDocument } from "~/lib/documents/documents.sync";
import type { NoteBlock } from "~/lib/live-notes/noteRichText";

import { profilePages } from "@caretook/data/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePreviewState } from "~/components/documents";
import { PaperText } from "~/components/print/PaperText";
import { ownerFilesQuery, toDocuments } from "~/lib/documents/documents.sync";
import { useText } from "~/lib/i18n/useText";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { NotePhotoLine, NoteRichText } from "./NoteRichText";

const NO_MARKS = () => undefined;
const onPaper = (text: string, lined: boolean) => <PaperText lined={lined}>{text}</PaperText>;

/**
 * A note's or event's text on paper, formatted, each photo as `photo` draws
 * it (`usePrintPhotos`): the entry's own print and the booklet's visit notes.
 * `blocks` is null when the document can't be read; then `text` prints.
 */
export function PrintNote({
  text,
  blocks,
  photo,
}: {
  text: string;
  blocks: readonly NoteBlock[] | null;
  photo: (id: string | null) => ReactNode;
}) {
  if (!blocks) return <PrintText text={text} />;
  return (
    <div data-print="text">
      <NoteRichText blocks={blocks} marks={NO_MARKS} photo={photo} words={onPaper} />
    </div>
  );
}

const NO_ROWS: DocumentRow[] = [];
/** A drawn picture's own size, in CSS pixels. */
export type PhotoSize = { width: number; height: number };

/** The ids of the photos placed in a note's blocks. */
export const photoIds = (blocks: readonly NoteBlock[] | null): string[] =>
  (blocks ?? []).flatMap((block) => {
    if (block.kind === "photo") return block.id ? [block.id] : [];
    return "children" in block ? photoIds(block.children) : [];
  });

/**
 * The note's photos on paper, from the entry's own files only (a photo
 * copied into another note doesn't print there), and whether they have all
 * settled: the entry's files are read, and each photo there has drawn its
 * preview or is known to have none. A photo with no file, or a picture
 * marked disturbing (paper has no Show), prints as its photo-icon line and
 * is settled at once. `sizes` has each drawn one's; `isLine`: one known to print as that line. `tallest` keeps one inside its sheet: an upright one's
 * unless told a landscape one's.
 */
export function usePrintPhotos(
  entryId: string,
  blocks: readonly NoteBlock[] | null,
  tallest: "max-h-[9in]" | "print:max-h-[6in]" = "max-h-[9in]",
) {
  const query = ownerFilesQuery({ entryId });
  const { rows, fresh } = useLiveRows<DocumentRow>(query.sql, query.params, NO_ROWS);
  const files = useMemo(() => new Map(toDocuments(rows).map((d) => [d.id, d])), [rows]);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const [sizes, setSizes] = useState<ReadonlyMap<string, PhotoSize>>(() => new Map());
  const onSettled = useCallback((id: string, size?: PhotoSize) => {
    if (size) setSizes((all) => new Map(all).set(id, size));
    setDone((ids) => (ids.has(id) ? ids : new Set(ids).add(id)));
  }, []);
  const settled =
    fresh &&
    photoIds(blocks).every((id) => {
      const file = files.get(id);
      return !file || !!file.disturbingReason || done.has(id);
    });
  const photo = useCallback(
    (id: string | null) => {
      const file = id ? files.get(id) : undefined;
      return file && !file.disturbingReason ? (
        <PrintPhoto document={file} tallest={tallest} onSettled={onSettled} />
      ) : (
        <NotePhotoLine id={id} />
      );
    },
    [files, onSettled, tallest],
  );
  const isLine = useCallback(
    (id: string | null) => {
      if (!id) return true;
      const file = files.get(id);
      return fresh && (!file || !!file.disturbingReason || (done.has(id) && !sizes.has(id)));
    },
    [files, fresh, done, sizes],
  );
  return { settled, photo, sizes, isLine };
}

/** A photo's decrypted preview on its own line, no wider than the page nor taller than `tallest` (it never splits over two sheets); the photo-icon line when it has none or can't be read. */
function PrintPhoto({
  document,
  tallest,
  onSettled,
}: {
  document: LocalDocument;
  tallest: string;
  onSettled: (id: string, size?: PhotoSize) => void;
}) {
  const t = useText(profilePages);
  const { url, settled } = usePreviewState(document);
  const { id } = document;
  useEffect(() => {
    if (settled && !url) onSettled(id);
  }, [settled, url, id, onSettled]);
  if (!url) return <NotePhotoLine id={id} />;
  return (
    <img
      src={url}
      alt={t("documents.preview", { name: document.name })}
      className={`max-w-full break-inside-avoid ${tallest}`}
      data-note-photo={id}
      onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) =>
        onSettled(id, { width, height })
      }
      onError={() => onSettled(id)}
    />
  );
}

/** The document's text, when its blocks can't be read: a paragraph per line, runs of "• " lines as a list. */
function PrintText({ text }: { text: string }) {
  const blocks: { key: number; para?: string; bullets?: string[] }[] = [];
  for (const [i, line] of text.split("\n").entries()) {
    const last = blocks.at(-1);
    if (line.startsWith("• ")) {
      if (last?.bullets) last.bullets.push(line.slice(2));
      else blocks.push({ key: i, bullets: [line.slice(2)] });
    } else if (line.startsWith("  ") && last?.bullets) {
      last.bullets[last.bullets.length - 1] += `\n${line.trim()}`;
    } else blocks.push({ key: i, para: line });
  }
  return (
    <div className="space-y-2 whitespace-pre-wrap" data-print="text">
      {blocks.map((b) =>
        b.bullets ? (
          <ul key={b.key} className="list-disc ps-6">
            {b.bullets.map((item, i) => (
              <li key={i}>
                <PaperText>{item}</PaperText>
              </li>
            ))}
          </ul>
        ) : (
          <p key={b.key} className="min-h-[1em]">
            {b.para && <PaperText>{b.para}</PaperText>}
          </p>
        ),
      )}
    </div>
  );
}
