import type * as Y from "yjs";
import type { PlanOwner } from "~/lib/providers/providers.sync";

import { useCallback, useRef, useState } from "react";
import { shouldMaterialize } from "~/lib/live-notes/liveEntry";
import { getSync } from "~/lib/sync";
import { createProviderDocument } from "~/lib/providers/providers.sync";
import { noteHasContent } from "@caretook/data/domain";

/**
 * The provider's notes document, made on the first real change (text or a photo), like
 * a draft entry's: `ensureSaved` for `LiveNotesEditor`, and the error when
 * making it failed. `planOwner` (stable) gives what the document hangs on, where it
 * may not be there yet (the contact of a member nobody saved): written with the document.
 */
export function useProviderNotes(providerId: string, hasDocument: boolean, planOwner?: PlanOwner) {
  const saved = useRef(hasDocument);
  const [saveError, setSaveError] = useState<string | null>(null);
  const ensureSaved = useCallback(
    async (doc: Y.Doc) => {
      if (saved.current) return true;
      if (!shouldMaterialize({ saved: false, hasContent: noteHasContent(doc), title: "" })) return false;
      const owner = (await planOwner?.()) ?? null;
      const res = owner?.ok === false ? owner : await createProviderDocument(getSync(), providerId, owner);
      if (!res.ok) {
        setSaveError(res.error);
        return false;
      }
      setSaveError(null);
      saved.current = true;
      return true;
    },
    [providerId, planOwner],
  );
  return { ensureSaved, saveError };
}
