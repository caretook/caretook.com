import type { FileOwner } from "@caretook/data/domain";
import type { ReactNodeViewProps } from "@tiptap/react";
import type { LocalDocument } from "~/lib/documents/documents.sync";

import { NOTE_PHOTO_NODE } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes } from "@tiptap/react";
import { createContext, useContext, useState } from "react";
import { Link } from "react-router";
import { DisturbingWarning, usePreview } from "~/components/documents";
import { useWaitingPreview } from "~/components/documents/WaitingRow";
import { NotePhotoLine } from "~/components/entry/NoteRichText";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useOwnerFiles } from "~/lib/documents/documents.sync";
import { ENTRY_FILE_STATE } from "~/lib/documents/entryFileLink";
import { useWaiting } from "~/lib/documents/uploadOutbox";
import { useText } from "~/lib/i18n/useText";

/** Whose files the editor's photos are: the group, and the entry or record the document belongs to. */
export const NotePhotoOwner = createContext<{ groupId: string; owner: FileOwner }>({
  groupId: "",
  owner: { entryId: "" },
});

/**
 * The photo's line in the editor: its file's preview, opening the file's
 * sheet on tap; a picture marked disturbing shows the warning in its place
 * until Show. A file still waiting on this device to upload shows its preview
 * from here, opening nothing. A file that isn't on this device (not arrived yet, or on
 * something else), was refused or was removed shows the photo-icon line.
 */
function NotePhotoView({ node }: ReactNodeViewProps) {
  const id = typeof node.attrs.id === "string" && node.attrs.id ? node.attrs.id : null;
  return (
    <NodeViewWrapper contentEditable={false}>
      {id ? <PlacedPhoto key={id} id={id} /> : <NotePhotoLine id={null} />}
    </NodeViewWrapper>
  );
}

function PlacedPhoto({ id }: { id: string }) {
  const { groupId, owner } = useContext(NotePhotoOwner);
  const file = useOwnerFiles(owner).find((d) => d.id === id);
  const local = useDeviceCopy(groupId, owner, id, !!file);
  if (!file) return <Photo id={id} url={local?.url ?? null} name={local?.name ?? ""} />;
  const photo = (
    <Link
      to={appUrls.ownerFile(groupId, owner, id)}
      state={ENTRY_FILE_STATE}
      className="block w-fit max-w-full focus-visible:outline-2"
      data-note-photo-link={id}
    >
      <FilePhoto file={file} meanwhile={local?.url ?? null} />
    </Link>
  );
  return file.disturbingReason ? (
    <DisturbingWarning reason={file.disturbingReason}>{photo}</DisturbingWarning>
  ) : (
    photo
  );
}

/**
 * The preview of a photo added here and not refused, from the device's own
 * copy: while it waits, and on until its uploaded file (`arrived`) goes. A
 * waiting file leaves the outbox only by uploading or, refused, by Remove, so
 * one gone unrefused has uploaded, and its row may still be a moment away.
 */
function useDeviceCopy(groupId: string, owner: FileOwner, id: string, arrived: boolean) {
  const entry = useWaiting(groupId, owner).find((e) => e.id === id);
  const [copy, setCopy] = useState<{ name: string; arrived: boolean } | null>(null);
  let next = copy;
  if (entry) next = entry.refused ? null : (copy ?? { name: entry.name, arrived: false });
  else if (copy && arrived !== copy.arrived) next = arrived ? { ...copy, arrived } : null;
  if (next !== copy) setCopy(next);
  const url = useWaitingPreview(next ? id : null);
  return next && { url, name: next.name };
}

/** The uploaded file's decrypted preview; `meanwhile` (the device's own copy) while it loads or can't. */
function FilePhoto({ file, meanwhile }: { file: LocalDocument; meanwhile: string | null }) {
  return <Photo id={file.id} url={usePreview(file) ?? meanwhile} name={file.name} />;
}

/** The picture at `url`, as wide as it is (320 px) or the line; the photo-icon line with none. */
function Photo({ id, url, name }: { id: string; url: string | null; name: string }) {
  const t = useText(profilePages);
  if (!url) return <NotePhotoLine id={id} />;
  return (
    <img
      src={url}
      alt={t("documents.preview", { name })}
      className="rounded-box max-w-full"
      data-note-photo={id}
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
