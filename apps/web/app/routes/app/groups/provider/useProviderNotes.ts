import type * as Y from "yjs";

import { useCallback, useRef, useState } from "react";
import { shouldMaterialize } from "~/lib/live-notes/liveEntry";
import { getSync } from "~/lib/sync";
import { createProviderDocument } from "~/lib/providers/providers.sync";
import { noteHasContent } from "@caretook/data/domain";

/**
 * The provider's notes document, made on the first real change (text or a photo), like
 * a draft entry's: `ensureSaved` for `LiveNotesEditor`, and the error when
 * making it failed. `ensureOwner` makes what the document hangs on first (the
 * contact of a member nobody saved): stable, and it says itself why it couldn't.
 */
export function useProviderNotes(
  providerId: string,
  hasDocument: boolean,
  ensureOwner?: () => Promise<boolean>,
) {
  const saved = useRef(hasDocument);
  const [saveError, setSaveError] = useState<string | null>(null);
  const ensureSaved = useCallback(
    async (doc: Y.Doc) => {
      if (saved.current) return true;
      if (!shouldMaterialize({ saved: false, hasContent: noteHasContent(doc), title: "" })) return false;
      if (ensureOwner && !(await ensureOwner())) return false;
      const res = await createProviderDocument(getSync(), providerId);
      if (!res.ok) {
        setSaveError(res.error);
        return false;
      }
      setSaveError(null);
      saved.current = true;
      return true;
    },
    [providerId, ensureOwner],
  );
  return { ensureSaved, saveError };
}
