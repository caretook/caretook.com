import type { ReactNode } from "react";
import type { NoteBlock, NoteInline, NoteMark } from "~/lib/live-notes/noteRichText";

import { entrySections } from "@caretook/data/i18n";
import { Image as ImageIcon } from "lucide-react";
import { Highlight, ICON } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import type { HighlightRange } from "@caretook/data/domain";

type Marks = (text: string) => HighlightRange[] | undefined;
/** What stands in a photo block's place (by default its photo-icon line). */
type Photo = (id: string | null) => ReactNode;
/** How a run of text is drawn, with no matches marked in it (on paper: what a line's end never parts). `lined`: it is crossed out or underlined. */
type Words = (text: string, lined: boolean) => ReactNode;

const HEADING_CLASS = "font-semibold";
const HEADING_SIZE = ["text-lg", "text-lg", "text-base", "text-base", "text-base", "text-base"];

/**
 * A live note's or event's text with its formatting (headings, lists,
 * quotes, bold and the other marks, mentions as chips), read-only, styled
 * like the editor (`.live-notes`). Without loading the editor: the blocks come
 * from the document's Yjs tree (`noteRichText`). Search matches are marked
 * within each run of text, so a match across a formatting change isn't.
 */
export function NoteRichText({
  blocks,
  marks,
  photo,
  words,
  className = "",
}: {
  blocks: readonly NoteBlock[];
  marks: Marks;
  photo?: Photo;
  words?: Words;
  className?: string;
}) {
  return (
    <div className={`live-notes ${className}`} data-rich-text>
      <Blocks blocks={blocks} marks={marks} photo={photo} words={words} />
    </div>
  );
}

type BlockProps = { marks: Marks; photo: Photo | undefined; words: Words | undefined };

function Blocks({ blocks, ...rest }: { blocks: readonly NoteBlock[] } & BlockProps) {
  return blocks.map((block, i) => <Block key={i} block={block} {...rest} />);
}

function Block({ block, marks, photo, words }: { block: NoteBlock } & BlockProps) {
  switch (block.kind) {
    case "paragraph":
      return (
        <p>
          <Inlines content={block.content} marks={marks} words={words} />
        </p>
      );
    case "codeBlock":
      return (
        <pre className="whitespace-pre-wrap">
          <code>
            <Inlines content={block.content} marks={marks} words={words} />
          </code>
        </pre>
      );
    case "heading": {
      const Tag = `h${block.level}` as "h1";
      return (
        <Tag className={`${HEADING_CLASS} ${HEADING_SIZE[block.level - 1] ?? "text-base"}`}>
          <Inlines content={block.content} marks={marks} words={words} />
        </Tag>
      );
    }
    case "bulletList":
      return (
        <ul>
          <Blocks blocks={block.children} marks={marks} photo={photo} words={words} />
        </ul>
      );
    case "orderedList":
      return (
        <ol start={block.start === 1 ? undefined : block.start}>
          <Blocks blocks={block.children} marks={marks} photo={photo} words={words} />
        </ol>
      );
    case "listItem":
      return (
        <li className={block.continued && "list-none"}>
          <Blocks blocks={block.children} marks={marks} photo={photo} words={words} />
        </li>
      );
    case "blockquote":
      return (
        <blockquote>
          <Blocks blocks={block.children} marks={marks} photo={photo} words={words} />
        </blockquote>
      );
    case "rule":
      return <hr className="border-base-300" />;
    case "photo":
      return photo ? photo(block.id) : <NotePhotoLine id={block.id} />;
  }
}

/**
 * A photo placed in a note, as one line: the photo icon (the Documents
 * list's) and "Photo". Its picture isn't shown here, so a long list of notes
 * decrypts nothing. `data-note-photo` holds the file's id.
 */
export function NotePhotoLine({ id }: { id: string | null }) {
  const t = useText(entrySections);
  return (
    <p className="text-muted flex items-center gap-2" data-note-photo={id ?? ""}>
      <ImageIcon className={`shrink-0 ${ICON}`} aria-hidden="true" />
      {t("photo")}
    </p>
  );
}

function Inlines({
  content,
  marks,
  words,
}: {
  content: readonly NoteInline[];
  marks: Marks;
  words: Words | undefined;
}) {
  return content.map((inline, i) => {
    if (inline.kind === "break") return <br key={i} />;
    if (inline.kind === "mention") {
      // As the editor's chip (without its link: the card's tap opens the entry).
      return (
        <span key={i} data-mention={inline.id ?? ""} className="bg-primary/10 rounded px-1 font-medium">
          <Highlight text={inline.label} ranges={marks(inline.label)} />
        </span>
      );
    }
    return (
      <Marked key={i} marks={inline.marks}>
        {words ? (
          words(inline.text, inline.marks.includes("strike") || inline.marks.includes("underline"))
        ) : (
          <Highlight text={inline.text} ranges={marks(inline.text)} />
        )}
      </Marked>
    );
  });
}

function Marked({ marks, children }: { marks: readonly NoteMark[]; children: ReactNode }) {
  return marks.reduce<ReactNode>((inner, mark) => {
    switch (mark) {
      case "bold":
        return <strong>{inner}</strong>;
      case "italic":
        return <em>{inner}</em>;
      case "strike":
        return <s>{inner}</s>;
      case "underline":
        return <u>{inner}</u>;
      case "code":
        return <code>{inner}</code>;
    }
  }, children);
}
