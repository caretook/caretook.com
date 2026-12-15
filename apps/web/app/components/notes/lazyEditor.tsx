import type { ComponentProps } from "react";
import type { LiveNotesEditor as Editor, LiveNotesEditorHandle } from "./LiveNotesEditor";

import { lazy, Suspense, useCallback, useImperativeHandle, useRef } from "react";
import { NotePreview } from "./NotePreview";

// The editor's code (Tiptap, ProseMirror) loads apart from the page's, once a page shows a note.
const Loaded = lazy(() => import("./LiveNotesEditor").then((m) => ({ default: m.LiveNotesEditor })));

/**
 * `LiveNotesEditor` on demand: the same props and `ref` handle, its code
 * loaded when first shown. Until it arrives, `NotePreview` shows the note's
 * text read-only in the editor's look, so the page shows at once and nothing
 * typed is lost. A `focus()` asked for before then focuses the editor once
 * it is there.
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
      <Loaded {...props} ref={attach} />
    </Suspense>
  );
}
