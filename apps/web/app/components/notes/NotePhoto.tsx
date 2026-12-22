import type { FileOwner } from "@caretook/data/domain";
import type { ReactNodeViewProps } from "@tiptap/react";
import type { LocalDocument } from "~/lib/documents/documents.sync";

import { NOTE_PHOTO_NODE } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes } from "@tiptap/react";
import { createContext, useContext } from "react";
import { Link } from "react-router";
import { DisturbingWarning, usePreview } from "~/components/documents";
import { NotePhotoLine } from "~/components/entry/NoteRichText";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useOwnerFiles } from "~/lib/documents/documents.sync";
import { ENTRY_FILE_STATE } from "~/lib/documents/entryFileLink";
import { useText } from "~/lib/i18n/useText";

/** Whose files the editor's photos are: the group, and the entry or record the document belongs to. */
export const NotePhotoOwner = createContext<{ groupId: string; owner: FileOwner }>({
  groupId: "",
  owner: { entryId: "" },
});

/**
 * The photo's line in the editor: its file's preview, opening the file's
 * sheet on tap; a picture marked disturbing shows the warning in its place
 * until Show. A file that isn't on this device (not arrived yet, or on
 * something else) or was removed shows the photo-icon line.
 */
function NotePhotoView({ node }: ReactNodeViewProps) {
  const id = typeof node.attrs.id === "string" && node.attrs.id ? node.attrs.id : null;
  return (
    <NodeViewWrapper contentEditable={false}>
      {id ? <PlacedPhoto id={id} /> : <NotePhotoLine id={null} />}
    </NodeViewWrapper>
  );
}

function PlacedPhoto({ id }: { id: string }) {
  const { groupId, owner } = useContext(NotePhotoOwner);
  const file = useOwnerFiles(owner).find((d) => d.id === id);
  if (!file) return <NotePhotoLine id={id} />;
  const photo = (
    <Link
      to={appUrls.ownerFile(groupId, owner, id)}
      state={ENTRY_FILE_STATE}
      className="block w-fit max-w-full focus-visible:outline-2"
      data-note-photo-link={id}
    >
      <PhotoPreview file={file} />
    </Link>
  );
  return file.disturbingReason ? (
    <DisturbingWarning reason={file.disturbingReason}>{photo}</DisturbingWarning>
  ) : (
    photo
  );
}

/** The decrypted preview, as wide as it is (320 px) or the line; the photo-icon line while it loads or can't. */
function PhotoPreview({ file }: { file: LocalDocument }) {
  const t = useText(profilePages);
  const url = usePreview(file);
  if (!url) return <NotePhotoLine id={file.id} />;
  return (
    <img
      src={url}
      alt={t("documents.preview", { name: file.name })}
      className="rounded-box max-w-full"
      data-note-photo={file.id}
      data-note-photo-preview=""
    />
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
