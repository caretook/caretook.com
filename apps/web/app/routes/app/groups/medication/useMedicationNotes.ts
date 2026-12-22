import type * as Y from "yjs";

import { useCallback, useRef, useState } from "react";
import { shouldMaterialize } from "~/lib/live-notes/liveEntry";
import { getSync } from "~/lib/sync";
import { createMedicationDocument } from "~/lib/medications/medications.sync";
import { noteHasContent } from "@caretook/data/domain";

/**
 * The medication's notes document, made on the first real change (text or a photo),
 * like a provider's: `ensureSaved` for `LiveNotesEditor`, and the error when
 * making it failed.
 */
export function useMedicationNotes(medicationId: string, hasDocument: boolean) {
  const saved = useRef(hasDocument);
  const [saveError, setSaveError] = useState<string | null>(null);
  const ensureSaved = useCallback(
    async (doc: Y.Doc) => {
      if (saved.current) return true;
      if (!shouldMaterialize({ saved: false, hasContent: noteHasContent(doc), title: "" })) return false;
      const res = await createMedicationDocument(getSync(), medicationId);
      if (!res.ok) {
        setSaveError(res.error);
        return false;
      }
      setSaveError(null);
      saved.current = true;
      return true;
    },
    [medicationId],
  );
  return { ensureSaved, saveError };
}
