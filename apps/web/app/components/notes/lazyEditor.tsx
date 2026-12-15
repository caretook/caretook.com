import type { ComponentProps } from "react";
import type { LiveNotesEditor as Editor, LiveNotesEditorHandle } from "./LiveNotesEditor";

import { lazy, Suspense, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { NotePreview } from "./NotePreview";

// The editor's code (Tiptap, ProseMirror) loads apart from the page's, once a page shows a note.
const Loaded = lazy(() => import("./LiveNotesEditor").then((m) => ({ default: m.LiveNotesEditor })));

/**
 * `LiveNotesEditor` on demand: the same props and `ref` handle, its code
 * loaded when first shown. Until it arrives, `NotePreview` shows the note's
 * text read-only in the editor's look, so the page shows at once and nothing
 * typed is lost. A `focus()` asked for before then focuses the editor once
 * it is there. Its `autofocus` gives way to a text field focused meanwhile (a
 * title being typed), so the editor arriving never takes the typing.
 */
export function LiveNotesEditor({ ref, ...props }: ComponentProps<typeof Editor>) {
  const loaded = useRef<LiveNotesEditorHandle | null>(null);
  const asked = useRef(false);
  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (loaded.current) loaded.current.focus();
        else asked.current = true;
      },
    }),
    [],
  );
  const [typingElsewhere, setTypingElsewhere] = useState(false);
  useEffect(() => {
    if (!props.autofocus) return;
    const onFocus = (e: FocusEvent) => {
      if (!loaded.current && isTextField(e.target)) setTypingElsewhere(true);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [props.autofocus]);
  const attach = useCallback((handle: LiveNotesEditorHandle | null) => {
    loaded.current = handle;
    if (handle && asked.current) {
      asked.current = false;
      handle.focus();
    }
  }, []);
  return (
    <Suspense
      fallback={
        <NotePreview
          label={props.label}
          initial={props.initial}
          canWrite={props.canWrite}
          fullScreen={!!props.fullScreen}
        />
      }
    >
      <Loaded {...props} autofocus={!!props.autofocus && !typingElsewhere} ref={attach} />
    </Suspense>
  );
}

/** Somewhere text is typed: a field, a text area or an editable element. */
const isTextField = (target: EventTarget | null) =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement &&
    !["button", "checkbox", "radio", "submit", "reset"].includes(target.type)) ||
  (target instanceof HTMLElement && target.isContentEditable);
