import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { PendingProviders } from "./useSheetRemovals";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useEffect } from "react";
import { List, Sheet } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { ProviderSearch } from "./ProviderSearch";
import { ProviderSheetRow, providerKey, RemovalNotes, SearchPlace } from "./sheetRows";
import { useSheetProviders } from "./useSheetProviders";
import { useSheetRemovals } from "./useSheetRemovals";

/** The sheet takes off providers only: no person's rows. */
const NO_PEOPLE: EntryMemberRow[] = [];

type ProvidersSheetProps = {
  entry: EntryOfPeople;
  /** A draft's providers, listed as linked until it's saved (then they are). */
  pending: PendingProviders;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  onClose: () => void;
  /** An Undo pressed once the sheet is closed was refused: its message. */
  onUndoRefused?: (error: string) => void;
};

/**
 * The providers on a note or event, of any type and as many as wanted, in a
 * sheet: each row's × takes one off (with Undo), and the search above links
 * more. Writers only: it closes when the role that lets one write is lost, and
 * the role back doesn't open it again. Opening it on a draft stores nothing.
 */
export function ProvidersSheet({ isOpen, ...props }: ProvidersSheetProps & { isOpen: boolean }) {
  const { canWrite } = useGroup();
  const { onClose } = props;
  const lost = isOpen && !canWrite;
  useEffect(() => {
    if (lost) onClose();
  }, [lost, onClose]);
  return isOpen && canWrite ? <OpenSheet {...props} /> : null;
}

function OpenSheet({ entry, pending, ensureStored, onClose, onUndoRefused }: ProvidersSheetProps) {
  const t = useText(entryMembersText);
  const providers = useSheetProviders(entry.id, pending.ids);
  const { region, ...removals } = useSheetRemovals({
    entryId: entry.id,
    rows: NO_PEOPLE,
    keys: providers.map(providerKey),
    pending,
    onUndoRefused,
  });
  return (
    <Sheet isOpen onOpenChange={(open) => !open && onClose()} title={t("sheet.providers.title")}>
      <div ref={region} className="space-y-3" data-providers-sheet="">
        <SearchPlace label={t("sheet.providers.title")}>
          <ProviderSearch
            entryId={entry.id}
            linked={providers.map(({ id }) => id)}
            ensureStored={ensureStored}
          />
        </SearchPlace>
        {providers.length > 0 && (
          <List label={t("sheet.providers.label")}>
            {providers.map((provider) => (
              <ProviderSheetRow key={provider.id} provider={provider} removals={removals} />
            ))}
          </List>
        )}
        <RemovalNotes removals={removals} />
      </div>
    </Sheet>
  );
}
