import type { FileNoteSubject, FileOwner } from "@caretook/data/domain";
import type { ChangeEvent } from "react";

import { useCallback, useMemo, useRef } from "react";
import { onDemo } from "~/lib/marketing/noindex";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";
import { useAddEntryFile } from "./useAddEntryFile";

/** The picker's types for a photo: the documents' image types (camera or library), no PDFs. */
const PHOTO_ACCEPT = DOCUMENT_ACCEPT.split(",")
  .filter((type) => type.startsWith("image/"))
  .join(",");

/**
 * The note's add-photo: `onAddPhoto` opens the phone's picker for an image
 * and adds the chosen one as a file of the note's owner, giving its id to place in the
 * note (with no connection too: the file waits on the device under that id); null when the picker is dismissed or the add is refused (a toast
 * says why). `input` goes on a hidden file input the page renders.
 */
export function useAddPhoto(owner: FileOwner, ensureOwner?: () => Promise<boolean>) {
  const addFile = useAddEntryFile(owner, { whenOffline: "wait", ensureOwner });
  const field = useRef<HTMLInputElement | null>(null);
  // The open pick's answer; a new pick dismisses one still open.
  const answer = useRef<((file: File | null) => void) | null>(null);
  const settle = useCallback((file: File | null) => {
    const resolve = answer.current;
    answer.current = null;
    resolve?.(file);
  }, []);

  const ref = useCallback(
    (el: HTMLInputElement | null) => {
      field.current = el;
      if (!el) return;
      const dismissed = () => settle(null);
      el.addEventListener("cancel", dismissed);
      return () => el.removeEventListener("cancel", dismissed);
    },
    [settle],
  );

  const onAddPhoto = useCallback(async () => {
    const el = field.current;
    if (!el) return null;
    settle(null);
    const file = await new Promise<File | null>((resolve) => {
      answer.current = resolve;
      el.click();
    });
    return file ? addFile(file) : null;
  }, [addFile, settle]);

  const input = {
    ref,
    type: "file",
    accept: PHOTO_ACCEPT,
    hidden: true,
    "data-photo-input": "",
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0] ?? null;
      e.target.value = "";
      settle(file);
    },
  } as const;
  return { onAddPhoto, input };
}

/**
 * A record's page's add-photo (a provider's, medication's, care period's or
 * todo's): `owner` for the editor and the Files band, and, for whoever may
 * write its notes (not on the demo), `onAddPhoto` and its hidden `input`.
 */
export function useRecordPhoto(
  subject: FileNoteSubject,
  id: string,
  mayWrite: boolean,
  ensureOwner?: () => Promise<boolean>,
) {
  const owner = useMemo<FileOwner>(() => ({ noteOf: { subject, id } }), [subject, id]);
  const { onAddPhoto, input } = useAddPhoto(owner, ensureOwner);
  const canAdd = mayWrite && !onDemo();
  return { owner, onAddPhoto: canAdd ? onAddPhoto : undefined, input: canAdd ? input : null };
}
