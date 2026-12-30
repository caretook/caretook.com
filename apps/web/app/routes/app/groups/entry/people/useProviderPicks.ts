import type { ActionResult } from "~/lib/core/api";
import type { ImportSource } from "~/lib/providers/providerImport";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { createAndLinkProvider, importAndLinkProvider, linkProvider } from "~/lib/providers/providers.sync";
import { getSync } from "~/lib/sync";
import { usePlaceFill } from "../usePlaceFill";
import { holdSheets } from "~/components/ui";

/**
 * Putting a provider on an entry, at once: one of the group's, a new one by
 * name, or a copy of another group's. A draft is saved first; a save that
 * fails links nothing. One linked or copied fills an event's empty place
 * (`usePlaceFill`); a new one has no address to give. `error` is the last pick's.
 */
export function useProviderPicks(entryId: string, ensureStored: () => Promise<boolean>) {
  const t = useText(entryMembersText);
  const [error, setError] = useState<string | null>(null);
  const filled = usePlaceFill();
  const run = async <R extends ActionResult>(write: () => Promise<R>) => {
    const store = async () =>
      (await ensureStored()) ? write() : { ok: false as const, error: t("sheet.search.notSaved") };
    const res = await holdSheets(store());
    setError(res.ok ? null : res.error);
    return res;
  };
  const link = async (providerId: string) => {
    const res = await run(() => linkProvider(getSync(), entryId, providerId));
    if (res.ok) await filled?.(providerId);
  };
  const copy = async (source: readonly ImportSource[], sourceId: string) => {
    const res = await run(() => importAndLinkProvider(getSync(), entryId, source, sourceId));
    if (res.ok) await filled?.(res.id);
  };
  return {
    error,
    link: (providerId: string) => void link(providerId),
    create: (name: string) =>
      void run(() => createAndLinkProvider(getSync(), entryId, { type: "clinician", name })),
    copy: (source: readonly ImportSource[], sourceId: string) => void copy(source, sourceId),
  };
}
