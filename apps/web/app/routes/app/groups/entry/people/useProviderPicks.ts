import type { ActionResult } from "~/lib/core/api";
import type { ImportSource } from "~/lib/providers/providerImport";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { createAndLinkProvider, importAndLinkProvider, linkProvider } from "~/lib/providers/providers.sync";
import { getSync } from "~/lib/sync";

/**
 * Putting a provider on an entry, at once: one of the group's, a new one by
 * name, or a copy of another group's. A draft is saved first; a save that
 * fails links nothing. `error` is the last pick's.
 */
export function useProviderPicks(entryId: string, ensureStored: () => Promise<boolean>) {
  const t = useText(entryMembersText);
  const [error, setError] = useState<string | null>(null);
  const run = async (write: () => Promise<ActionResult>) => {
    const res = (await ensureStored())
      ? await write()
      : { ok: false as const, error: t("sheet.search.notSaved") };
    setError(res.ok ? null : res.error);
  };
  return {
    error,
    link: (providerId: string) => void run(() => linkProvider(getSync(), entryId, providerId)),
    create: (name: string) =>
      void run(() => createAndLinkProvider(getSync(), entryId, { type: "clinician", name })),
    copy: (source: readonly ImportSource[], sourceId: string) =>
      void run(() => importAndLinkProvider(getSync(), entryId, source, sourceId)),
  };
}
