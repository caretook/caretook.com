import type { ReactNodeViewProps } from "@tiptap/react";

import { NOTE_PHOTO_NODE } from "@caretook/data/domain";
import { Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes } from "@tiptap/react";
import { NotePhotoLine } from "~/components/entry/NoteRichText";

/** The photo's line in the editor: the same photo-icon line the read-only text shows. */
function NotePhotoView({ node }: ReactNodeViewProps) {
  const id = typeof node.attrs.id === "string" && node.attrs.id ? node.attrs.id : null;
  return (
    <NodeViewWrapper contentEditable={false}>
      <NotePhotoLine id={id} />
    </NodeViewWrapper>
  );
}

/**
 * A photo placed in a live document: a block atom on its own line, full
 * width, whose `id` is the file it shows. Always in the editor's schema: an
 * editor without it would delete the element from the shared document for
 * everyone (y-tiptap drops what its schema can't hold).
 */
export const NotePhoto = Node.create({
  name: NOTE_PHOTO_NODE,
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes: () => ({
    id: {
      default: null,
      // In HTML (copy and paste) as `data-note-photo`, never a DOM id.
      parseHTML: (element) => element.getAttribute("data-note-photo") || null,
      renderHTML: (attributes) => ({ "data-note-photo": (attributes.id as string | null) ?? "" }),
    },
  }),

  parseHTML: () => [{ tag: "div[data-note-photo]" }],

  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes)],

  addNodeView: () => ReactNodeViewRenderer(NotePhotoView),
});
