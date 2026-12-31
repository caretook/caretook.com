import type { ProviderRow } from "~/lib/providers/providers.sync";
import type { NoteDocParts, NoteDocRow } from "~/lib/live-notes/notes.sync";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { PRINT_PARAM } from "~/lib/live-notes/urls";
import { canPrint } from "~/lib/native/platform";
import { useLiveQuery } from "~/lib/sync";
import {
  documentPreviewQuery,
  previewRichText,
  previewText,
  snapshotText,
} from "~/lib/live-notes/notes.sync";
import { entryProvidersQuery, toProviders } from "~/lib/providers/providers.sync";

const NO_PROVIDERS: ProviderRow[] = [];

/**
 * What the entry's print view shows, live: its linked providers, and its
 * text and formatted blocks (pending edits included; `blocks` is null when
 * the document can't be read, and the text stands in). `initial` is the
 * loader's document, so the text is there on the first render (a print
 * asked for on open needs it).
 */
export function useEntryPrint(entryId: string, initial: NoteDocParts) {
  const providerQuery = entryProvidersQuery(entryId);
  const providerRows = useLiveQuery<ProviderRow>(providerQuery.sql, providerQuery.params, NO_PROVIDERS);
  const providers = useMemo(() => toProviders(providerRows), [providerRows]);

  // The snapshot's text stands in for the server's (the loader doesn't read it), so a document with
  // nothing pending has its text on the first render too, not "" until the live query answers.
  const [initialRows] = useState<NoteDocRow[]>(() => [
    {
      id: entryId,
      snapshot: initial.snapshot,
      text: snapshotText(initial.snapshot),
      updates: JSON.stringify(initial.updates.map((u) => u.data)),
    },
  ]);
  const docQuery = documentPreviewQuery(entryId);
  const docRows = useLiveQuery<NoteDocRow>(docQuery.sql, docQuery.params, initialRows);
  const text = useMemo(() => (docRows[0] ? previewText(docRows[0]) : ""), [docRows]);
  const blocks = useMemo(() => (docRows[0] ? previewRichText(docRows[0]) : null), [docRows]);

  return { providers, text, blocks };
}

/** How long a print asked for on open waits for the print view's photos before printing without them. */
export const PRINT_WAIT_MS = 5_000;

/**
 * Prints (`print`, `usePrint`'s) once when the page was opened to print (`?print=1`, the ⋯ menu's
 * Print on a row), then drops the parameter so Back or a reload doesn't
 * print again. It waits for `ready` (the print view's photos drawn, or known
 * not to come), or `PRINT_WAIT_MS` at most.
 */
export function usePrintOnOpen(ready: boolean, print: () => void) {
  const location = useLocation();
  const navigate = useNavigate();
  const asked = new URLSearchParams(location.search).has(PRINT_PARAM);
  const done = useRef(false);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setWaited(true), PRINT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [asked]);
  const go = ready || waited;
  useEffect(() => {
    if (!asked || !go || done.current) return;
    // After the page has laid out its print view.
    const timer = setTimeout(() => {
      done.current = true;
      if (canPrint()) print();
      const search = new URLSearchParams(location.search);
      search.delete(PRINT_PARAM);
      const rest = search.toString();
      void navigate({ pathname: location.pathname, search: rest ? `?${rest}` : "" }, { replace: true });
    }, 50);
    return () => clearTimeout(timer);
  }, [asked, go, location.pathname, location.search, navigate, print]);
}
